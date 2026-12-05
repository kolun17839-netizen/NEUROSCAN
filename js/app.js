(function () {
  'use strict';

  const STORAGE_HISTORY_KEY = 'neuroscan_history_v1';
  const GAUGE_CIRCUMFERENCE = 2 * Math.PI * 82; // r = 82 => ~515.22

  const state = {
    sensitivity: 'standard',
    activeView: 'editor',
    markerFilter: 'all',
    lastResult: null,
    displayedPct: 0,
    pctAnimFrame: null,
    history: []
  };

  // DOM
  const els = {
    textInput: document.getElementById('text-input'),
    presetsContainer: document.getElementById('presets-container'),
    viewTabs: document.querySelectorAll('.view-tab'),
    stageViews: {
      editor: document.getElementById('view-editor'),
      heatmap: document.getElementById('view-heatmap'),
      sentences: document.getElementById('view-sentences')
    },
    heatmapOutput: document.getElementById('heatmap-output'),
    sentencesOutput: document.getElementById('sentences-output'),
    tabMarkersBadge: document.getElementById('tab-markers-badge'),
    btnClear: document.getElementById('btn-clear'),
    btnScan: document.getElementById('btn-scan'),
    fileInput: document.getElementById('file-input'),
    dropZone: document.getElementById('drop-zone'),
    sensitivityBtns: document.querySelectorAll('.seg-btn'),
    // Телеметрия
    statChars: document.getElementById('stat-chars'),
    statWords: document.getElementById('stat-words'),
    statSentences: document.getElementById('stat-sentences'),
    statAvglen: document.getElementById('stat-avglen'),
    statCv: document.getElementById('stat-cv'),
    statReadtime: document.getElementById('stat-readtime'),
    // Процент ИИ и вердикт
    gaugeArc: document.getElementById('gauge-arc'),
    aiPercentNum: document.getElementById('ai-percent-num'),
    confidencePill: document.getElementById('confidence-pill'),
    verdictBadge: document.getElementById('verdict-badge'),
    verdictTitle: document.getElementById('verdict-title'),
    verdictSubtitle: document.getElementById('verdict-subtitle'),
    splitAiLabel: document.getElementById('split-ai-label'),
    splitHumanLabel: document.getElementById('split-human-label'),
    splitBarAi: document.getElementById('split-bar-ai'),
    splitBarHuman: document.getElementById('split-bar-human'),
    // Радар и бары
    radarSvg: document.getElementById('radar-svg'),
    subBars: {
      cliche: { val: document.getElementById('sub-cliche'), fill: document.getElementById('bar-cliche') },
      structure: { val: document.getElementById('sub-structure'), fill: document.getElementById('bar-structure') },
      uniformity: { val: document.getElementById('sub-uniformity'), fill: document.getElementById('bar-uniformity') },
      predictability: { val: document.getElementById('sub-predictability'), fill: document.getElementById('bar-predictability') },
      syntheticTone: { val: document.getElementById('sub-syntheticTone'), fill: document.getElementById('bar-syntheticTone') }
    },
    // Список маркеров
    markersList: document.getElementById('markers-list'),
    filterChips: document.querySelectorAll('.filter-chip'),
    // Экспорт и история
    btnCopyReport: document.getElementById('btn-copy-report'),
    btnExportJson: document.getElementById('btn-export-json'),
    btnHistory: document.getElementById('btn-history'),
    historyCount: document.getElementById('history-count'),
    historyDrawer: document.getElementById('history-drawer'),
    historyBackdrop: document.getElementById('history-backdrop'),
    historyList: document.getElementById('history-list'),
    btnCloseHistory: document.getElementById('btn-close-history'),
    btnClearHistory: document.getElementById('btn-clear-history'),
    tooltip: document.getElementById('marker-tooltip'),
    toast: document.getElementById('toast')
  };

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.classList.remove('is-visible');
    }, 2400);
  }

  // === Анимация числа процента ===
  function animatePercent(targetPct) {
    cancelAnimationFrame(state.pctAnimFrame);
    const startPct = state.displayedPct;
    const diff = targetPct - startPct;
    if (diff === 0) {
      els.aiPercentNum.textContent = String(targetPct);
      return;
    }
    const duration = 420;
    const startTime = performance.now();

    function step(now) {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(startPct + diff * eased);
      state.displayedPct = current;
      els.aiPercentNum.textContent = String(current);
      if (progress < 1) {
        state.pctAnimFrame = requestAnimationFrame(step);
      }
    }
    state.pctAnimFrame = requestAnimationFrame(step);
  }

  // === Отрисовка SVG-радара ===
  function renderRadar(subScores) {
    const svg = els.radarSvg;
    const cx = 130;
    const cy = 120;
    const radius = 78;
    const axes = [
      { key: 'cliche', label: 'Клише' },
      { key: 'structure', label: 'Шаблоны' },
      { key: 'uniformity', label: 'Ритм' },
      { key: 'predictability', label: 'Связки' },
      { key: 'syntheticTone', label: 'Тон ИИ' }
    ];
    const count = axes.length;
    const angleOffset = -Math.PI / 2;

    const getPoint = (i, r) => {
      const angle = angleOffset + (i * 2 * Math.PI) / count;
      return {
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle)
      };
    };

    let markup = '';

    // Сетка 4 уровня
    [0.25, 0.5, 0.75, 1].forEach((lvl) => {
      const pts = axes
        .map((_, i) => {
          const p = getPoint(i, radius * lvl);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        })
        .join(' ');
      markup += `<polygon points="${pts}" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="1" />`;
    });

    // Лучи и подписи
    axes.forEach((ax, i) => {
      const pOuter = getPoint(i, radius);
      const pLabel = getPoint(i, radius + 22);
      markup += `<line x1="${cx}" y1="${cy}" x2="${pOuter.x.toFixed(1)}" y2="${pOuter.y.toFixed(1)}" stroke="rgba(148,163,184,0.18)" stroke-width="1" />`;
      markup += `<text x="${pLabel.x.toFixed(1)}" y="${(pLabel.y + 4).toFixed(1)}" text-anchor="middle" fill="#94a3b8" font-size="11" font-family="Inter, sans-serif" font-weight="600">${ax.label}</text>`;
    });

    // Полигон значений
    const dataPts = axes.map((ax, i) => {
      const val = Math.max(4, subScores[ax.key] || 0) / 100;
      return getPoint(i, radius * val);
    });
    const polyStr = dataPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

    markup += `
      <defs>
        <linearGradient id="radarFill" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="rgba(34,211,238,0.45)" />
          <stop offset="100%" stop-color="rgba(244,63,94,0.45)" />
        </linearGradient>
      </defs>
      <polygon points="${polyStr}" fill="url(#radarFill)" stroke="#22d3ee" stroke-width="2" stroke-linejoin="round" />
    `;

    dataPts.forEach((p) => {
      markup += `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" fill="#f1f5f9" stroke="#a855f7" stroke-width="1.5" />`;
    });

    svg.innerHTML = markup;
  }

  // === Тепловая карта текста ===
  function renderHeatmap(text, result) {
    if (!text || result.empty) {
      els.heatmapOutput.innerHTML =
        '<div class="empty-state">Введите или выберите текст, чтобы увидеть карту подсвеченных нейромаркеров.</div>';
      return;
    }

    const spans = result.highlightSpans;
    let html = '';
    let cursor = 0;

    function formatPlainChunk(chunk) {
      return escapeHtml(chunk);
    }

    spans.forEach((span, idx) => {
      if (span.start > cursor) {
        html += formatPlainChunk(text.slice(cursor, span.start));
      }
      const cls = span.isHuman ? 'hm-mark hm-mark--human' : `hm-mark hm-mark--${span.category}`;
      const fragment = escapeHtml(text.slice(span.start, span.end));
      html += `<span class="${cls}" data-span-idx="${idx}" data-start="${span.start}" data-label="${escapeHtml(span.label)}" data-desc="${escapeHtml(span.description)}" data-human="${span.isHuman ? '1' : '0'}">${fragment}</span>`;
      cursor = span.end;
    });

    if (cursor < text.length) {
      html += formatPlainChunk(text.slice(cursor));
    }

    els.heatmapOutput.innerHTML = html;
  }

  // === Попредложенческий разбор ===
  function renderSentences(result) {
    if (result.empty || !result.sentences.length) {
      els.sentencesOutput.innerHTML =
        '<div class="empty-state">Нет предложений для разбора.</div>';
      return;
    }

    els.sentencesOutput.innerHTML = result.sentences
      .map((s) => {
        const aiTags = s.aiHits
          .map((h) => `<span class="mini-tag">🤖 ${escapeHtml(h.label)}</span>`)
          .join('');
        const humanTags = s.humanHits
          .map((h) => `<span class="mini-tag mini-tag--human">🧠 ${escapeHtml(h.label)}</span>`)
          .join('');
        const tagsHtml = aiTags || humanTags ? `<div class="sent-card__tags">${aiTags}${humanTags}</div>` : '';

        return `
          <article class="sent-card sent-card--${s.level}">
            <div class="sent-card__top">
              <span class="sent-card__idx">Предложение #${s.index + 1} · ${s.wordCount} сл.</span>
              <span class="sent-card__score">ИИ ${s.score}%</span>
            </div>
            <p class="sent-card__text">${escapeHtml(s.text)}</p>
            ${tagsHtml}
          </article>
        `;
      })
      .join('');
  }

  // === Список найденных маркеров ===
  function renderMarkersList(result) {
    if (result.empty) {
      els.markersList.innerHTML =
        '<div class="empty-state">После ввода текста здесь появятся все найденные штампы, шаблоны и живые маркеры с пояснениями.</div>';
      return;
    }

    const filtered = result.groupedMarkers.filter((m) => {
      if (state.markerFilter === 'ai') return !m.isHuman;
      if (state.markerFilter === 'human') return m.isHuman;
      return true;
    });

    if (!filtered.length) {
      els.markersList.innerHTML =
        '<div class="empty-state">В выбранном фильтре маркеры не обнаружены.</div>';
      return;
    }

    const catMeta = window.NeuroMarkers.CATEGORY_META;

    els.markersList.innerHTML = filtered
      .map((m) => {
        const catName = m.isHuman ? 'Живой стиль' : (catMeta[m.category]?.shortName || 'Маркер');
        const examplesHtml = m.examples.length
          ? `<div class="marker-card__examples">${m.examples
              .map(
                (ex) =>
                  `<button class="example-jump" data-jump-start="${ex.start}" title="Показать на карте нейромаркеров">«${escapeHtml(ex.text.trim())}»</button>`
              )
              .join('')}</div>`
          : '';

        return `
          <div class="marker-card">
            <div class="marker-card__head">
              <div class="marker-card__title-wrap">
                <span class="cat-pill cat-pill--${m.category}">${escapeHtml(catName)}</span>
                <span class="marker-card__title" title="${escapeHtml(m.label)}">${escapeHtml(m.label)}</span>
              </div>
              <span class="marker-card__count">×${m.count}</span>
            </div>
            <p class="marker-card__desc">${escapeHtml(m.description)}</p>
            ${examplesHtml}
          </div>
        `;
      })
      .join('');
  }

  // === Главная функция обновления UI ===
  function runAnalysis(saveToHistory = false) {
    const text = els.textInput.value;
    const result = window.NeuroAnalyzer.analyzeText(text, {
      sensitivity: state.sensitivity
    });
    state.lastResult = result;

    // Телеметрия
    const t = result.telemetry;
    els.statChars.textContent = String(t.chars);
    els.statWords.textContent = String(t.words);
    els.statSentences.textContent = String(t.sentences);
    els.statAvglen.textContent = `${t.avgSentenceLen} сл.`;
    els.statCv.textContent = t.burstinessCV.toFixed(2);
    els.statReadtime.textContent =
      t.readingTimeSec >= 60 ? `${Math.round(t.readingTimeSec / 60)} мин` : `${t.readingTimeSec} с`;

    els.tabMarkersBadge.textContent = String(t.aiMarkersCount + t.humanMarkersCount);

    // Главный процент и дуга
    animatePercent(result.aiPercent);
    const offset = GAUGE_CIRCUMFERENCE * (1 - result.aiPercent / 100);
    els.gaugeArc.style.strokeDashoffset = offset.toFixed(2);

    if (result.empty) {
      els.gaugeArc.style.stroke = 'url(#gaugeGradHuman)';
    } else if (result.aiPercent >= 65) {
      els.gaugeArc.style.stroke = 'url(#gaugeGradAI)';
    } else if (result.aiPercent >= 38) {
      els.gaugeArc.style.stroke = 'url(#gaugeGradMixed)';
    } else {
      els.gaugeArc.style.stroke = 'url(#gaugeGradHuman)';
    }

    // Вердикт и точность
    els.confidencePill.textContent = result.confidence.label;
    els.confidencePill.title = result.confidence.hint || '';

    const badgeTextMap = {
      empty: 'ОЖИДАНИЕ',
      ai: 'ОБНАРУЖЕН ИИ',
      mixed: 'ГИБРИД / РЕДАКТУРА',
      mostly_human: 'ВЕРОЯТНО ЧЕЛОВЕК',
      human: 'ЧЕЛОВЕЧЕСКИЙ ТЕКСТ'
    };
    els.verdictBadge.className = `verdict-badge verdict-badge--${result.verdict.code}`;
    els.verdictBadge.textContent = badgeTextMap[result.verdict.code] || 'АНАЛИЗ';
    els.verdictTitle.textContent = result.verdict.title;
    els.verdictSubtitle.textContent = result.verdict.subtitle;

    // Split bar
    els.splitAiLabel.textContent = `${result.aiPercent}%`;
    els.splitHumanLabel.textContent = `${result.humanPercent}%`;
    els.splitBarAi.style.width = `${result.aiPercent}%`;
    els.splitBarHuman.style.width = `${result.humanPercent}%`;

    // Суб-метрики и радар
    Object.entries(els.subBars).forEach(([key, pair]) => {
      const v = result.subScores[key] || 0;
      pair.val.textContent = `${v}%`;
      pair.fill.style.width = `${v}%`;
    });
    renderRadar(result.subScores);

    // Детализация
    renderHeatmap(text, result);
    renderSentences(result);
    renderMarkersList(result);

    if (saveToHistory && !result.empty) {
      pushHistory(text, result);
    }
  }

  // === История в localStorage ===
  function loadHistory() {
    try {
      const raw = localStorage.getItem(STORAGE_HISTORY_KEY);
      state.history = raw ? JSON.parse(raw) : [];
    } catch {
      state.history = [];
    }
    renderHistoryDrawer();
  }

  function persistHistory() {
    try {
      localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(state.history));
    } catch {
      // Игнорируем переполнение квоты
    }
  }

  function pushHistory(text, result) {
    const trimmed = text.trim();
    if (!trimmed) return;
    // Не дублируем подряд одинаковый текст
    if (state.history[0] && state.history[0].text === trimmed && state.history[0].aiPercent === result.aiPercent) {
      return;
    }
    state.history.unshift({
      id: Date.now(),
      date: new Date().toLocaleString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }),
      aiPercent: result.aiPercent,
      words: result.telemetry.words,
      text: trimmed
    });
    state.history = state.history.slice(0, 15);
    persistHistory();
    renderHistoryDrawer();
  }

  function renderHistoryDrawer() {
    els.historyCount.textContent = String(state.history.length);
    if (!state.history.length) {
      els.historyList.innerHTML =
        '<div class="empty-state">История пуста. Нажмите «Сканировать текст» или загрузите пример.</div>';
      return;
    }
    els.historyList.innerHTML = state.history
      .map(
        (item) => `
      <div class="history-item" data-history-id="${item.id}">
        <div class="history-item__top">
          <span class="history-item__pct">ИИ: ${item.aiPercent}% · ${item.words} сл.</span>
          <span class="history-item__date">${escapeHtml(item.date)}</span>
        </div>
        <p class="history-item__snippet">${escapeHtml(item.text)}</p>
      </div>
    `
      )
      .join('');
  }

  function toggleHistory(open) {
    els.historyDrawer.classList.toggle('is-open', open);
    els.historyDrawer.setAttribute('aria-hidden', open ? 'false' : 'true');
    els.historyBackdrop.hidden = !open;
  }

  // === Вкладки ===
  function switchView(viewName) {
    state.activeView = viewName;
    els.viewTabs.forEach((btn) => {
      const active = btn.dataset.view === viewName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    Object.entries(els.stageViews).forEach(([key, node]) => {
      node.classList.toggle('is-active', key === viewName);
    });
  }

  // === Инициализация пресетов ===
  function initPresets() {
    const presets = window.NeuroMarkers.PRESETS;
    els.presetsContainer.innerHTML = Object.entries(presets)
      .map(
        ([key, item]) => `
        <button class="preset-btn" data-preset="${key}">
          <span>${escapeHtml(item.title)}</span>
          <span class="preset-btn__tag">${escapeHtml(item.badge)}</span>
        </button>
      `
      )
      .join('');

    els.presetsContainer.addEventListener('click', (e) => {
      const btn = e.target.closest('.preset-btn');
      if (!btn) return;
      const preset = presets[btn.dataset.preset];
      if (!preset) return;
      els.textInput.value = preset.text;
      runAnalysis(true);
      showToast(`Загружен пресет: ${preset.title}`);
    });
  }

  // === Обработчики событий ===
  function bindEvents() {
    let debounceTimer = null;
    els.textInput.addEventListener('input', () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => runAnalysis(false), 120);
    });

    els.btnScan.addEventListener('click', () => {
      els.btnScan.classList.remove('is-scanning');
      void els.btnScan.offsetWidth;
      els.btnScan.classList.add('is-scanning');
      runAnalysis(true);
      if (state.lastResult && !state.lastResult.empty) {
        showToast(`Сканирование завершено: ИИ ${state.lastResult.aiPercent}%`);
      } else {
        showToast('Вставьте текст для сканирования');
      }
    });

    els.btnClear.addEventListener('click', () => {
      els.textInput.value = '';
      switchView('editor');
      runAnalysis(false);
      els.textInput.focus();
    });

    els.viewTabs.forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });

    els.sensitivityBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        state.sensitivity = btn.dataset.sensitivity;
        els.sensitivityBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
        runAnalysis(false);
        showToast(`Режим анализа: ${btn.textContent.trim()}`);
      });
    });

    els.filterChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        state.markerFilter = chip.dataset.filter;
        els.filterChips.forEach((c) => c.classList.toggle('is-active', c === chip));
        if (state.lastResult) renderMarkersList(state.lastResult);
      });
    });

    // Клик по примеру маркера справа -> прыжок на карту и подсветка
    els.markersList.addEventListener('click', (e) => {
      const jumpBtn = e.target.closest('.example-jump');
      if (!jumpBtn) return;
      const startPos = jumpBtn.dataset.jumpStart;
      switchView('heatmap');
      requestAnimationFrame(() => {
        const target = els.heatmapOutput.querySelector(`.hm-mark[data-start="${startPos}"]`);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'center' });
          target.classList.add('is-pulsing');
          setTimeout(() => target.classList.remove('is-pulsing'), 1400);
        }
      });
    });

    // Тултип на карте нейромаркеров
    els.heatmapOutput.addEventListener('mousemove', (e) => {
      const mark = e.target.closest('.hm-mark');
      if (!mark) {
        els.tooltip.hidden = true;
        return;
      }
      const prefix = mark.dataset.human === '1' ? '🧠 Живой маркер: ' : '🤖 Нейромаркер: ';
      els.tooltip.innerHTML = `<strong>${prefix}${escapeHtml(mark.dataset.label)}</strong><span>${escapeHtml(mark.dataset.desc)}</span>`;
      els.tooltip.hidden = false;
      const pad = 14;
      const x = Math.min(window.innerWidth - 315, e.clientX + pad);
      const y = Math.min(window.innerHeight - 110, e.clientY + pad);
      els.tooltip.style.left = `${x}px`;
      els.tooltip.style.top = `${y}px`;
    });

    els.heatmapOutput.addEventListener('mouseleave', () => {
      els.tooltip.hidden = true;
    });

    // Загрузка файла
    function handleFile(file) {
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        els.textInput.value = String(reader.result || '');
        switchView('editor');
        runAnalysis(true);
        showToast(`Файл «${file.name}» загружен`);
      };
      reader.readAsText(file, 'UTF-8');
    }

    els.fileInput.addEventListener('change', (e) => {
      handleFile(e.target.files[0]);
      e.target.value = '';
    });

    ['dragenter', 'dragover'].forEach((evtName) => {
      els.dropZone.addEventListener(evtName, (e) => {
        e.preventDefault();
        els.dropZone.classList.add('is-dragging');
      });
    });
    ['dragleave', 'drop'].forEach((evtName) => {
      els.dropZone.addEventListener(evtName, (e) => {
        e.preventDefault();
        if (evtName === 'drop' && e.dataTransfer?.files?.length) {
          handleFile(e.dataTransfer.files[0]);
        }
        els.dropZone.classList.remove('is-dragging');
      });
    });

    // Копирование отчёта
    els.btnCopyReport.addEventListener('click', async () => {
      const r = state.lastResult;
      if (!r || r.empty) {
        showToast('Сначала введите текст для отчёта');
        return;
      }
      const markersSummary = r.groupedMarkers
        .slice(0, 8)
        .map((m) => `- ${m.isHuman ? '[Человек]' : '[ИИ]'} ${m.label} (×${m.count})`)
        .join('\n');

      const reportText = [
        '=== ОТЧЁТ NEUROSCAN AI ===',
        `Вероятность ИИ: ${r.aiPercent}% (Человек: ${r.humanPercent}%)`,
        `Вердикт: ${r.verdict.title}`,
        `Точность оценки: ${r.confidence.label}`,
        `Слов: ${r.telemetry.words} | Предложений: ${r.telemetry.sentences} | Ср. фраза: ${r.telemetry.avgSentenceLen} сл. | Взрывность CV: ${r.telemetry.burstinessCV}`,
        '',
        'Суб-индексы:',
        `- Клише и баззворды: ${r.subScores.cliche}%`,
        `- Шаблоны и структура: ${r.subScores.structure}%`,
        `- Ровность ритма: ${r.subScores.uniformity}%`,
        `- Стерильные связки: ${r.subScores.predictability}%`,
        `- Синтетичность тона: ${r.subScores.syntheticTone}%`,
        '',
        'Обнаруженные маркеры:',
        markersSummary || '- Явные маркеры не обнаружены'
      ].join('\n');

      try {
        await navigator.clipboard.writeText(reportText);
        showToast('Отчёт скопирован в буфер обмена');
      } catch {
        showToast('Не удалось скопировать в буфер');
      }
    });

    // Экспорт JSON
    els.btnExportJson.addEventListener('click', () => {
      const r = state.lastResult;
      if (!r || r.empty) {
        showToast('Нет данных для экспорта');
        return;
      }
      const payload = {
        exportedAt: new Date().toISOString(),
        sensitivity: state.sensitivity,
        aiPercent: r.aiPercent,
        humanPercent: r.humanPercent,
        verdict: r.verdict,
        confidence: r.confidence,
        telemetry: r.telemetry,
        subScores: r.subScores,
        groupedMarkers: r.groupedMarkers
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `neuroscan-report-${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('JSON-отчёт сохранён');
    });

    // История
    els.btnHistory.addEventListener('click', () => toggleHistory(true));
    els.btnCloseHistory.addEventListener('click', () => toggleHistory(false));
    els.historyBackdrop.addEventListener('click', () => toggleHistory(false));
    els.btnClearHistory.addEventListener('click', () => {
      state.history = [];
      persistHistory();
      renderHistoryDrawer();
      showToast('История очищена');
    });

    els.historyList.addEventListener('click', (e) => {
      const itemEl = e.target.closest('.history-item');
      if (!itemEl) return;
      const id = Number(itemEl.dataset.historyId);
      const found = state.history.find((h) => h.id === id);
      if (!found) return;
      els.textInput.value = found.text;
      toggleHistory(false);
      runAnalysis(false);
      showToast('Текст восстановлен из истории');
    });
  }

  // === Лёгкий нейронный фон на Canvas ===
  function initNeuralBackground() {
    const canvas = document.getElementById('neural-bg');
    if (!canvas) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
    const ctx = canvas.getContext('2d');
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const nodes = Array.from({ length: 34 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.35,
      vy: (Math.random() - 0.5) * 0.35,
      r: 1.4 + Math.random() * 1.4
    }));

    window.addEventListener('resize', () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    });

    function frame() {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 0 || n.x > width) n.vx *= -1;
        if (n.y < 0 || n.y > height) n.vy *= -1;

        ctx.beginPath();
        ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(34, 211, 238, 0.55)';
        ctx.fill();

        for (let j = i + 1; j < nodes.length; j++) {
          const m = nodes[j];
          const dx = n.x - m.x;
          const dy = n.y - m.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 145) {
            ctx.beginPath();
            ctx.moveTo(n.x, n.y);
            ctx.lineTo(m.x, m.y);
            ctx.strokeStyle = `rgba(168, 85, 247, ${(1 - dist / 145) * 0.25})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }

  // === Старт ===
  function init() {
    initNeuralBackground();
    initPresets();
    loadHistory();
    bindEvents();

    // Подгружаем демонстрационный AI-пример при старте для наглядности
    els.textInput.value = window.NeuroMarkers.PRESETS.ai_ru.text;
    runAnalysis(false);
  }

  document.addEventListener('DOMContentLoaded', init);
})();
