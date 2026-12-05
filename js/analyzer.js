(function (global) {
  'use strict';

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function round(val) {
    return Math.round(val);
  }

  function extractWords(text) {
    const matches = text.match(/[а-яёa-z0-9]+(?:-[а-яёa-z0-9]+)*/giu);
    return matches ? matches.map((w) => w.toLowerCase()) : [];
  }

  /**
   * Разбивает текст на предложения с сохранением точных границ [start, end]
   */
  function splitSentencesWithOffsets(text) {
    const sentences = [];
    // Разделители: конец предложения (. ! ? …) с последующими пробелами/переносами или двойной перенос строки
    const regex = /[^\n]+?(?:[.!?…]+(?=\s|$)|(?=\n{2,}|$))/gu;
    let match;

    // Разбиваем построчно, сохраняя смещения, чтобы списки и абзацы не слипались в одно огромное предложение
    const lineRegex = /[^\n]+/g;
    let lineMatch;
    while ((lineMatch = lineRegex.exec(text)) !== null) {
      const line = lineMatch[0];
      const lineStart = lineMatch.index;
      // Внутри непустой строки ищем предложения
      const innerRegex = /[^.!?…]+(?:[.!?…]+(?=\s|$)|$)/gu;
      let inner;
      while ((inner = innerRegex.exec(line)) !== null) {
        const raw = inner[0];
        const trimmed = raw.trim();
        if (!trimmed) continue;
        const leadingSpaces = raw.length - raw.trimStart().length;
        const start = lineStart + inner.index + leadingSpaces;
        const end = start + trimmed.length;
        const words = extractWords(trimmed);
        if (words.length === 0) continue;
        sentences.push({
          index: sentences.length,
          text: trimmed,
          start,
          end,
          wordCount: words.length,
          words
        });
      }
    }

    // На случай пустого или странного текста
    void regex;
    return sentences;
  }

  function calcStats(numbers) {
    if (!numbers.length) return { mean: 0, std: 0, cv: 0 };
    const mean = numbers.reduce((a, b) => a + b, 0) / numbers.length;
    if (numbers.length < 2 || mean === 0) return { mean, std: 0, cv: 0 };
    const variance =
      numbers.reduce((acc, n) => acc + Math.pow(n - mean, 2), 0) / numbers.length;
    const std = Math.sqrt(variance);
    return { mean, std, cv: std / mean };
  }

  function scanPatterns(text, definitions, isHuman) {
    const hits = [];
    for (const def of definitions) {
      if (typeof def.findMatches === 'function') {
        const customHits = def.findMatches(text) || [];
        for (const cm of customHits) {
          if (!cm || !cm.matchText) continue;
          hits.push({
            id: def.id,
            category: isHuman ? 'human' : def.category,
            label: def.label,
            description: def.description,
            weight: def.weight,
            matchText: cm.matchText,
            start: cm.start,
            end: cm.end,
            isHuman: Boolean(isHuman)
          });
        }
        continue;
      }
      const rx = new RegExp(def.regex.source, def.regex.flags);
      let m;
      while ((m = rx.exec(text)) !== null) {
        if (m[0].length === 0) {
          rx.lastIndex++;
          continue;
        }
        const leadMatch = m[0].match(/^[.!?\s]+/);
        const leadLen = leadMatch ? leadMatch[0].length : 0;
        const cleanMatch = m[0].slice(leadLen);
        if (!cleanMatch) continue;
        hits.push({
          id: def.id,
          category: isHuman ? 'human' : def.category,
          label: def.label,
          description: def.description,
          weight: def.weight,
          matchText: cleanMatch,
          start: m.index + leadLen,
          end: m.index + m[0].length,
          isHuman: Boolean(isHuman)
        });
      }
    }
    hits.sort((a, b) => a.start - b.start || b.weight - a.weight);
    return hits;
  }

  /**
   * Удаляет вложенные/пересекающиеся спаны для корректной подсветки текста,
   * но сохраняет полную статистику всех сработавших правил.
   */
  function resolveNonOverlappingSpans(hits) {
    const sorted = [...hits].sort((a, b) => {
      if (a.start !== b.start) return a.start - b.start;
      return b.weight - a.weight || b.end - a.end;
    });

    const accepted = [];
    let lastEnd = -1;
    for (const h of sorted) {
      if (h.start >= lastEnd) {
        accepted.push(h);
        lastEnd = h.end;
      }
    }
    return accepted;
  }

  function analyzeText(text, options = {}) {
    const sensitivity = options.sensitivity || 'standard'; // 'relaxed' | 'standard' | 'strict'
    const markersLib = options.markersLib || global.NeuroMarkers;
    const cleanText = (text || '').trim();

    if (!cleanText) {
      return {
        empty: true,
        aiPercent: 0,
        humanPercent: 100,
        verdict: {
          code: 'empty',
          title: 'Ожидание текста',
          subtitle: 'Вставьте текст или выберите готовый пресет для сканирования нейромаркеров.'
        },
        confidence: { level: 'none', label: 'Нет данных' },
        telemetry: {
          chars: 0,
          charsNoSpaces: 0,
          words: 0,
          sentences: 0,
          paragraphs: 0,
          readingTimeSec: 0,
          avgSentenceLen: 0,
          burstinessCV: 0,
          emDashes: 0,
          emDashPer100: 0,
          lexicalDiversity: 0,
          aiMarkersCount: 0,
          humanMarkersCount: 0
        },
        subScores: {
          cliche: 0,
          structure: 0,
          uniformity: 0,
          predictability: 0,
          syntheticTone: 0
        },
        hits: [],
        highlightSpans: [],
        groupedMarkers: [],
        sentences: []
      };
    }

    const words = extractWords(cleanText);
    const wordCount = words.length;
    const sentences = splitSentencesWithOffsets(text);
    const paragraphs = cleanText.split(/\n\s*\n+/).filter((p) => p.trim().length > 0);

    // 1. Сканирование лексических и структурных маркеров
    const aiHits = scanPatterns(text, markersLib.AI_MARKERS, false);
    const humanHits = scanPatterns(text, markersLib.HUMAN_MARKERS, true);

    // 2. Справочный подсчёт длинных тире (без штрафа в рейтинге ИИ, т.к. тире часто отделяют реплики и диалоги)
    const emDashMatches = text.match(/\s—\s|—/g) || [];
    const emDashCount = emDashMatches.length;
    const emDashPer100 = wordCount > 0 ? (emDashCount / wordCount) * 100 : 0;

    // 3. Взрывность (Burstiness) по длине предложений (исключаем короткие заголовки перед списками)
    const rhythmSentences = sentences.filter((s) => !(s.wordCount <= 6 && /:\s*$/.test(s.text)));
    const sentenceLengths = (rhythmSentences.length >= 3 ? rhythmSentences : sentences).map((s) => s.wordCount);
    const sentStats = calcStats(sentenceLengths);
    // У ИИ CV обычно 0.15 - 0.36; у людей 0.45 - 0.90+
    let uniformityScore = 30;
    if (sentenceLengths.length >= 3) {
      const cvNorm = clamp((0.60 - sentStats.cv) / 0.40, 0, 1); // 1 = очень ровно (как ИИ)
      const idealLenFactor =
        sentStats.mean >= 11 && sentStats.mean <= 24
          ? 1
          : sentStats.mean >= 7
          ? 0.72
          : 0.4;
      const sampleConfidence =
        sentenceLengths.length <= 4 ? 0.5 : sentenceLengths.length === 5 ? 0.75 : 1.0;
      uniformityScore = clamp(cvNorm * 100 * idealLenFactor * sampleConfidence, 0, 100);
    } else if (sentenceLengths.length >= 1 && sentStats.mean >= 12) {
      uniformityScore = 35;
    }

    // Симметрия абзацев
    let paraSymmetry = false;
    const paraLengths = paragraphs.map((p) => extractWords(p).length).filter((n) => n >= 8);
    if (paraLengths.length >= 3) {
      const pStats = calcStats(paraLengths);
      if (pStats.cv < 0.28) {
        paraSymmetry = true;
        uniformityScore = clamp(uniformityScore + 16, 0, 100);
      } else if (pStats.cv > 0.6) {
        uniformityScore = clamp(uniformityScore - 12, 0, 100);
      }
    }

    // Живая диалоговая/литературная речь смягчает ложную монотонность коротких описаний
    const literaryOrDialogueCount = humanHits.filter(
      (h) => h.id === 'human_dialogue_speech' || h.id === 'human_literary_punct'
    ).length;
    const hasDialogueOrLiterary = literaryOrDialogueCount >= 2;
    if (hasDialogueOrLiterary && aiHits.length <= 1) {
      uniformityScore = clamp(uniformityScore * 0.55, 0, 100);
    }

    // 4. Лексическое разнообразие, зацикливания (ранние LLM) и предсказуемость
    const uniqueWords = new Set(words);
    const guiraud = wordCount > 0 ? uniqueWords.size / Math.sqrt(wordCount) : 0;

    let repeatedBigrams = 0;
    const bigramCounts = new Map();
    for (let i = 0; i < words.length - 1; i++) {
      const bg = words[i] + ' ' + words[i + 1];
      const count = (bigramCounts.get(bg) || 0) + 1;
      bigramCounts.set(bg, count);
      if (count === 2) repeatedBigrams++;
    }
    const bigramRepRatio = words.length > 5 ? repeatedBigrams / (words.length - 1) : 0;

    // Повторяемость длинных основ слов (типична для GPT-2 / RuGPT-3)
    const longWords = words.filter((w) => w.length >= 5);
    const stemCounts = new Map();
    let maxStemCount = 0;
    for (const w of longWords) {
      const stem = w.slice(0, 5);
      const c = (stemCounts.get(stem) || 0) + 1;
      stemCounts.set(stem, c);
      if (c > maxStemCount) maxStemCount = c;
    }
    const topStemShare = longWords.length >= 18 ? maxStemCount / longWords.length : 0;
    const hasRepetitionLoop = wordCount >= 40 && (bigramRepRatio >= 0.03 || topStemShare >= 0.11);

    // Повтор одинаковых стартовых слов/связок предложений
    const starters = sentences.map((s) => s.words[0]).filter(Boolean);
    const uniqueStarters = new Set(starters).size;
    const starterRepeatScore =
      starters.length >= 4 ? clamp((1 - uniqueStarters / starters.length) * 140, 0, 100) : 15;

    // В ИИ-текстах средней длины Guiraud часто высокий, но с повторяющимися связками
    const transitionHits = aiHits.filter((h) => h.category === 'transition');
    const transitionDensity = wordCount > 0 ? (transitionHits.length / wordCount) * 100 : 0;
    let stemLoopScore = topStemShare >= 0.07 ? clamp((topStemShare - 0.06) * 450, 0, 35) : 0;
    let effectiveRepetitionLoop = hasRepetitionLoop;
    // Художественные повторы образов в литературе без ИИ-связок не считаем зацикливанием LLM
    if (hasDialogueOrLiterary && transitionHits.length === 0 && bigramRepRatio < 0.04) {
      stemLoopScore = 0;
      effectiveRepetitionLoop = false;
    }
    const predictabilityScore = clamp(
      starterRepeatScore * 0.35 +
        clamp(transitionDensity * 28, 0, 55) +
        clamp(bigramRepRatio * 520, 0, 38) +
        stemLoopScore,
      0,
      100
    );

    // 5. Плотность клише и баззвордов
    const clicheHits = aiHits.filter(
      (h) => h.category === 'cliche' || h.category === 'buzzword'
    );
    const clicheWeightSum = clicheHits.reduce((sum, h) => sum + h.weight, 0);
    const normFactor = Math.max(wordCount / 100, 0.75);
    const clicheScore = clamp((clicheWeightSum / normFactor) * 4.4, 0, 100);

    // 6. Структурные шаблоны и форматирование (риторические антитезы, триады, Markdown-списки)
    const structHits = aiHits.filter(
      (h) => h.category === 'rhetoric' || h.category === 'formatting'
    );
    const structWeightSum = structHits.reduce((sum, h) => sum + h.weight, 0);
    const structureScore = clamp((structWeightSum / normFactor) * 4.5, 0, 100);

    // 7. Индекс стерильности / отсутствия человеческих маркеров
    const humanWeightSum = humanHits.reduce((sum, h) => sum + h.weight, 0);
    const humanDensity = (humanWeightSum / normFactor) * 4.8;
    // Живая взрывная проза без AI-маркеров не должна получать завышенную стерильность
    let baselineSynthetic = wordCount >= 35 ? 64 : 45;
    if (aiHits.length === 0 && uniformityScore <= 45) {
      baselineSynthetic = Math.round(24 + uniformityScore * 0.5);
    } else if (uniformityScore >= 70 && wordCount >= 35) {
      baselineSynthetic = 68;
    }
    const markerBoost = clamp((aiHits.length / normFactor) * 8, 0, 36);
    const syntheticToneScore = clamp(baselineSynthetic + markerBoost - humanDensity * 1.45, 0, 100);

    // Итоговый процент ИИ (взвешенная комбинация)
    let rawAi =
      clicheScore * 0.28 +
      structureScore * 0.24 +
      uniformityScore * 0.17 +
      predictabilityScore * 0.13 +
      syntheticToneScore * 0.18;

    // Нелинейное усиление при множестве явных AI-клише разных категорий
    const activeCategories = new Set(aiHits.map((h) => h.category)).size;
    if (activeCategories >= 3) rawAi += 10;
    else if (activeCategories === 2 && aiHits.length >= 3) rawAi += 5;

    // Скрытый современный ИИ без попсовых штампов и старые зацикленные LLM
    if (
      uniformityScore >= 75 &&
      syntheticToneScore >= 58 &&
      (paraSymmetry || transitionHits.length >= 2 || effectiveRepetitionLoop)
    ) {
      rawAi += 24;
    } else if (effectiveRepetitionLoop && uniformityScore >= 60) {
      rawAi += 16;
    }

    // Если человеческих маркеров ощутимо больше, чем AI-маркеров — сдвигаем вниз
    if (humanHits.length >= 2 && aiHits.length <= 1) {
      rawAi -= 16;
    }

    // Калибровка чувствительности до обнуления шумового порога
    if (sensitivity === 'strict') rawAi += 8;
    else if (sensitivity === 'relaxed') rawAi -= 8;

    // Шумоподавление для художественных/живых текстов без реальных ИИ-паттернов -> 0%
    const noiseCap = sensitivity === 'strict' ? 12 : 22;
    if (aiHits.length <= 1 && clicheScore === 0 && !effectiveRepetitionLoop && rawAi <= noiseCap) {
      rawAi = 0;
    } else if (rawAi <= 14 && sensitivity !== 'strict') {
      rawAi = 0;
    }

    const aiPercent = wordCount > 0 ? clamp(round(rawAi), 0, 99) : 0;
    const humanPercent = 100 - aiPercent;

    // Уровень достоверности по длине текста
    let confidence;
    if (wordCount < 25) {
      confidence = {
        level: 'low',
        label: 'Низкая точность (мало слов)',
        hint: 'Для надёжного вердикта желательно от 40–50 слов.'
      };
    } else if (wordCount < 75) {
      confidence = {
        level: 'medium',
        label: 'Средняя точность',
        hint: 'Достаточно для выявления явных клише, статистика набирает силу.'
      };
    } else {
      confidence = {
        level: 'high',
        label: 'Высокая точность',
        hint: 'Оптимальный объём для стилометрии и поиска нейромаркеров.'
      };
    }

    // Вердикт
    let verdict;
    if (aiPercent >= 75) {
      verdict = {
        code: 'ai',
        title: 'Высокая вероятность генерации ИИ',
        subtitle: 'Обнаружены характерные нейромаркеры, шаблонные связки и ровный машинный ритм.'
      };
    } else if (aiPercent >= 45) {
      verdict = {
        code: 'mixed',
        title: 'Смешанный / гибридный текст',
        subtitle: 'Сочетает живые фрагменты с элементами нейросетевой редактуры или генерации.'
      };
    } else if (aiPercent >= 25) {
      verdict = {
        code: 'mostly_human',
        title: 'Скорее написано человеком',
        subtitle: 'Преобладает естественный стиль; найдены лишь единичные формальные обороты.'
      };
    } else {
      verdict = {
        code: 'human',
        title: 'Написано человеком',
        subtitle: 'Живой ритм, индивидуальная лексика и отсутствие явных шаблонов LLM.'
      };
    }

    // Попредложенческий скоринг для тепловой карты
    const analyzedSentences = sentences.map((s) => {
      const sAiHits = aiHits.filter((h) => h.start < s.end && h.end > s.start);
      const sHumanHits = humanHits.filter((h) => h.start < s.end && h.end > s.start);

      let localScore = 24;
      // Вклад AI-маркеров внутри предложения
      for (const h of sAiHits) {
        localScore += h.weight * 4.2;
      }
      // Вклад машинной средней длины предложения, если нет человеческих маркеров
      if (s.wordCount >= 12 && s.wordCount <= 25 && sHumanHits.length === 0) {
        localScore += 10;
      }
      // Снижение за живые маркеры
      for (const hh of sHumanHits) {
        localScore -= hh.weight * 4.5;
      }
      // Короткая живая реплика (<= 5 слов) без клише выглядит по-человечески
      if (s.wordCount <= 5 && sAiHits.length === 0) {
        localScore -= 12;
      }

      const finalLocal = clamp(round(localScore), 3, 98);
      const level = finalLocal >= 65 ? 'high' : finalLocal >= 38 ? 'medium' : 'low';

      return {
        index: s.index,
        text: s.text,
        start: s.start,
        end: s.end,
        wordCount: s.wordCount,
        score: finalLocal,
        level,
        aiHits: sAiHits,
        humanHits: sHumanHits
      };
    });

    // Группировка найденных маркеров для правой/нижней панели
    const groupMap = new Map();
    for (const h of [...aiHits, ...humanHits]) {
      if (!groupMap.has(h.id)) {
        groupMap.set(h.id, {
          id: h.id,
          category: h.category,
          label: h.label,
          description: h.description,
          weight: h.weight,
          isHuman: h.isHuman,
          count: 0,
          examples: []
        });
      }
      const entry = groupMap.get(h.id);
      entry.count++;
      if (entry.examples.length < 3) {
        entry.examples.push({
          text: h.matchText,
          start: h.start,
          end: h.end
        });
      }
    }

    if (effectiveRepetitionLoop) {
      groupMap.set('stat_repetition', {
        id: 'stat_repetition',
        category: 'transition',
        label: 'Повторяемость биграмм и основ слов',
        description: `Повторы связок (${Math.round(bigramRepRatio * 100)}%) или навязчивый повтор одной основы — типичный паттерн ранних LLM.`,
        weight: 8,
        isHuman: false,
        count: repeatedBigrams || maxStemCount,
        examples: []
      });
    }

    const groupedMarkers = Array.from(groupMap.values()).sort((a, b) => {
      if (a.isHuman !== b.isHuman) return a.isHuman ? 1 : -1;
      return b.count * b.weight - a.count * a.weight;
    });

    const highlightSpans = resolveNonOverlappingSpans([...aiHits, ...humanHits]);

    return {
      empty: false,
      aiPercent,
      humanPercent,
      verdict,
      confidence,
      telemetry: {
        chars: text.length,
        charsNoSpaces: text.replace(/\s/g, '').length,
        words: wordCount,
        sentences: sentences.length,
        paragraphs: paragraphs.length,
        readingTimeSec: Math.max(1, Math.round((wordCount / 180) * 60)),
        avgSentenceLen: Number(sentStats.mean.toFixed(1)),
        burstinessCV: Number(sentStats.cv.toFixed(2)),
        emDashes: emDashCount,
        emDashPer100: Number(emDashPer100.toFixed(2)),
        lexicalDiversity: Number(guiraud.toFixed(2)),
        aiMarkersCount: aiHits.length,
        humanMarkersCount: humanHits.length
      },
      subScores: {
        cliche: round(clicheScore),
        structure: round(structureScore),
        uniformity: round(uniformityScore),
        predictability: round(predictabilityScore),
        syntheticTone: round(syntheticToneScore)
      },
      hits: [...aiHits, ...humanHits],
      highlightSpans,
      groupedMarkers,
      sentences: analyzedSentences
    };
  }

  const exported = {
    analyzeText,
    extractWords,
    splitSentencesWithOffsets
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exported;
  }
  global.NeuroAnalyzer = exported;
})(typeof window !== 'undefined' ? window : globalThis);
