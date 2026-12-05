(function (global) {
  'use strict';

  const CATEGORY_META = {
    cliche: {
      id: 'cliche',
      name: 'Нейро-клише и штампы',
      shortName: 'Клише',
      color: '#f43f5e',
      description: 'Устойчивые вводные фразы и обобщения, которые LLM используют в разы чаще людей.'
    },
    rhetoric: {
      id: 'rhetoric',
      name: 'Синтаксические шаблоны ИИ',
      shortName: 'Шаблоны',
      color: '#a855f7',
      description: 'Конструкции вида «не только X, но и Y», «это не просто..., а...» и триадные перечисления.'
    },
    transition: {
      id: 'transition',
      name: 'Стерильные связки',
      shortName: 'Связки',
      color: '#f59e0b',
      description: 'Формальные логические переходы («таким образом», «кроме того», «подводя итог»).'
    },
    buzzword: {
      id: 'buzzword',
      name: 'Абстрактные баззворды',
      shortName: 'Баззворды',
      color: '#ec4899',
      description: 'Возвышенная абстрактная лексика без фактов («синергия», «парадигма», «катализатор», «delve»).'
    },
    formatting: {
      id: 'formatting',
      name: 'Типографика и структура LLM',
      shortName: 'Структура',
      color: '#22d3ee',
      description: 'Характерная Markdown-разметка: списки «**Заголовок:** текст» и эмодзи-буллиты.'
    }
  };

  // Вспомогательная сборка границ слов для кириллицы и латиницы
  const WB_L = '(?<![а-яёa-z0-9])';
  const WB_R = '(?![а-яёa-z0-9])';

  function rx(pattern, flags = 'giu') {
    return new RegExp(WB_L + '(?:' + pattern + ')' + WB_R, flags);
  }

  // === УМНЫЙ ДЕТЕКТОР ТРИАДНОЙ СИММЕТРИИ (без ложных срабатываний на деепричастных оборотах) ===
  const RU_GERUND_EXCEPTIONS = new Set([
    'любовь', 'кровь', 'свекровь', 'морковь', 'бровь', 'церковь', 'обувь',
    'вновь', 'вдруг', 'против', 'напротив', 'обрыв', 'прорыв', 'взрыв', 'призыв',
    'отзыв', 'перерыв', 'состав', 'устав', 'сустав', 'рукав', 'нрав', 'сплав',
    'ленив', 'красив', 'счастлив', 'правдив', 'молчалив', 'терпелив', 'учтив',
    'игрив', 'актив', 'позитив', 'креатив', 'мотив', 'массив', 'архив', 'коллектив',
    'объектив', 'детектив', 'консерватив', 'дешевле', 'большая', 'малая', 'новая',
    'старая', 'другая', 'такая', 'какая', 'всякая', 'живая', 'прямая', 'простая',
    'чистая', 'пустая', 'густая', 'крутая', 'золотая', 'деловая', 'ключевая', 'целевая'
  ]);

  const RU_STOPWORDS = new Set([
    'что', 'чтобы', 'чтоб', 'когда', 'если', 'хотя', 'потому', 'поэтому', 'однако',
    'зато', 'ведь', 'даже', 'уже', 'еще', 'ещё', 'тут', 'там', 'здесь', 'вдруг',
    'потом', 'затем', 'сначала', 'теперь', 'сегодня', 'вчера', 'завтра', 'именно',
    'просто', 'очень', 'совсем', 'вообще', 'кстати', 'который', 'которая', 'которое',
    'которые', 'которого', 'которой', 'которых', 'которым', 'также', 'тоже', 'более',
    'менее', 'после', 'перед', 'между', 'через', 'около', 'вместо', 'кроме', 'вместе',
    'него', 'неё', 'нее', 'них', 'меня', 'тебя', 'себя', 'нас', 'вас', 'того', 'этого',
    'своего', 'всего', 'одного', 'кому', 'чему', 'чего', 'кого', 'кем', 'чем', 'кто',
    'как', 'где', 'куда', 'откуда', 'почему', 'зачем', 'сколько', 'лишь', 'только', 'либо'
  ]);

  const RU_PREPOSITIONS = new Set([
    'в', 'во', 'на', 'для', 'к', 'ко', 'с', 'со', 'по', 'о', 'об', 'от', 'без',
    'из', 'через', 'при', 'про', 'под', 'над', 'за', 'до', 'у', 'ради', 'между'
  ]);

  const RU_PAST_NOUN_EXCEPTIONS = new Set([
    'стол', 'стул', 'пол', 'зал', 'канал', 'сигнал', 'потенциал', 'материал',
    'идеал', 'финал', 'журнал', 'квартал', 'узел', 'угол', 'цикл', 'смысл',
    'стиль', 'цель', 'роль', 'пыль', 'боль', 'соль', 'ноль', 'мораль', 'деталь',
    'модель', 'панель', 'отрасль', 'мысль', 'школа', 'сила', 'воля', 'доля',
    'земля', 'неделя', 'семья', 'статья', 'число', 'тепло', 'крыло', 'кресло',
    'дело', 'тело', 'масло', 'слово', 'правило', 'начало', 'зеркало', 'стекло',
    'топливо', 'жилище', 'усилие', 'изделие', 'наличие', 'величие', 'отличие',
    'земли', 'детали', 'модели', 'цели', 'роли', 'силы', 'школы', 'недели', 'мысли'
  ]);

  const RU_INF_NOUN_EXCEPTIONS = new Set([
    'путь', 'сеть', 'связь', 'жизнь', 'смерть', 'часть', 'власть', 'область',
    'память', 'печать', 'кровать', 'тетрадь', 'радость', 'скорость', 'гибкость',
    'вещь', 'ночь', 'дочь', 'печь', 'речь', 'девять', 'десять', 'опять', 'вспять',
    'суть', 'грудь', 'площадь', 'лошадь', 'очередь', 'ступень', 'тень', 'лень'
  ]);

  const RU_PRES_NOUN_EXCEPTIONS = new Set([
    'свет', 'цвет', 'ответ', 'совет', 'привет', 'билет', 'пакет', 'сюжет', 'секрет',
    'предмет', 'бюджет', 'интернет', 'момент', 'элемент', 'процент', 'инструмент',
    'аргумент', 'документ', 'результат', 'формат', 'контакт', 'факт', 'проект',
    'эффект', 'объект', 'субъект', 'аспект', 'контекст', 'текст', 'метод', 'кредит',
    'лимит', 'магнит', 'аппетит', 'дефицит', 'приоритет', 'авторитет', 'аудит',
    'университет', 'иммунитет', 'суверенитет', 'комитет', 'кабинет', 'ракет',
    'аппарат', 'агрегат', 'кандидат', 'адвокат', 'депутат', 'солдат', 'климат',
    'закат', 'плакат', 'мандат', 'синдром', 'алгоритм', 'опыт', 'быт', 'сбыт', 'вид'
  ]);

  function isRussianGerund(word) {
    const w = word.toLowerCase();
    if (w.length < 4 || RU_GERUND_EXCEPTIONS.has(w)) return false;
    if (/(?:вшись|вши|явшись|авшись|ившись|увшись|евшись|аясь|яясь|уясь|ясь)$/.test(w)) {
      return true;
    }
    // Деепричастия сов. вида на -в/-ши: закрыв, подумав, оставив, сделав, поняв, взяв
    if (w.length >= 5 && /(?:ав|яв|ив|ев|ув|ыв|нув|шив|ши)$/.test(w) && !/(?:тив|сив|зив|лив|рив)$/.test(w)) {
      return true;
    }
    // Типичные деепричастия несов. вида на -ая/-яя (от глагольных основ на гласную: работая, читая, изучая, создавая, глядя)
    if (w.length >= 5 && /(?:тая|таясь|бая|вая|дая|жая|зая|кая|лая|мая|ная|пая|рая|сая|чая|шая|щая|няя|няясь|ия|уя|ея)$/.test(w)) {
      // Отличаем от прилагательных типа "большая", "новая", "гибкая", "чёткая"
      if (/(?:[аоуыэяеёюи]я)$/.test(w) && !/(?:овая|евая|ивая|ывая|ская|цкая|кая)$/.test(w)) {
        return true;
      }
    }
    if (/^(?:глядя|сидя|стоя|лёжа|лежа|молча|держа|дыша|слыша|видя|неся|везя|ведя|идя|войдя|выйдя|придя|уйдя|найдя|пройдя)$/.test(w)) {
      return true;
    }
    return false;
  }

  function isRussianVerbPast(w) {
    if (RU_PAST_NOUN_EXCEPTIONS.has(w)) return false;
    return w.length >= 4 && /(?:лся|лась|лось|лись|[аяеиоуы]л|[аяеиоуы]ла|[аяеиоуы]ло|[аяеиоуы]ли)$/.test(w);
  }

  function isRussianVerbPres(w) {
    if (RU_PRES_NOUN_EXCEPTIONS.has(w)) return false;
    return (
      w.length >= 4 &&
      /(?:ает|яет|ует|юет|еет|ирует|ают|яют|уют|юют|еют|ируют|ается|яется|уется|ется|ится|атся|ятся|онит|озит|асит|осит|учит|очит|ачит|шит|жит|дит|тит|вит|пит|мит|сит|рит|лит)$/.test(
        w
      )
    );
  }

  function isRussianInfinitive(w) {
    if (RU_INF_NOUN_EXCEPTIONS.has(w)) return false;
    return w.length >= 4 && /(?:(?:а|я|е|и|о|у|ы)ть(?:ся)?|ти(?:сь)?|чь(?:ся)?)$/.test(w);
  }

  function getRussianAdjGroup(w) {
    if (w.length < 4) return null;
    if (/(?:ый|ий|ой)$/.test(w) && !/(?:гений|критерий|сценарий|комментарий|санаторий|калий|литий|натрий|гелий)$/.test(w)) {
      return 'adj_m';
    }
    if (/(?:ая|яя|ую|юю)$/.test(w) && !/(?:идея|галерея|батарея|статуя|струя|шея|фея)$/.test(w)) {
      return 'adj_f';
    }
    if (/(?:ое|ее|ого|его|ому|ему)$/.test(w) && !/(?:качество|общество|средство|дело|слово|место|право|окно|письмо|число|мнение|решение|значение|развитие|влияние|общение|условие|знание|умение|внимание|состояние|управление|обучение|поколение|население|исследование|направление|событие|открытие|понятие|занятие)$/.test(w)) {
      return 'adj_n';
    }
    if (/(?:ые|ие|ых|их|ыми|ими)$/.test(w) && !/(?:знание|мнение|решение|развитие|условие)$/.test(w)) {
      return 'adj_pl';
    }
    if (/(?:ым|им)$/.test(w) && !/(?:режим|алгоритм|механизм|организм|туризм|гуманизм|экстрим|грим|дым|крым|рим|максимум|минимум)$/.test(w)) {
      return 'adj_instr';
    }
    return null;
  }

  function isRussianAdverb(w) {
    if (w.length < 4 || RU_STOPWORDS.has(w)) return false;
    if (/(?:ое|ее|ого|его|ство|ние|тие|ция)$/.test(w)) return false;
    if (/(?:ее|ей|ше)$/.test(w)) return true; // быстрее, проще, выше, лучше
    if (/(?:ски|цки)$/.test(w)) return true;
    // Наречия на -о/-е (быстро, надёжно, качественно, эффективно), но отсекаем ср.р. сущ. на -тво/-ло/-но/-мо/-цо
    if (/(?:нно|льно|вно|жно|тно|сно|чно|дко|гко|зко|шко|стро|дро|бро|пло)$/.test(w)) {
      return !/(?:окно|зерно|пятно|бревно|дно|вино|кино|полотно|волокно|письмо|число|масло|тепло|стекло|дело|тело|место|кресло)$/.test(w);
    }
    return false;
  }

  function classifyRussianSingleWord(w) {
    if (!w || w.length < 3 || RU_STOPWORDS.has(w) || RU_PREPOSITIONS.has(w)) return null;
    if (isRussianGerund(w)) return null;
    if (isRussianVerbPast(w)) return null; // Цепочки глаголов прош. вр. — живое повествование, не ИИ-триада
    if (isRussianInfinitive(w)) return 'inf';
    if (isRussianVerbPres(w)) return 'verb_pres';
    if (isRussianAdverb(w)) return 'adv';
    const adj = getRussianAdjGroup(w);
    if (adj === 'adj_instr') return null; // Художественные цепочки эпитетов в творительном падеже не считаем ИИ-триадой
    if (adj) return adj;
    // Существительное (не местоимение и не краткое причастие/наречие)
    if (w.length >= 4 && !/(?:ен|на|но|ны)$/.test(w)) {
      return 'noun';
    }
    if (w.length >= 4) return 'noun';
    return null;
  }

  function classifyRussianSlot(words) {
    if (!words.length || words.length > 3) return null;
    for (const w of words) {
      if (RU_STOPWORDS.has(w) || isRussianGerund(w) || isRussianVerbPast(w)) return null;
    }

    if (words.length === 1) {
      const cls = classifyRussianSingleWord(words[0]);
      return cls ? { kind: cls, prep: null, head: words[0] } : null;
    }

    // Проверка предложной группы: [предлог] + [слово] (+ [слово])
    if (RU_PREPOSITIONS.has(words[0])) {
      const rest = words.slice(1);
      if (rest.length === 1) {
        const c = classifyRussianSingleWord(rest[0]);
        if (c === 'noun' || (c && c.startsWith('adj_'))) {
          return { kind: 'prep_np', prep: words[0], head: rest[0] };
        }
      } else if (rest.length === 2) {
        const adj = getRussianAdjGroup(rest[0]);
        const head = classifyRussianSingleWord(rest[1]);
        if (adj && (head === 'noun' || head === 'adj_n')) {
          return { kind: 'prep_np', prep: words[0], head: rest[1] };
        }
      }
      return null;
    }

    // Двухсловная именная группа: [прилагательное] + [существительное] или [сущ] + [сущ в Р.п.]
    if (words.length === 2) {
      const w0 = words[0];
      const w1 = words[1];
      if (isRussianVerbPres(w0) || isRussianInfinitive(w0)) return null;
      const adj0 = getRussianAdjGroup(w0);
      const cls1 = classifyRussianSingleWord(w1);
      if (adj0 && (cls1 === 'noun' || cls1 === 'adj_n')) {
        return { kind: 'np', prep: null, head: w1 };
      }
      // Например: "рост выручки", "снижение затрат", "удержание клиентов"
      const cls0 = classifyRussianSingleWord(w0);
      if (cls0 === 'noun' && cls1 === 'noun' && w0.length >= 4 && w1.length >= 5) {
        return { kind: 'np_gen', prep: null, head: w0 };
      }
      return null;
    }

    return null;
  }

  function hasClauseGerundBefore(text, pos) {
    // Смотрим фрагмент предложения от ближайшей границы [.!?;:\n—()] до pos
    const sliceStart = Math.max(0, pos - 120);
    const prefix = text.slice(sliceStart, pos);
    const bound = Math.max(
      prefix.lastIndexOf('.'),
      prefix.lastIndexOf('!'),
      prefix.lastIndexOf('?'),
      prefix.lastIndexOf(';'),
      prefix.lastIndexOf(':'),
      prefix.lastIndexOf('\n'),
      prefix.lastIndexOf('—'),
      prefix.lastIndexOf('('),
      prefix.lastIndexOf(')')
    );
    const clauseTail = bound >= 0 ? prefix.slice(bound + 1) : prefix;
    // Если сразу перед слотом А нет запятой, проверяем слова в этом же непрерывном куске до А
    const lastComma = clauseTail.lastIndexOf(',');
    const continuousLeft = lastComma >= 0 ? clauseTail.slice(lastComma + 1) : clauseTail;
    const leftWords = (continuousLeft.match(/[а-яё]+/giu) || []).map((w) => w.toLowerCase());
    for (const lw of leftWords) {
      if (isRussianGerund(lw)) return true;
    }
    return false;
  }

  function hasCommaFourthElementBefore(text, pos, expectedKind) {
    const sliceStart = Math.max(0, pos - 60);
    const left = text.slice(sliceStart, pos);
    const m = left.match(/([а-яё]{3,20}(?:\s+[а-яё]{3,20})?),\s*$/iu);
    if (!m) return false;
    const prevWords = m[1].toLowerCase().split(/\s+/);
    const prevCls = classifyRussianSlot(prevWords);
    return Boolean(prevCls && prevCls.kind === expectedKind);
  }

  function findRussianTriads(text) {
    const matches = [];
    // Ищем центр конструкции: ", <B>,? и <C_window>" в рамках одной строки без знаков разрыва
    const centerRx = /,\s+([а-яё]{2,20}(?:\s+[а-яё]{2,20}){0,2})\s*,?\s+и\s+([а-яё]{2,20}(?:\s+[а-яё]{2,20}){0,2})/giu;
    let m;
    while ((m = centerRx.exec(text)) !== null) {
      const commaPos = m.index;
      const bRaw = m[1];
      const bWords = bRaw.toLowerCase().split(/\s+/);
      const clsB = classifyRussianSlot(bWords);
      if (!clsB) continue;

      const cWindowRaw = m[2];
      const cWindowParts = [];
      const cWordRx = /[а-яё]+/giu;
      let cw;
      while ((cw = cWordRx.exec(cWindowRaw)) !== null) {
        cWindowParts.push({ word: cw[0], endOffset: cw.index + cw[0].length });
      }
      if (cWindowParts.length < bWords.length) continue;

      // Берём для C столько же слов, сколько в B (а для предложной группы с прилагательным добираем опорное сущ.)
      let cTaken = cWindowParts.slice(0, bWords.length);
      if (
        clsB.kind === 'prep_np' &&
        cWindowParts.length > cTaken.length &&
        getRussianAdjGroup(cTaken[cTaken.length - 1].word.toLowerCase()) &&
        classifyRussianSingleWord(cWindowParts[cTaken.length].word.toLowerCase()) === 'noun'
      ) {
        cTaken = cWindowParts.slice(0, bWords.length + 1);
      }
      const cWords = cTaken.map((p) => p.word.toLowerCase());
      const clsC = classifyRussianSlot(cWords);
      if (!clsC || clsC.kind !== clsB.kind) continue;
      if (clsB.prep && clsC.prep !== clsB.prep) continue;

      const cEndAbs = m.index + m[0].length - cWindowRaw.length + cTaken[cTaken.length - 1].endOffset;

      // Теперь извлекаем ровно bWords.length слов слева от первой запятой (для A)
      const leftChunk = text.slice(Math.max(0, commaPos - 70), commaPos);
      // Внутри leftChunk не должно быть знаков разрыва после последнего разделителя
      const aMatch = leftChunk.match(/([а-яё]{2,20}(?:\s+[а-яё]{2,20}){0,2})\s*$/iu);
      if (!aMatch) continue;
      const aCandidates = aMatch[1].split(/\s+/);
      if (aCandidates.length < bWords.length) continue;

      const aWordsOrig = aCandidates.slice(aCandidates.length - bWords.length);
      const aWords = aWordsOrig.map((w) => w.toLowerCase());
      const clsA = classifyRussianSlot(aWords);
      if (!clsA || clsA.kind !== clsB.kind) continue;
      if (clsB.prep && clsA.prep !== clsB.prep) continue;

      // Вычисляем точный индекс начала A в text
      const tailPattern = aWordsOrig.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+') + '\\s*$';
      const exactLeftMatch = leftChunk.match(new RegExp(tailPattern, 'iu'));
      if (!exactLeftMatch) continue;
      const aStartAbs = Math.max(0, commaPos - 70) + exactLeftMatch.index;

      // Ключевая защита от деепричастных оборотов и списков 4+!
      if (hasClauseGerundBefore(text, aStartAbs)) continue;
      if (hasCommaFourthElementBefore(text, aStartAbs, clsA.kind)) continue;

      matches.push({
        start: aStartAbs,
        end: cEndAbs,
        matchText: text.slice(aStartAbs, cEndAbs)
      });
    }
    return matches;
  }

  const EN_STOPWORDS = new Set([
    'the', 'a', 'an', 'and', 'or', 'but', 'if', 'when', 'while', 'that', 'which',
    'who', 'whom', 'whose', 'where', 'why', 'how', 'is', 'are', 'was', 'were',
    'be', 'been', 'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will',
    'would', 'can', 'could', 'should', 'may', 'might', 'must', 'this', 'these',
    'those', 'they', 'them', 'their', 'you', 'your', 'we', 'our', 'he', 'she', 'it'
  ]);

  function classifyEnglishWord(w) {
    if (!w || w.length < 3 || EN_STOPWORDS.has(w)) return null;
    if (/ly$/.test(w) && w.length >= 5) return 'adv';
    if (/(?:tion|sion|ment|ness|ity|ance|ence|ship|ism)$/.test(w)) return 'abstract_noun';
    if (/(?:able|ible|ive|ous|ful|less|ic|al)$/.test(w)) return 'adj';
    if (/ing$/.test(w)) return 'gerund';
    return 'word';
  }

  function findEnglishTriads(text) {
    const matches = [];
    const rxEn = /(?<![a-z])([a-z]{3,18}),\s+([a-z]{3,18}),?\s+and\s+([a-z]{3,18})(?![a-z])/gi;
    let m;
    while ((m = rxEn.exec(text)) !== null) {
      const a = m[1].toLowerCase();
      const b = m[2].toLowerCase();
      const c = m[3].toLowerCase();
      const ca = classifyEnglishWord(a);
      const cb = classifyEnglishWord(b);
      const cc = classifyEnglishWord(c);
      if (!ca || !cb || !cc) continue;
      if (ca !== cb || cb !== cc) continue;
      if (ca === 'gerund') continue;
      // Защита от 4+ элементов слева
      const left = text.slice(Math.max(0, m.index - 25), m.index);
      if (/[a-z]{3,18},\s*$/i.test(left)) continue;
      matches.push({
        start: m.index,
        end: m.index + m[0].length,
        matchText: m[0]
      });
    }
    return matches;
  }

  const AI_MARKERS = [
    // === 1. КЛИШЕ (RU) ===
    {
      id: 'ru_modern_world',
      category: 'cliche',
      label: '«В современном мире / эпоху»',
      description: 'Классическое шаблонное вступление генеративных моделей.',
      weight: 10,
      regex: rx('в\\s+современн(?:ом|ый)\\s+(?:мире|обществе|цифров[а-яё]+\\s+мире)|в\\s+эпоху\\s+стремительн[а-яё]+\\s+(?:развити[а-яё]+|изменен[а-яё]+|технологи[а-яё]+)')
    },
    {
      id: 'ru_key_role',
      category: 'cliche',
      label: '«Играет ключевую / важную роль»',
      description: 'Универсальный филлер ИИ для заполнения абзацев значимостью.',
      weight: 8,
      regex: rx('игра(?:ет|ют)\\s+(?:ключевую|важную|решающую|значительную|огромную|немаловажную)\\s+роль')
    },
    {
      id: 'ru_integral_part',
      category: 'cliche',
      label: '«Неотъемлемая часть»',
      description: 'Частый штамп при описании привычных явлений.',
      weight: 7,
      regex: rx('явля(?:ется|ются)\\s+неотъемлем(?:ой|ым)\\s+частью|стал(?:а|о|и)?\\s+неотъемлем(?:ой|ым)\\s+частью')
    },
    {
      id: 'ru_worth_noting',
      category: 'cliche',
      label: '«Стоит / важно отметить»',
      description: 'Типичный нейтральный маркер перехода в ответах нейросетей.',
      weight: 7,
      regex: rx('(?:стоит|важно|следует|необходимо|нельзя\\s+не)\\s+(?:отметить|подчеркнуть|упомянуть|учитывать)(?:,\\s*что)?')
    },
    {
      id: 'ru_new_horizons',
      category: 'cliche',
      label: '«Открывает новые горизонты / возможности»',
      description: 'Пафосный шаблон оптимистичного вывода LLM.',
      weight: 8,
      regex: rx('открыва(?:ет|ют)\\s+(?:новые|широкие|безграничные|уникальные)\\s+(?:горизонты|возможности|перспективы)')
    },
    {
      id: 'ru_complex_approach',
      category: 'cliche',
      label: '«Комплексный / индивидуальный подход»',
      description: 'Канцелярское обобщение без конкретных механизмов.',
      weight: 7,
      regex: rx('требу(?:ет|ют)\\s+комплексн[а-яё]+\\s+подход[а-яё]*|комплексн[а-яё]+\\s+подход\\s+к\\s+[а-яё]+')
    },
    {
      id: 'ru_bright_example',
      category: 'cliche',
      label: '«Служит ярким примером»',
      description: 'Штамп связывания тезиса с примером.',
      weight: 7,
      regex: rx('(?:служит|является)\\s+ярким\\s+(?:примером|свидетельством|подтверждением)')
    },
    {
      id: 'ru_journey_dive',
      category: 'cliche',
      label: '«Погрузиться в мир / увлекательное путешествие»',
      description: 'Любимая метафора ИИ для вступлений и гайдов.',
      weight: 9,
      regex: rx('погрузи(?:ться|мся|тесь)\\s+в\\s+(?:мир|атмосферу|глубины)|увлекательн(?:ое|ым|ого)\\s+путешестви(?:е|ем|я)')
    },
    {
      id: 'ru_fine_line',
      category: 'cliche',
      label: '«Тонкая грань / баланс между»',
      description: 'Искусственное противопоставление для создания глубины.',
      weight: 7,
      regex: rx('тонк(?:ая|ой|ую)\\s+гран[ьи]\\s+между|найти\\s+(?:идеальный|хрупкий|тонкий)?\\s*баланс\\s+между|золотая\\s+середина')
    },
    {
      id: 'ru_double_edged',
      category: 'cliche',
      label: '«Палка о двух концах»',
      description: 'Буквальная калька с английского AI-штампа "double-edged sword".',
      weight: 9,
      regex: rx('палк(?:а|ой)\\s+о\\s+двух\\s+концах|обоюдоостр(?:ый|ым)\\s+меч(?:ом)?')
    },

    // === 2. СИНТАКСИЧЕСКИЕ ШАБЛОНЫ (RU & EN) ===
    {
      id: 'ru_not_just_but_also',
      category: 'rhetoric',
      label: '«Не просто X, а (целый) Y» / «Не только X, но и Y»',
      description: 'Фирменная синтаксическая формула GPT-4, Claude и Gemini для усиления значимости.',
      weight: 10,
      regex: rx('это\\s+не\\s+просто\\s+[^,.!?;\\n]{3,45},\\s*(?:а|но\\s+и)\\s+[^,.!?;\\n]{3,60}|не\\s+только\\s+[^,.!?;\\n]{3,45},\\s*но\\s+и\\s+[^,.!?;\\n]{3,55}')
    },
    {
      id: 'en_not_just_but_also',
      category: 'rhetoric',
      label: '«Not just X, but also Y» / «More than just»',
      description: 'Характерная риторическая антитеза англоязычных LLM.',
      weight: 10,
      regex: rx('not\\s+(?:just|only|merely)\\s+[^,.!?;\\n]{3,45},?\\s+but\\s+(?:also\\s+)?[^,.!?;\\n]{3,55}|more\\s+than\\s+just\\s+[^,.!?;\\n]{3,45}[—–-]\\s*(?:it\\s+is|it\'s)')
    },
    {
      id: 'ru_triad_list',
      category: 'rhetoric',
      label: 'Триадная симметрия «A, B и C»',
      description: 'Риторическое группирование однородных понятий строго по три (с морфологической фильтрацией деепричастных оборотов).',
      weight: 6,
      findMatches: findRussianTriads
    },
    {
      id: 'en_triad_list',
      category: 'rhetoric',
      label: 'Triadic symmetry «A, B, and C»',
      description: 'Характерное для LLM группирование однородных определений или понятий строго по три.',
      weight: 6,
      findMatches: findEnglishTriads
    },

    // === 3. СТЕРИЛЬНЫЕ СВЯЗКИ И ИТОГИ (RU & EN) ===
    {
      id: 'ru_conclusion',
      category: 'transition',
      label: '«Подводя итог / В заключение»',
      description: 'Роботизированное подведение черты в конце текста.',
      weight: 9,
      regex: rx('подводя\\s+итог(?:и)?|в\\s+заключение\\s+(?:стоит|можно|хочется)\\s+(?:отметить|сказать|подчеркнуть)|таким\\s+образом,\\s+(?:можно\\s+(?:сделать\\s+вывод|сказать|заключить)|мы\\s+видим)|резюмируя\\s+(?:вышесказанное|всё\\s+вышеперечисленное)')
    },
    {
      id: 'ru_moreover',
      category: 'transition',
      label: 'Канцелярские связки («Кроме того / Вместе с тем / При этом»)',
      description: 'Регулярное начало фраз и абзацев шаблонными логическими связками.',
      weight: 6,
      regex: /(?:^|\n|[.!?]\s+)(?<![а-яёa-z0-9])(?:(?:кроме\s+того|более\s+того|помимо\s+этого|в\s+свою\s+очередь|с\s+одной\s+стороны|с\s+другой\s+стороны|в\s+данном\s+контексте|вместе\s+с\s+тем|несмотря\s+на\s+это|как\s+правило|тем\s+не\s+менее|таким\s+образом),|(?:при\s+этом|в\s+результате|в\s+конечном\s+счёте|в\s+итоге|поэтому)(?![а-яёa-z0-9]),?)/giu
    },
    {
      id: 'en_transitions',
      category: 'transition',
      label: '«In conclusion / Furthermore / Moreover»',
      description: 'Характерные формальные связки в английском AI-тексте.',
      weight: 7,
      regex: /(?:^|\n|[.!?]\s+)(?<![а-яёa-z0-9])(?:in\s+conclusion|furthermore|moreover|additionally|consequently|nevertheless|that\s+being\s+said|ultimately|in\s+summary),(?![а-яёa-z0-9])/giu
    },

    // === 4. БАЗЗВОРДЫ (RU & EN) ===
    {
      id: 'ru_buzzwords',
      category: 'buzzword',
      label: 'Абстрактные нейро-слова (многогранный, синергия, парадигма...)',
      description: 'Слова с высоким коэффициентом AI-перепредставленности в русском языке.',
      weight: 7,
      regex: rx('многогранн[а-яё]*|синерги[а-яё]+|парадигм[а-яё]*|катализатор[а-яё]*|краеугольн[а-яё]+\\s+кам[а-яё]+|трансформаци[а-яё]+|экосистем[а-яё]+|бесшовн[а-яё]+|фундаментальн[а-яё]+\\s+(?:сдвиг|основ|значени)|переосмыслен[а-яё]+|масштабируем[а-яё]+')
    },
    {
      id: 'en_buzzwords',
      category: 'buzzword',
      label: 'English LLM buzzwords (delve, tapestry, landscape, leverage...)',
      description: 'Слова, ставшие визитной карточкой ChatGPT/Claude на английском.',
      weight: 9,
      regex: rx('delv(?:e|ing|ed)|tapestry|testament\\s+to|ever-evolving|fast-paced\\s+(?:world|landscape)|pivotal\\s+role|game-changer|seamlessly|foster(?:ing)?|underscore[sd]?|embark\\s+on\\s+a\\s+journey|unlock(?:ing)?\\s+(?:the\\s+)?(?:full\\s+)?potential|comprehensive\\s+(?:guide|overview)')
    },

    // === 5. КЛИШЕ (EN) ===
    {
      id: 'en_cliches',
      category: 'cliche',
      label: '«It is worth noting / In today\'s world»',
      description: 'Типовые английские фразы-маркеры языковых моделей.',
      weight: 9,
      regex: rx('in\\s+today\'s\\s+(?:digital|modern|fast-paced)\\s+(?:world|era|age|society)|it\\s+(?:is|\'s)\\s+(?:worth|important)\\s+(?:noting|mentioning)\\s+that|plays\\s+a\\s+(?:crucial|vital|pivotal|key)\\s+role\\s+in')
    },

    // === 6. СТРУКТУРА И ТИПОГРАФИКА ===
    {
      id: 'fmt_bold_colon_list',
      category: 'formatting',
      label: 'Списки «**Заголовок:** описание»',
      description: 'Паттерн форматирования Markdown, которым ИИ структурирует 90% ответов.',
      weight: 10,
      regex: /(?:^|\n)\s*(?:[-*•]|\d+[.)])\s*(?:\*\*[^*\n:]{2,50}(?::\*\*|\*\*:)|[А-ЯA-Z][а-яёa-zA-Z\s-]{2,40}:)\s+/gmu
    },
    {
      id: 'fmt_emoji_bullets',
      category: 'formatting',
      label: 'Эмодзи-буллиты в начале строк',
      description: 'Стиль сгенерированных постов для соцсетей и блогов.',
      weight: 7,
      regex: /(?:^|\n)\s*[🚀✨💡✅🔹📌🔥⚡🎯📊🧠💎🌟]\s+/gmu
    }
  ];

  // Живые человеческие маркеры (снижают процент ИИ, если встречаются естественно)
  const HUMAN_MARKERS = [
    {
      id: 'human_colloquial_ru',
      label: 'Разговорная лексика и частицы',
      description: 'Живые разговорные слова, которые LLM избегают в нейтральном тексте.',
      weight: 8,
      regex: rx('блин|короче|походу|типа\\s+того|прикинь|ваще|норм|фигн[яюи]|честно\\s+говоря|если\\s+честно|на\\s+самом\\s+деле|кстати\\s+говоря|вроде\\s+как|хз|ага|угу|ну\\s+вот|капец|жесть|реально|прикольно')
    },
    {
      id: 'human_colloquial_en',
      label: 'Разговорные англицизмы / сленг',
      description: 'Естественная неформальная речь (tbh, kinda, gonna, btw, lol).',
      weight: 8,
      regex: rx('tbh|imo|imho|btw|lol|lmao|kinda|sorta|gonna|wanna|honestly|literally|stuff\\s+like\\s+that|pretty\\s+much')
    },
    {
      id: 'human_parens_smile',
      label: 'Эмоциональные скобки «)) / ((» или экспрессия',
      description: 'Специфическая рунет-пунктуация и живая интонация.',
      weight: 9,
      regex: /[а-яёa-z0-9][)]{2,}|[а-яёa-z0-9][(]{2,}|[?!]{2,}/giu
    },
    {
      id: 'human_ellipsis',
      label: 'Живые паузы и недосказанность («...»)',
      description: 'Неравномерный поток мыслей с многоточиями.',
      weight: 5,
      regex: /[а-яёa-z]\.\.\.(?:\s|$)/giu
    },
    {
      id: 'human_first_person_concrete',
      label: 'Конкретный бытовой контекст от 1-го лица',
      description: 'Личные мелкие детали, сомнения, оговорки.',
      weight: 6,
      regex: rx('я\\s+(?:сам|сама|лично|тут|вчера|сегодня|недавно)\\s+[а-яё]+|мне\\s+кажется,\\s+что|не\\s+знаю,\\s+как\\s+у\\s+вас|если\\s+не\\s+ошибаюсь|по\\s+крайней\\s+мере\\s+у\\s+меня')
    },
    {
      id: 'human_dialogue_speech',
      label: 'Прямая речь и диалоговые реплики',
      description: 'Живой диалог или авторские ремарки речи, нетипичные для ИИ-статей.',
      weight: 7,
      regex: /(?:^|\n)\s*—\s+[А-ЯЁA-Z«„"]|—\s*(?:сказал[аи]?|спросил[аи]?|ответил[аи]?|закричал[аи]?|воскликнул[аи]?|подумал[аи]?|вздохнул[аи]?|прошептал[аи]?|говорил[аи]?)(?![а-яёa-z0-9])/giu
    },
    {
      id: 'human_literary_punct',
      label: 'Авторская пунктуация (; ! ?)',
      description: 'Сложная ритмическая и эмоциональная пунктуация художественной прозы.',
      weight: 4,
      regex: /[а-яёa-z»”"][;!?](?:\s|$)/giu
    }
  ];

  const PRESETS = {
    ai_ru: {
      title: 'ChatGPT / Claude (RU)',
      badge: 'Высокий ИИ',
      text: `В современном мире искусственный интеллект играет ключевую роль в трансформации рабочих процессов. Удалённая работа стала неотъемлемой частью корпоративной культуры, открывая широкие горизонты для специалистов по всему миру.

Важно отметить, что успех распределённых команд — это не просто наличие качественного интернета, а комплексный подход к коммуникации и самоорганизации. С одной стороны, сотрудники получают гибкость и автономию. С другой стороны, нельзя не учитывать тонкую грань между работой и личной жизнью.

Ключевые факторы эффективности:
1. **Прозрачная коммуникация**: регулярные созвоны помогают синхронизировать задачи и поддерживать синергию в команде.
2. **Баланс между работой и отдыхом**: чёткие границы рабочего дня предотвращают выгорание — проблему, которая сегодня особенно актуальна — и повышают продуктивность.
3. **Инновационные инструменты**: современные таск-трекеры обеспечивают бесшовное взаимодействие, скорость и масштабируемость процессов.

Подводя итог, можно сделать вывод, что удалённый формат — это яркий пример адаптации бизнеса к новым реалиям. Таким образом, инвестиции в цифровую экосистему открывают новые перспективы для устойчивого роста.`
    },
    hybrid_ru: {
      title: 'Гибрид (Человек + ИИ)',
      badge: 'Смешанный',
      text: `Короче, решили мы в прошлом месяце перевести весь отдел поддержки на нового бота. Поначалу казалось, что это спасёт нас от ночных дежурств, но в первую же пятницу всё пошло немного не по плану — клиенты начали заваливать чат нестандартными вопросами, и скрипт тупо завис на возвратах.

Пришлось срочно садиться и переписывать сценарии руками. На самом деле, живой оператор всё равно нужен хотя бы для сложных кейсов, потому что шаблонное «извините за неудобства» людей только бесит))

Тем не менее, важно отметить, что автоматизация рутинных запросов играет важную роль в снижении нагрузки на команду. В современном мире грамотный баланс между человеческим участием и алгоритмами позволяет не только ускорить обработку заявок, но и повысить лояльность клиентов. Таким образом, комплексный подход к внедрению ИИ открывает новые возможности для развития сервиса.`
    },
    human_ru: {
      title: 'Живой текст человека',
      badge: 'Человек',
      text: `Слушай, вчера ехал домой на последней электричке и вдруг понял, что забыл ключи от дачи в офисе. Причём вспомнил об этом ровно в тот момент, когда двери уже закрылись! Стою в тамбуре, смотрю на дождь за окном и думаю: ну и смысл теперь ехать дальше?

Вышел на следующей станции, дошёл до круглосуточной шаурмы — там, кстати, работает парень из нашего универа, не виделись лет пять. Разговорились, он налил мне крепкого чая в бумажный стаканчик, пока я ждал такси обратно в город. Иногда такие дурацкие накладки выбивают из колеи, а в итоге получается чуть ли не лучший вечер за всю неделю.

Домой добрался уже к двум ночи, мокрый, уставший, зато с нормальным настроением. Ключи, правда, всё равно придётся утром забирать...`
    },
    ai_en: {
      title: 'GPT / Claude (EN)',
      badge: 'English AI',
      text: `In today's fast-paced digital world, artificial intelligence plays a pivotal role in reshaping how creators and engineers solve complex problems. Rather than replacing human ingenuity, modern tools serve as a catalyst for innovation — empowering teams to unlock their full potential.

It is worth noting that adopting AI is not just about automation, but also about rethinking workflows from the ground up. Let's delve into the core pillars of this transformation:

- **Seamless Integration:** Teams can leverage automated pipelines to foster collaboration and boost productivity.
- **Strategic Foresight:** A comprehensive overview of data allows leaders to navigate an ever-evolving landscape with confidence.

In conclusion, the synergy between human intuition and machine precision is a testament to technological progress. Ultimately, those who embrace these shifts will thrive in the new era.`
    }
  };

  global.NeuroMarkers = {
    CATEGORY_META,
    AI_MARKERS,
    HUMAN_MARKERS,
    PRESETS
  };
})(window);
