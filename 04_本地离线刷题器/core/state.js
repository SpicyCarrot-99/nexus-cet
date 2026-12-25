window.Nexus = window.Nexus || {};

Nexus.State = (function () {
  const MODE_KEY = 'nexus_cet_active_mode';
  const KEYS = {
    cet4: 'nexus_cet4_state_v3',
    cet6: 'nexus_cet6_state_v3'
  };
  const MODE_CONFIGS = {
    cet4: {
      code: 'cet4',
      short: 'CET-4',
      name: '四级',
      mockMins: 125,
      listenMins: 25,
      writingRange: [120, 180],
      audioDir: '../03_听力音频MP3/',
      listenSections: [
        { k: 'Section A', label: 'Section A 短篇新闻 (1-7)' },
        { k: 'Section B', label: 'Section B 长对话 (8-15)' },
        { k: 'Section C', label: 'Section C 听力篇章 (16-25)' }
      ]
    },
    cet6: {
      code: 'cet6',
      short: 'CET-6',
      name: '六级',
      mockMins: 130,
      listenMins: 30,
      writingRange: [150, 200],
      audioDir: '../03_六级听力音频MP3/',
      listenSections: [
        { k: 'Section A', label: 'Section A 长对话 (1-8)' },
        { k: 'Section B', label: 'Section B 听力篇章 (9-15)' },
        { k: 'Section C', label: 'Section C 讲座/讲话 (16-25)' }
      ]
    }
  };

  const today = () => new Date().toISOString().slice(0, 10);

  const defaults = () => ({
    theme: 'paper',
    dailyGoal: 30,
    examDate: '2026-12-12',
    targetScore: 550,
    aiConfig: { endpoint: '', apiKey: '', model: '' },
    fontSize: 15.5,
    lastWrongReviewDate: '',
    lastVocabReviewDate: '',
    activity: {},
    qStats: {},      // { 'pid_no': { part, subType, okCount, errCount, lastCorrect } }
    wrongBook: {},   // { 'pid_no': { pid, label, no, part, subType, stem, userAns, answer, interval, ease, due } }
    vocab: [],       // [{ word, mean, freq, source, interval, ease, due, time }]
    mockHistory: [], // [{ pid, label, score710, objOk, date }]
    drafts: {},
    selfScores: {},
    blitzBest: { sniperCombo: 0, posCombo: 0, trapCombo: 0 }
  });

  function loadCet4() {
    const KEY = KEYS.cet4;
    try {
      let raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!raw) {
        const v2 = JSON.parse(localStorage.getItem('nexus_cet4_state_v2') || 'null');
        const v1 = JSON.parse(localStorage.getItem('cet4_wrong_book_v1') || 'null');
        if (v2) {
          raw = v2;
        } else if (v1) {
          raw = { wrongBook: v1 };
        }
        if (raw) {
          localStorage.setItem(KEY, JSON.stringify(Object.assign(defaults(), raw)));
        }
      }
      const base = defaults();
      const merged = Object.assign(base, raw || {});
      // A profile can have drafts or vocabulary before its first graded answer.
      // The launcher recovery file seeds a new profile; it must not replace one.
      if (!raw && (location.hostname === '127.0.0.1' || location.hostname === 'localhost')) {
        try {
          const xhr = new XMLHttpRequest();
          xhr.open('GET', './recovered_progress.json', false);
          xhr.send(null);
          if (xhr.status === 200 && xhr.responseText) {
            const rec = JSON.parse(xhr.responseText);
            Object.assign(merged, rec);
            localStorage.setItem(KEY, JSON.stringify(merged));
          }
        } catch {}
      }
      merged.aiConfig = Object.assign({ endpoint: '', apiKey: '', model: '' }, (merged && merged.aiConfig) || {});
      merged.blitzBest = Object.assign({ sniperCombo: 0, posCombo: 0, trapCombo: 0 }, (merged && merged.blitzBest) || {});
      return merged;
    } catch { return defaults(); }
  }

  function loadCet6(seedShared) {
    const KEY = KEYS.cet6;
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || 'null');
      const base = defaults();
      if (!raw && seedShared) {
        base.theme = seedShared.theme || base.theme;
        base.fontSize = seedShared.fontSize || base.fontSize;
        base.aiConfig = Object.assign({ endpoint: '', apiKey: '', model: '' }, seedShared.aiConfig || {});
      }
      const merged = Object.assign(base, raw || {});
      merged.aiConfig = Object.assign({ endpoint: '', apiKey: '', model: '' }, (merged && merged.aiConfig) || {});
      merged.blitzBest = Object.assign({ sniperCombo: 0, posCombo: 0, trapCombo: 0 }, (merged && merged.blitzBest) || {});
      return merged;
    } catch { return defaults(); }
  }

  let activeMode = localStorage.getItem(MODE_KEY) === 'cet6' ? 'cet6' : 'cet4';
  const states = {
    cet4: loadCet4(),
    cet6: null
  };
  states.cet6 = loadCet6(states.cet4);
  let data = states[activeMode];

  function sharedFields(st) {
    return {
      theme: st.theme ?? defaults().theme,
      fontSize: st.fontSize ?? defaults().fontSize,
      aiConfig: Object.assign({ endpoint: '', apiKey: '', model: '' }, st.aiConfig || {})
    };
  }

  // A tab's snapshot is only used to detect its own preference edits.
  // Never use the cached inactive mode to persist another tab's study state.
  let sharedSnapshot = sharedFields(data);
  function readStoredMode(mode) {
    const text = localStorage.getItem(KEYS[mode]);
    if (text === null) return null;
    const stored = JSON.parse(text);
    if (!stored || typeof stored !== 'object' || Array.isArray(stored)) {
      throw new Error('本地学习记录格式异常');
    }
    return stored;
  }

  function otherMode() {
    return activeMode === 'cet4' ? 'cet6' : 'cet4';
  }

  function freshShared() {
    return sharedFields(readStoredMode(activeMode) || readStoredMode(otherMode()) || sharedSnapshot);
  }

  function changedShared(explicit) {
    const latest = freshShared();
    const local = sharedFields(data);
    let edited = false;
    for (const key of ['theme', 'fontSize']) {
      if (explicit.includes(key) || local[key] !== sharedSnapshot[key]) {
        latest[key] = local[key];
        edited = true;
      }
    }
    if (explicit.includes('aiConfig')) {
      latest.aiConfig = local.aiConfig;
      edited = true;
    } else {
      // E.g. editing a model name in an older tab must not revive an API key
      // that was already cleared elsewhere.
      for (const key of new Set([...Object.keys(sharedSnapshot.aiConfig), ...Object.keys(local.aiConfig)])) {
        if (explicit.includes('aiConfig.' + key) || local.aiConfig[key] !== sharedSnapshot.aiConfig[key]) {
          if (Object.prototype.hasOwnProperty.call(local.aiConfig, key)) latest.aiConfig[key] = local.aiConfig[key];
          else delete latest.aiConfig[key];
          edited = true;
        }
      }
    }
    return { latest, edited };
  }

  function getMode() { return activeMode; }
  function getModeConfig(m) { return MODE_CONFIGS[m || activeMode] || MODE_CONFIGS.cet4; }

  function setMode(m) {
    const next = m === 'cet6' ? 'cet6' : 'cet4';
    if (next !== activeMode) {
      const prefs = freshShared();
      const stored = readStoredMode(next);
      const target = Object.assign(defaults(), stored || {});
      target.blitzBest = Object.assign(defaults().blitzBest, target.blitzBest || {});
      Object.assign(target, prefs);
      // A switch must reload the target user's most recent stored progress.
      // If the profile already has the current preferences, it needs no write.
      if (!stored || JSON.stringify(sharedFields(stored)) !== JSON.stringify(prefs)) {
        const withPrefs = Object.assign({}, stored || target, prefs);
        localStorage.setItem(KEYS[next], JSON.stringify(withPrefs));
      }
      localStorage.setItem(MODE_KEY, next);
      activeMode = next;
      states[next] = target;
      data = target;
      sharedSnapshot = sharedFields(data);
    }
    refreshSidebar();
    return activeMode;
  }

  function getBank() {
    const raw = activeMode === 'cet6' ? (window.CET6_STUDY_BANK || []) : (window.CET4_STUDY_BANK || []);
    return raw.slice().reverse();
  }
  function getParaphrases() {
    return activeMode === 'cet6' ? (window.CET6_PARAPHRASES || []) : (window.CET4_PARAPHRASES || []);
  }
  function getTopVocab() {
    return activeMode === 'cet6' ? (window.CET6_TOP_VOCAB || []) : (window.CET4_TOP_VOCAB || []);
  }
  function getTraps() {
    return activeMode === 'cet6' ? (window.CET6_TRAPS || []) : (window.CET4_TRAPS || []);
  }

  function save(explicitShared = []) {
    const other = otherMode();
    const { latest, edited } = changedShared(explicitShared);
    // Only deliberate shared-preference edits need an inactive-mode write;
    // use the current persisted record, not its hours-old in-memory snapshot.
    // This does not make simultaneous same-mode writes transactional.
    const inactive = edited ? readStoredMode(other) : null;
    localStorage.setItem(KEYS[activeMode], JSON.stringify(Object.assign({}, data, latest)));
    if (inactive && JSON.stringify(sharedFields(inactive)) !== JSON.stringify(latest)) {
      localStorage.setItem(KEYS[other], JSON.stringify(Object.assign({}, inactive, latest)));
    }
    Object.assign(data, latest);
    sharedSnapshot = sharedFields(data);
    refreshSidebar();
  }

  function calc710() {
    const parts = { listening: [0,0], cloze: [0,0], matching: [0,0], reading: [0,0] };
    Object.values(data.qStats).forEach(st => {
      if (parts[st.part]) {
        parts[st.part][0] += st.okCount;
        parts[st.part][1] += st.okCount + st.errCount;
      }
    });
    const totalAnswered = Object.values(parts).reduce((s, x) => s + x[1], 0);
    if (!totalAnswered) return null;
    const rate = (p) => parts[p][1] ? parts[p][0] / parts[p][1] : 0.6;
    const obj = rate('listening') * 248.5 + rate('cloze') * 35.5 + rate('matching') * 71 + rate('reading') * 142;
    const wArr = Object.entries(data.selfScores).filter(([k]) => k.startsWith('w_')).map(([,v]) => v);
    const tArr = Object.entries(data.selfScores).filter(([k]) => k.startsWith('t_')).map(([,v]) => v);
    const w = wArr.length ? (wArr.reduce((a,b)=>a+b,0)/wArr.length/15)*106.5 : 68;
    const t = tArr.length ? (tArr.reduce((a,b)=>a+b,0)/tArr.length/15)*106.5 : 68;
    return Math.round(obj + w + t);
  }

  function calcStreak() {
    let s = 0;
    const d = new Date();
    for (let i = 0; i < 90; i++) {
      const k = d.toISOString().slice(0, 10);
      if ((data.activity[k] || 0) > 0) s++;
      else if (i > 0) break;
      d.setDate(d.getDate() - 1);
    }
    return s;
  }

  function refreshSidebar() {
    // Preferences may have been updated by another tab before a save or switch.
    document.documentElement?.setAttribute('data-theme', data.theme || 'paper');
    document.documentElement?.style?.setProperty('--reading-font', `${data.fontSize || 15.5}px`);
    const cfg = getModeConfig();
    const btn4 = document.getElementById('mode-btn-cet4');
    const btn6 = document.getElementById('mode-btn-cet6');
    if (btn4) btn4.classList.toggle('active', activeMode === 'cet4');
    if (btn6) btn6.classList.toggle('active', activeMode === 'cet6');

    const logo = document.getElementById('brand-logo');
    if (logo) logo.textContent = activeMode === 'cet6' ? 'N6' : 'N4';

    const sc = calc710();
    const elScore = document.getElementById('sb-score');
    if (elScore) elScore.textContent = sc === null ? '待测' : sc;
    const elStreak = document.getElementById('sb-streak');
    if (elStreak) elStreak.textContent = calcStreak();
    const elToday = document.getElementById('sb-today');
    if (elToday) elToday.textContent = data.activity[today()] || 0;
    const elWrong = document.getElementById('sb-wrong');
    if (elWrong) elWrong.textContent = Object.keys(data.wrongBook).length;
    const elVocab = document.getElementById('sb-vocab');
    if (elVocab) elVocab.textContent = data.vocab.length;
    const elCd = document.getElementById('sb-countdown');
    if (elCd) {
      const targetDate = new Date((data.examDate || '2026-12-12') + 'T00:00:00');
      const nowDate = new Date(today() + 'T00:00:00');
      const days = Math.ceil((targetDate - nowDate) / 86400000);
      const tgt = data.targetScore || 550;
      elCd.innerHTML = days > 0
        ? `距${cfg.name}开考 <b>${days}</b> 天 · 目标 <b>${tgt}</b>`
        : days === 0
          ? `🔥 今日${cfg.name}开考 · 目标 <b>${tgt}</b>`
          : `已过考期 ${Math.abs(days)} 天 · 目标 <b>${tgt}</b>`;
    }

    const bank = getBank();
    const setBadge = (id, val) => {
      const el = document.getElementById(id);
      if (el) el.textContent = val;
    };
    if (bank.length) {
      const readingCnt = bank.reduce((s, p) => s + (p.readingPassages ? p.readingPassages.length : 0), 0);
      const matchingCnt = bank.filter(p => p.matching).length;
      const clozeCnt = bank.filter(p => p.cloze).length;
      const listenSetCnt = new Set(bank.map(p => p.audio && p.audio.mp3File).filter(Boolean)).size;
      const writingCnt = bank.filter(p => p.writing).length;
      const transPaperCnt = bank.filter(p => p.translation).length;
      const posCnt = bank.reduce((s, p) => s + (p.questions ? p.questions.filter(q => q.part === 'cloze').length : 0), 0);
      const transSentCnt = bank.reduce((s, p) => s + (p.translation && p.translation.sentences ? p.translation.sentences.length : 0), 0);

      setBadge('sb-cnt-mock', bank.length);
      setBadge('sb-cnt-pos', posCnt);
      setBadge('sb-cnt-trans', transSentCnt);
      setBadge('sb-cnt-reading', `${readingCnt}篇`);
      setBadge('sb-cnt-matching', `${matchingCnt}篇`);
      setBadge('sb-cnt-cloze', `${clozeCnt}篇`);
      setBadge('sb-cnt-listening', `${listenSetCnt || 12}套`);
      setBadge('sb-cnt-writing', `${writingCnt}篇`);
      setBadge('sb-cnt-translation', `${transPaperCnt}篇`);
    }
    const topVocab = getTopVocab();
    if (topVocab.length) setBadge('sb-cnt-vocabcamp', topVocab.length);
  }

  function recordAnswer(paper, q, chosen) {
    const key = `${paper.id}_${q.no}`;
    const ok = chosen === q.answer;
    const subType = q.type || q.pos || q.section || q.part;
    const prev = data.qStats[key] || { part: q.part, subType, okCount: 0, errCount: 0, lastCorrect: false };
    if (ok) prev.okCount++; else prev.errCount++;
    prev.lastCorrect = ok;
    data.qStats[key] = prev;

    const td = today();
    data.activity[td] = (data.activity[td] || 0) + 1;

    if (!ok) {
      data.wrongBook[key] = {
        pid: paper.id, label: `${paper.label} ${paper.setLabel}`, no: q.no, part: q.part,
        subType, stem: q.stem || q.answerText || '', userAns: chosen, answer: q.answer,
        interval: 0, ease: 2.5, due: td
      };
    }
  }

  function sm2Review(item, grade) {
    // grade: 0=重来, 1=困难, 2=良好, 3=简单
    let ease = item.ease || 2.5;
    let interval = item.interval || 0;
    if (grade === 0) {
      interval = 1;
    } else if (grade === 1) {
      interval = Math.max(1, Math.round(interval * 1.2 || 1));
      ease = Math.max(1.3, ease - 0.15);
    } else if (grade === 2) {
      interval = interval === 0 ? 1 : interval === 1 ? 3 : Math.round(interval * ease);
    } else {
      interval = interval === 0 ? 3 : Math.round(interval * ease * 1.3);
      ease += 0.1;
    }
    const d = new Date();
    d.setDate(d.getDate() + interval);
    item.interval = interval;
    item.ease = Number(ease.toFixed(2));
    item.due = d.toISOString().slice(0, 10);
    if (item.word !== undefined) data.lastVocabReviewDate = today();
    else if (item.pid !== undefined || item.no !== undefined) data.lastWrongReviewDate = today();
  }

  function getWeakTop3() {
    const map = {};
    Object.values(data.qStats).forEach(st => {
      const k = `${st.part}::${st.subType}`;
      if (!map[k]) map[k] = { part: st.part, sub: st.subType, ok: 0, tot: 0 };
      map[k].ok += st.okCount;
      map[k].tot += st.okCount + st.errCount;
    });
    return Object.values(map).filter(x => x.tot >= 2).sort((a,b) => (a.ok/a.tot) - (b.ok/b.tot)).slice(0, 3);
  }

  function getPartRates() {
    const parts = { listening:[0,0], cloze:[0,0], matching:[0,0], reading:[0,0] };
    Object.values(data.qStats).forEach(st => {
      if (parts[st.part]) { parts[st.part][0]+=st.okCount; parts[st.part][1]+=st.okCount+st.errCount; }
    });
    const out = {};
    Object.keys(parts).forEach(k => {
      out[k] = parts[k][1] ? { rate: parts[k][0]/parts[k][1], answered: parts[k][1] } : { rate: null, answered: 0 };
    });
    const wArr = Object.entries(data.selfScores).filter(([k])=>k.startsWith('w_')).map(([,v])=>v);
    const tArr = Object.entries(data.selfScores).filter(([k])=>k.startsWith('t_')).map(([,v])=>v);
    out.writing = wArr.length ? { rate: wArr.reduce((a,b)=>a+b,0)/wArr.length/15, answered: wArr.length } : { rate: null, answered: 0 };
    out.translation = tArr.length ? { rate: tArr.reduce((a,b)=>a+b,0)/tArr.length/15, answered: tArr.length } : { rate: null, answered: 0 };
    return out;
  }

  function recordMock(entry) {
    const td = today();
    data.mockHistory = data.mockHistory || [];
    data.mockHistory.unshift({ ...entry, date: entry.date || td });
    if (data.mockHistory.length > 50) data.mockHistory.length = 50;
    data.activity[td] = (data.activity[td] || 0) + (entry.answered || 1);
    save();
  }

  function getDueCounts() {
    const td = today();
    const wrong = Object.values(data.wrongBook || {}).filter(x => !x.due || x.due <= td).length;
    const vocab = (data.vocab || []).filter(x => !x.due || x.due <= td).length;
    return { wrong, vocab };
  }

  function getDailyMissions() {
    const td = today();
    const todayCount = data.activity[td] || 0;
    const goal = data.dailyGoal || 30;
    const due = getDueCounts();
    const hasMockToday = (data.mockHistory || []).some(m => m.date === td);
    const wrongReviewedToday = data.lastWrongReviewDate === td;
    const vocabReviewedToday = data.lastVocabReviewDate === td;
    return [
      { id: 'daily_q', title: '今日刷题目标', done: Math.min(todayCount, goal), target: goal, unit: '题', view: 'reading' },
      { id: 'due_wrong', title: '待复习错题', done: (wrongReviewedToday && due.wrong === 0) ? 1 : 0, target: 1, label: due.wrong ? `剩 ${due.wrong} 题` : (wrongReviewedToday ? '今日已清空' : '待复习'), view: 'wrongbook' },
      { id: 'due_vocab', title: '待复习生词', done: (vocabReviewedToday && due.vocab === 0) ? 1 : 0, target: 1, label: due.vocab ? `剩 ${due.vocab} 词` : (vocabReviewedToday ? '今日已清空' : '待复习'), view: 'vocab' },
      { id: 'mock_run', title: '全真模考 / 特训', done: hasMockToday ? 1 : 0, target: 1, label: hasMockToday ? '已完成' : '待完成', view: 'mock' }
    ];
  }

  function getPaperMasteryMatrix() {
    const bank = getBank();
    const objParts = ['listening', 'cloze', 'matching', 'reading'];
    return bank.map(p => {
      const sections = {};
      const wScore = data.selfScores && data.selfScores['w_' + p.id];
      const wDraft = data.drafts && data.drafts['w_' + p.id];
      sections.writing = wScore !== undefined
        ? { status: wScore >= 10 ? 'ok' : 'warn', label: `${wScore}/15`, score: wScore }
        : wDraft
          ? { status: 'partial', label: '草稿' }
          : { status: 'none', label: '未练' };

      const tScore = data.selfScores && data.selfScores['t_' + p.id];
      const tDraft = data.drafts && data.drafts['t_' + p.id];
      sections.translation = tScore !== undefined
        ? { status: tScore >= 10 ? 'ok' : 'warn', label: `${tScore}/15`, score: tScore }
        : tDraft
          ? { status: 'partial', label: '草稿' }
          : { status: 'none', label: '未练' };

      objParts.forEach(part => {
        const qs = (p.questions || []).filter(q => q.part === part);
        const total = qs.length;
        if (!total) {
          sections[part] = { status: 'none', label: '—', done: 0, total: 0 };
          return;
        }
        let done = 0;
        let ok = 0;
        qs.forEach(q => {
          const st = data.qStats && data.qStats[`${p.id}_${q.no}`];
          if (st && (st.okCount + st.errCount) > 0) {
            done++;
            if (st.lastCorrect) ok++;
          }
        });
        if (done === 0) {
          sections[part] = { status: 'none', label: `0/${total}`, done: 0, total };
        } else if (done < total) {
          sections[part] = { status: 'partial', label: `${done}/${total}`, done, total };
        } else {
          const rate = ok / total;
          sections[part] = {
            status: rate >= 0.7 ? 'ok' : rate >= 0.5 ? 'warn' : 'err',
            label: `${Math.round(rate * 100)}%`,
            done,
            total,
            rate
          };
        }
      });

      return {
        id: p.id,
        label: p.label,
        setLabel: p.setLabel,
        fullLabel: `${p.label || ''} ${p.setLabel || ''}`.trim(),
        sections
      };
    });
  }

  const backupFields = {
    dailyGoal: 'number', examDate: 'date', targetScore: 'number',
    lastWrongReviewDate: 'date', lastVocabReviewDate: 'date',
    activity: { map: 'number', key: 'date' },
    qStats: { map: { fields: { part: 'part', subType: 'text', okCount: 'number', errCount: 'number', lastCorrect: 'boolean' }, required: ['part', 'okCount', 'errCount'] } },
    wrongBook: { map: { fields: { pid: 'text', label: 'text', no: 'question', part: 'part', subType: 'text', stem: 'text', userAns: 'text', answer: 'text', interval: 'number', ease: 'number', due: 'date' } } },
    vocab: { list: { fields: { word: 'text', mean: 'text', freq: 'frequency', source: 'text', interval: 'number', ease: 'number', due: 'date', time: 'text' }, required: ['word'] } },
    mockHistory: { list: { fields: { pid: 'text', label: 'text', score710: 'number', objOk: 'number', answered: 'number', listening: 'number', reading: 'number', wt: 'number', date: 'date' } } },
    drafts: { map: 'text' },
    selfScores: { map: 'number' },
    blitzBest: { fields: { sniperCombo: 'number', posCombo: 'number', trapCombo: 'number' } }
  };

  const BACKUP_FORMAT = 'nexus-cet-study-backup';
  const BACKUP_VERSION = 1;
  const owns = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const dateValue = value => typeof value === 'string' && (value === '' || /^\d{4}-\d{2}-\d{2}$/.test(value));
  const questionValue = value => (typeof value === 'number' && Number.isSafeInteger(value)) ||
    (typeof value === 'string' && /^\d+$/.test(value));
  const parts = ['listening', 'cloze', 'matching', 'reading', 'writing', 'translation'];

  // Project recursively rather than copying unknown settings or arbitrary objects.
  function studyValue(value, rule) {
    if (typeof rule === 'string') {
      const valid = rule === 'number' ? typeof value === 'number' && Number.isFinite(value) :
        rule === 'frequency' ? (typeof value === 'number' && Number.isFinite(value)) ||
          (typeof value === 'string' && /^(?:\d+(?:\.\d+)?)?$/.test(value)) :
        rule === 'date' ? dateValue(value) : rule === 'question' ? questionValue(value) :
        rule === 'part' ? parts.includes(value) :
        typeof value === (rule === 'text' ? 'string' : rule);
      if (!valid) throw new Error('备份的学习数据格式不正确');
      return value;
    }
    if (rule.list) {
      if (!Array.isArray(value)) throw new Error('备份的学习数据格式不正确');
      return value.map(item => studyValue(item, rule.list));
    }
    if (!isRecord(value)) throw new Error('备份的学习数据格式不正确');
    const clean = Object.create(null);
    if (rule.map) {
      for (const [key, item] of Object.entries(value)) {
        if (['__proto__', 'constructor', 'prototype'].includes(key) ||
            (rule.key === 'date' && (!key || !dateValue(key)))) {
          throw new Error('备份包含无效的学习记录编号');
        }
        clean[key] = studyValue(item, rule.map);
      }
    } else {
      for (const key of rule.required || []) {
        if (!owns(value, key)) throw new Error('备份缺少必要的学习数据');
      }
      for (const [key, type] of Object.entries(rule.fields)) {
        if (owns(value, key)) clean[key] = studyValue(value[key], type);
      }
    }
    return clean;
  }

  function createStudyBackup() {
    return {
      format: BACKUP_FORMAT, version: BACKUP_VERSION, mode: activeMode,
      study: studyValue(data, { fields: backupFields })
    };
  }

  function inspectStudyBackup(raw, targetMode) {
    if (targetMode !== activeMode) throw new Error('当前模式已切换，请重新选择备份');
    if (!isRecord(raw)) throw new Error('这不是有效的学习备份');
    const legacy = !['format', 'version', 'mode', 'study'].some(key => owns(raw, key));
    if (!legacy) {
      if (raw.format !== BACKUP_FORMAT || raw.version !== BACKUP_VERSION ||
          typeof raw.mode !== 'string' || !owns(KEYS, raw.mode) || !isRecord(raw.study)) {
        throw new Error('不支持的学习备份格式或版本');
      }
      if (raw.mode !== targetMode) {
        throw new Error('这是' + MODE_CONFIGS[raw.mode].name + '备份，请切换到对应模式再导入');
      }
    }
    const study = studyValue(legacy ? raw : raw.study, { fields: backupFields });
    if (!Object.keys(study).length) throw new Error('备份里没有可恢复的学习数据');
    return { legacy, study };
  }

  function restoreStudyBackup(raw, targetMode) {
    const { study } = inspectStudyBackup(raw, targetMode);
    const next = { ...data, ...study, ...freshShared() };
    if (owns(study, 'blitzBest')) next.blitzBest = { ...defaults().blitzBest, ...study.blitzBest };
    // Persist first; a storage failure must not change the in-memory progress.
    localStorage.setItem(KEYS[activeMode], JSON.stringify(next));
    states[activeMode] = next;
    data = next;
    sharedSnapshot = sharedFields(data);
  }

  return {
    get: () => data,
    getLatestShared: freshShared,
    createStudyBackup,
    inspectStudyBackup,
    restoreStudyBackup,
    setAll: (obj) => {
      const base = defaults();
      const merged = Object.assign(base, obj || {});
      merged.aiConfig = Object.assign({ endpoint: '', apiKey: '', model: '' }, (obj && obj.aiConfig) || {});
      merged.blitzBest = Object.assign({ sniperCombo: 0, posCombo: 0, trapCombo: 0 }, (obj && obj.blitzBest) || {});
      states[activeMode] = merged;
      data = merged;
      save(['theme', 'fontSize', 'aiConfig']);
    },
    getMode,
    setMode,
    getModeConfig,
    getBank,
    getParaphrases,
    getTopVocab,
    getTraps,
    save,
    today,
    calc710,
    calcStreak,
    refreshSidebar,
    recordAnswer,
    sm2Review,
    getWeakTop3,
    getPartRates,
    recordMock,
    getDailyMissions,
    getDueCounts,
    getPaperMasteryMatrix
  };
})();
