window.Nexus = window.Nexus || {};
Nexus.Views = Nexus.Views || {};

Nexus.Views.Blitz = (function () {
  const TRAP_TYPES = ['原词陷阱', '无中生有', '偷换概念', '张冠李戴', '以偏概全', '过度推断'];
  const TRAP_HINTS = {
    '原词陷阱': '拼凑原文原词但篡改逻辑或语义关系',
    '无中生有': '原文未提及该事实、因果或比较关系',
    '偷换概念': '悄悄替换主语、宾语、范围或核心概念',
    '张冠李戴': '把甲的观点/行为/属性安到乙头上',
    '以偏概全': '将局部、少数或条件性结论夸大为全部/绝对',
    '过度推断': '脱离原文证据进行主观臆测或过度外推'
  };

  let activeMode = 'sniper';

  // ---- 1. Sniper (Paraphrase Blitz + 5x5 Match-Pairs) ----
  let sniperMode = 'choice'; // 'choice' | 'match'
  let sniperPairs = null;
  let sniperIdx = 0;
  let sniperCombo = 0;
  let sniperDone = false;
  let sniperPicked = -1;
  let sniperOpts = [];

  // 5x5 Match state
  let matchRound = [];
  let matchRight = [];
  let matchSelLeft = null;
  let matchMatched = new Set();

  // ---- 2. POS Blitz ----
  let posItems = null;
  let posFilter = '全部';
  let posIdx = 0;
  let posCombo = 0;
  let posDone = false;
  let posTimer = null;
  let posSec = 5;

  // ---- 3. TransForge ----
  let forgeItems = null;
  let forgeIdx = 0;
  let forgeStep = 0;
  let forgeDrafts = {};
  let forgeDiffHtml = '';

  // ---- 4. VocabCamp ----
  let vocabQuery = '';
  let vocabFilter = 'all'; // 'all' | 'cloze' | 'academic'
  let vocabPage = 0;
  let vocabSlice = [];
  const VOCAB_PAGE_SIZE = 30;

  // ---- 5. Traps Lab ----
  let trapFilter = '全部';
  let trapIdx = 0;
  let trapCombo = 0;
  let trapDone = false;
  let trapPicked = '';

  function playHitFeedback(comboCount) {
    if (!Nexus.Sound) return;
    if (comboCount >= 3 && comboCount % 3 === 0) Nexus.Sound.combo();
    else Nexus.Sound.hit();
  }

  function playMissFeedback() {
    if (Nexus.Sound) Nexus.Sound.miss();
  }

  function buildSniperPairs() {
    if (sniperPairs) return sniperPairs;
    const rawList = Nexus.State.getParaphrases() || [];
    if (rawList.length) {
      sniperPairs = rawList.map((item, i) => ({
        label: item.source || item.label || `真题同义替换 #${i + 1}`,
        orig: String(item.orig || item.a || '').trim(),
        para: String(item.para || item.b || '').trim(),
        method: String(item.method || item.tip || item.explain || '同义词/句式转换').trim()
      })).filter(x => x.orig && x.para);
      if (sniperPairs.length) return sniperPairs;
    }
    const out = [];
    (Nexus.State.getBank() || []).forEach(p => {
      p.questions.forEach(q => {
        const exp = q.explain;
        if (!exp || typeof exp !== 'object') return;
        const raw = exp['替换'] || exp['改写'] || '';
        const m = raw.match(/([^↔\n]{8,140})\s*↔\s*([^\n。；]{6,120})/);
        if (m) {
          out.push({
            label: `${p.label} ${p.setLabel} Q${q.no}`,
            orig: m[1].trim(),
            para: m[2].trim(),
            method: '真题原句同义替换'
          });
        }
      });
    });
    sniperPairs = out;
    return out;
  }

  function prepSniperQ() {
    const pairs = buildSniperPairs();
    if (!pairs.length) return;
    sniperDone = false;
    sniperPicked = -1;
    const cur = pairs[sniperIdx % pairs.length];
    const distractors = [];
    let guard = 0;
    while (distractors.length < 3 && guard < 60) {
      guard++;
      const cand = pairs[(sniperIdx + guard * 7) % pairs.length];
      if (cand.para !== cur.para && !distractors.includes(cand.para)) distractors.push(cand.para);
    }
    sniperOpts = [cur.para, ...distractors].sort(() => Math.random() - 0.5);
  }

  function prepMatchRound() {
    const pairs = buildSniperPairs();
    matchRound = [];
    for (let i = 0; i < Math.min(5, pairs.length); i++) {
      matchRound.push(pairs[(sniperIdx + i) % pairs.length]);
    }
    matchRight = matchRound.map((x, idx) => ({ idx, text: x.para })).sort(() => Math.random() - 0.5);
    matchSelLeft = null;
    matchMatched = new Set();
  }

  function renderSniper() {
    activeMode = 'sniper';
    clearInterval(posTimer);
    const pairs = buildSniperPairs();
    document.getElementById('audio-dock').innerHTML = '';
    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group">
        <b>🎯 同义替换狙击场</b>
        <span class="tag">${pairs.length} 组纯英文语料</span>
      </div>
      <div class="topbar-group">
        <button class="btn sm ${sniperMode === 'choice' ? 'pri' : ''}" onclick="Nexus.Views.Blitz.setSniperMode('choice')">4选1闪电</button>
        <button class="btn sm ${sniperMode === 'match' ? 'pri' : ''}" onclick="Nexus.Views.Blitz.setSniperMode('match')">5×5 连连看</button>
        <span class="combo-pill">Combo ×${sniperCombo}</span>
      </div>`;

    if (!pairs.length) {
      document.getElementById('content').innerHTML = '<div class="card">暂无同义替换语料。</div>';
      return;
    }

    if (sniperMode === 'match') {
      if (!matchRound.length) prepMatchRound();
      const allDone = matchMatched.size === matchRound.length;
      document.getElementById('content').innerHTML = `
        <div class="card" style="max-width:920px;margin:0 auto;">
          <div class="card-title"><span>5×5 纯英文同义替换连连看（先点左侧原文，再点右侧改写）</span><span>已配对 ${matchMatched.size} / ${matchRound.length}</span></div>
          <div class="grid-2" style="gap:14px;">
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${matchRound.map((item, i) => {
                const matched = matchMatched.has(i);
                const sel = matchSelLeft === i;
                return `<div class="opt-row ${matched ? 'correct' : ''}" style="${sel ? 'border-color:var(--pri);background:var(--pri-soft);' : ''}${matched ? 'opacity:0.65;pointer-events:none;' : ''}" onclick="Nexus.Views.Blitz.pickMatchLeft(${i})"><b>${i + 1}.</b><span class="passage-text">${App.esc(item.orig)}</span></div>`;
              }).join('')}
            </div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${matchRight.map(r => {
                const matched = matchMatched.has(r.idx);
                return `<div class="opt-row ${matched ? 'correct' : ''}" style="${matched ? 'opacity:0.65;pointer-events:none;' : ''}" onclick="Nexus.Views.Blitz.pickMatchRight(${r.idx})"><span class="passage-text">${App.esc(r.text)}</span></div>`;
              }).join('')}
            </div>
          </div>
          ${allDone ? `<div style="margin-top:14px;text-align:right;"><button class="btn pri" onclick="Nexus.Views.Blitz.nextMatchRound()">下一组 5×5 →</button></div>` : ''}
        </div>`;
      return;
    }

    if (!sniperOpts.length) prepSniperQ();
    const cur = pairs[sniperIdx % pairs.length];
    document.getElementById('content').innerHTML = `
      <div class="card" id="sniper-arena" style="max-width:780px;margin:0 auto;">
        <div class="card-title"><span>Paraphrase Challenge #${(sniperIdx % pairs.length) + 1}</span><span>${(sniperIdx % pairs.length) + 1} / ${pairs.length}（键盘 1-4/A-D）</span></div>
        <div class="passage-text" style="background:var(--bg-soft);padding:14px;border-radius:10px;margin-bottom:14px;font-size:15px;">
          <b>${App.esc(cur.orig)}</b>
        </div>
        <div style="font-weight:600;margin-bottom:8px;">Select the closest English paraphrase:</div>
        ${sniperOpts.map((o, i) => {
          let cls = 'opt-row';
          if (sniperDone) {
            if (o === cur.para) cls += ' correct';
            else if (i === sniperPicked) cls += ' wrong';
          }
          return `<div class="${cls}" onclick="Nexus.Views.Blitz.pickSniper(${i})"><b>${['A', 'B', 'C', 'D'][i]})</b><span class="passage-text">${App.esc(o)}</span></div>`;
        }).join('')}
        ${sniperDone ? `
          <div class="exp-card" style="margin-top:12px;">
            <div><b>替换手法：</b>${App.esc(cur.method)}</div>
            <div style="font-size:12px;color:var(--txt-muted);margin-top:4px;">来源：${App.esc(cur.label)}</div>
            <div style="margin-top:8px;text-align:right;"><button class="btn pri" onclick="Nexus.Views.Blitz.nextSniper()">下一组 (→) →</button></div>
          </div>` : ''}
      </div>`;
  }

  function buildPosItems() {
    if (posItems) return posItems;
    const out = [];
    (Nexus.State.getBank() || []).forEach(p => {
      p.questions.filter(q => q.part === 'cloze' && q.stem && q.pos).forEach(q => {
        out.push({ p, q });
      });
    });
    posItems = out;
    return out;
  }

  function getFilteredPosItems() {
    const all = buildPosItems();
    if (posFilter === '全部') return all;
    return all.filter(x => x.q.pos === posFilter);
  }

  function renderPosBlitz() {
    activeMode = 'pos';
    const items = getFilteredPosItems();
    clearInterval(posTimer);
    document.getElementById('audio-dock').innerHTML = '';

    if (!items.length) {
      document.getElementById('topbar').innerHTML = `<div class="topbar-group"><b>⚡ 3秒词性槽闪电战</b></div>`;
      document.getElementById('content').innerHTML = '<div class="card">当前筛选下暂无题目。</div>';
      return;
    }

    const cur = items[posIdx % items.length];
    if (!posDone) {
      posSec = 5;
      posTimer = setInterval(() => {
        posSec--;
        const el = document.getElementById('pos-timer');
        if (el) el.textContent = `${posSec}s`;
        if (posSec <= 0) clearInterval(posTimer);
      }, 1000);
    }

    const filters = ['全部', '动词', '形容词', '名词', '副词'];
    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group">
        <b>⚡ 3秒词性槽闪电战</b>
        <span class="tag">${items.length} 题</span>
        ${filters.map(f => `<button class="btn sm ${posFilter === f ? 'pri' : ''}" onclick="Nexus.Views.Blitz.setPosFilter('${f}')">${f}</button>`).join('')}
      </div>
      <div class="topbar-group"><span class="timer-badge" id="pos-timer">${posSec}s</span><span class="combo-pill">Combo ×${posCombo}</span></div>`;

    const posChoices = ['动词', '形容词', '名词', '副词'];
    document.getElementById('content').innerHTML = `
      <div class="card" style="max-width:780px;margin:0 auto;">
        <div class="card-title"><span>${App.esc(cur.p.label)} ${App.esc(cur.p.setLabel)} · Q${cur.q.no}</span><span>${(posIdx % items.length) + 1} / ${items.length}（键盘 1/2/3/4 快选）</span></div>
        <div class="passage-text" style="background:var(--bg-soft);padding:14px;border-radius:10px;margin-bottom:14px;">${App.esc(cur.q.stem)}</div>
        <div style="font-weight:600;margin-bottom:10px;">该空最需要填入什么词性？</div>
        <div class="grid-2">
          ${posChoices.map((pc, i) => {
            let cls = 'btn';
            if (posDone && pc === cur.q.pos) cls = 'btn ok';
            return `<button class="${cls}" style="padding:12px;font-size:15px;" onclick="Nexus.Views.Blitz.pickPos('${pc}')">${i + 1}. ${pc}</button>`;
          }).join('')}
        </div>
        ${posDone ? `<div class="exp-card" style="margin-top:12px;"><b>词性：${App.esc(cur.q.pos)}</b> · 原词：<b>${App.esc(cur.q.answerText)}</b><div class="exp-kv">${App.esc((cur.q.explain && cur.q.explain['词性槽']) || '')}</div><div style="margin-top:8px;text-align:right;"><button class="btn pri" onclick="Nexus.Views.Blitz.nextPos()">下一题 (→) →</button></div></div>` : ''}
      </div>`;
  }

  function buildForgeItems() {
    if (forgeItems) return forgeItems;
    const out = [];
    (Nexus.State.getBank() || []).forEach(p => {
      const source = (p.translation && p.translation.source) || '';
      (p.translation.sentences || []).forEach((s, i) => {
        if (s && s.target && s.trunk) {
          out.push({ id: `${p.id}_${i}`, label: `${p.label} ${p.setLabel} · 第${i + 1}句`, s, source, sentIdx: i });
        }
      });
    });
    forgeItems = out;
    return out;
  }

  function getForgeZh(cur) {
    if (cur.s && cur.s.zh) return String(cur.s.zh).trim();
    const parts = String(cur.source || '').match(/[^。！？；]+[。！？；]?/g) || [];
    const fallback = parts[cur.sentIdx] ? parts[cur.sentIdx].trim() : '';
    return fallback || '请结合下方四阶提示独立翻译该句：';
  }

  function renderForgeContextHtml(source, activeZh) {
    if (!source) return '';
    if (activeZh && source.includes(activeZh)) {
      const idx = source.indexOf(activeZh);
      const before = source.slice(0, idx);
      const after = source.slice(idx + activeZh.length);
      return `${App.esc(before)}<mark class="kw-hit">${App.esc(activeZh)}</mark>${App.esc(after)}`;
    }
    return App.esc(source);
  }

  function tokenizeWords(text) {
    return String(text || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map(raw => ({ raw, norm: raw.toLowerCase().replace(/[^a-z0-9']/g, '') }))
      .filter(t => t.norm.length > 0);
  }

  function computeLcsDiffHtml(refText, userText) {
    const refTokens = tokenizeWords(refText);
    const userTokens = tokenizeWords(userText);
    if (!refTokens.length) return '<div class="diff-box"><span class="muted">暂无参考译文。</span></div>';
    const m = refTokens.length;
    const n = userTokens.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        if (refTokens[i - 1].norm === userTokens[j - 1].norm) dp[i][j] = dp[i - 1][j - 1] + 1;
        else dp[i][j] = dp[i - 1][j] >= dp[i][j - 1] ? dp[i - 1][j] : dp[i][j - 1];
      }
    }
    const ops = [];
    let i = m, j = n;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && refTokens[i - 1].norm === userTokens[j - 1].norm) {
        ops.push({ type: 'ok', text: refTokens[i - 1].raw });
        i--; j--;
      } else if (i > 0 && (j === 0 || dp[i - 1][j] >= dp[i][j - 1])) {
        ops.push({ type: 'miss', text: refTokens[i - 1].raw });
        i--;
      } else {
        ops.push({ type: 'extra', text: userTokens[j - 1].raw });
        j--;
      }
    }
    ops.reverse();
    const matched = dp[m][n];
    const acc = Math.round((matched / m) * 100);
    const tokensHtml = ops.map(op => {
      if (op.type === 'ok') return `<span class="diff-ok">${App.esc(op.text)}</span>`;
      if (op.type === 'miss') return `<span class="diff-miss">${App.esc(op.text)}</span>`;
      return `<span class="diff-extra">${App.esc(op.text)}</span>`;
    }).join(' ');
    return `
      <div class="diff-box">
        <div class="diff-stats">
          <span>⚡ 逐词校对参考译文 · 命中 <b>${matched}/${m}</b> 词 · 准确率 <b>${acc}%</b></span>
          <span><span class="diff-ok">命中</span> <span class="diff-miss">漏译</span> <span class="diff-extra">多余/替换</span></span>
        </div>
        <div>${tokensHtml}</div>
      </div>`;
  }

  function renderTransForge() {
    activeMode = 'forge';
    clearInterval(posTimer);
    const items = buildForgeItems();
    if (!items.length) {
      document.getElementById('topbar').innerHTML = `<div class="topbar-group"><b>🔨 翻译主干锻造台</b></div>`;
      document.getElementById('audio-dock').innerHTML = '';
      document.getElementById('content').innerHTML = '<div class="card">暂无翻译锻造语料。</div>';
      return;
    }
    const idx = forgeIdx % items.length;
    const cur = items[idx];
    const s = cur.s;
    const zhText = getForgeZh(cur);
    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group">
        <b>🔨 翻译主干锻造台</b>
        <span class="tag">${items.length} 句逐句精炼</span>
        <select onchange="Nexus.Views.Blitz.setForgeIdx(this.value)" style="max-width:240px;">
          ${items.map((it, i) => `<option value="${i}" ${i === idx ? 'selected' : ''}>${App.esc(it.label)}</option>`).join('')}
        </select>
      </div>
      <div class="topbar-group">
        <button class="btn sm" onclick="Nexus.Views.Blitz.stepForge(-1)">上一句 (←)</button>
        <span>${idx + 1} / ${items.length}</span>
        <button class="btn sm pri" onclick="Nexus.Views.Blitz.stepForge(1)">下一句 (→)</button>
      </div>`;
    document.getElementById('audio-dock').innerHTML = '';

    const st = Nexus.State.get();
    const draft = (st.drafts && st.drafts['forge_' + cur.id]) || forgeDrafts[cur.id] || '';
    document.getElementById('content').innerHTML = `
      <div class="card" style="max-width:820px;margin:0 auto;">
        <div class="card-title"><span>${App.esc(cur.label)}</span></div>
        <div style="font-size:16px;line-height:1.75;background:var(--bg-soft);padding:14px;border-radius:10px;margin-bottom:10px;font-weight:500;">
          ${App.esc(zhText)}
        </div>
        ${cur.source ? `<details style="margin-bottom:12px;">
          <summary style="cursor:pointer;font-size:13px;color:var(--txt-muted);">📄 查看全段中文上下文</summary>
          <div class="passage-text" style="margin-top:8px;padding:10px 12px;background:var(--bg-soft);border-radius:8px;font-size:14px;line-height:1.75;">${renderForgeContextHtml(cur.source, zhText)}</div>
        </details>` : ''}
        <textarea id="forge-editor" class="studio-editor" style="min-height:92px;margin-bottom:12px;" placeholder="先在这里写出你的英文翻译初稿，再逐阶对照或逐词校对..." oninput="Nexus.Views.Blitz.saveForgeDraft('${cur.id}', this.value)">${App.esc(draft)}</textarea>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <button class="btn ${forgeStep >= 1 ? 'pri' : ''}" onclick="Nexus.Views.Blitz.setForgeStep(1)">1. 抓主干策略</button>
          <button class="btn ${forgeStep >= 2 ? 'pri' : ''}" onclick="Nexus.Views.Blitz.setForgeStep(2)">2. 修饰降级</button>
          <button class="btn ${forgeStep >= 3 ? 'pri' : ''}" onclick="Nexus.Views.Blitz.setForgeStep(3)">3. 语法避坑</button>
          <button class="btn ${forgeStep >= 4 ? 'ok' : ''}" onclick="Nexus.Views.Blitz.setForgeStep(4)">4. 地道参考译法</button>
          <button class="btn pri" onclick="Nexus.Views.Blitz.checkForgeDiff()">⚡ 逐词校对参考译文</button>
        </div>
        <div id="forge-diff-box">${forgeDiffHtml}</div>
        ${forgeStep >= 1 ? `<div class="exp-card"><b>【主干策略】</b>${App.esc(s.trunk)}</div>` : ''}
        ${forgeStep >= 2 ? `<div class="exp-card"><b>【修饰降级】</b>${App.esc(s.downgrade)}</div>` : ''}
        ${forgeStep >= 3 ? `<div class="exp-card"><b>【语法避坑】</b>${App.esc(s.grammar)}</div>` : ''}
        ${forgeStep >= 4 ? `<div class="exp-card" style="border-left-color:var(--ok);"><b>【参考译法】</b><span class="passage-text">${App.esc(s.target)}</span> <button class="btn sm" onclick="Nexus.Views.Blitz.speakForge()">🔊 朗读</button></div>` : ''}
      </div>`;
  }

  function getVocabData() {
    const all = Nexus.State.getTopVocab() || [];
    const byKind = vocabFilter === 'cloze'
      ? all.filter(v => Boolean(v.isClozeWord))
      : vocabFilter === 'academic'
        ? all.filter(v => !v.isClozeWord)
        : all;
    const q = vocabQuery.trim().toLowerCase();
    const filtered = q
      ? byKind.filter(v => (v.word || '').toLowerCase().includes(q) || (v.mean || v.zh || '').toLowerCase().includes(q))
      : byKind;
    const totalPages = Math.max(1, Math.ceil(filtered.length / VOCAB_PAGE_SIZE));
    if (vocabPage >= totalPages) vocabPage = 0;
    vocabSlice = filtered.slice(vocabPage * VOCAB_PAGE_SIZE, (vocabPage + 1) * VOCAB_PAGE_SIZE);
    return { all, filtered, totalPages, slice: vocabSlice };
  }

  function buildVocabGridHtml(all, slice) {
    if (!all.length) return '<div class="card">高频词库尚未加载。</div>';
    if (!slice.length) return '<div class="card">当前筛选或搜索下暂无词汇。</div>';
    return `<div class="grid-2" style="gap:12px;">
      ${slice.map((v, i) => {
        const word = v.word || '';
        const mean = v.mean || v.zh || '';
        const ex = v.example || v.ex || v.sentence || '';
        const freq = v.freq || v.count || '';
        return `
          <div class="card" style="margin:0;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                <b style="font-size:17px;color:var(--pri);">${App.esc(word)}</b>
                ${v.isClozeWord ? '<span class="tag" style="background:var(--warn-soft);color:var(--warn);">选词真题词</span>' : ''}
                ${freq ? `<span class="tag">频次 ${App.esc(String(freq))}</span>` : ''}
              </div>
              <div style="display:flex;gap:6px;">
                <button class="btn sm" onclick="Nexus.Views.Blitz.speakVocab(${i})">🔊</button>
                <button class="btn sm pri" onclick="Nexus.Views.Blitz.addVocabAt(${i})">+ 加入3D生词闪卡</button>
              </div>
            </div>
            <div style="margin-top:6px;font-size:13px;">${App.esc(mean)}</div>
            ${ex ? `<div class="passage-text" style="margin-top:8px;font-size:12.5px;color:var(--txt-muted);background:var(--bg-soft);padding:8px;border-radius:6px;">${App.esc(ex)}</div>` : ''}
          </div>`;
      }).join('')}
    </div>`;
  }

  function renderVocabCamp() {
    activeMode = 'vocabcamp';
    clearInterval(posTimer);
    const cfg = Nexus.State.getModeConfig();
    const { all, filtered, totalPages, slice } = getVocabData();

    document.getElementById('audio-dock').innerHTML = '';
    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group">
        <b>📚 ${App.esc(cfg.name)}高频核心词营地</b>
        <span class="tag" id="vocabcamp-meta">共 ${all.length} 词 · 当前 ${filtered.length} 词</span>
        <button class="btn sm ${vocabFilter === 'all' ? 'pri' : ''}" onclick="Nexus.Views.Blitz.setVocabFilter('all')">全部 ${all.length} 词</button>
        <button class="btn sm ${vocabFilter === 'cloze' ? 'pri' : ''}" onclick="Nexus.Views.Blitz.setVocabFilter('cloze')">选词真题原词</button>
        <button class="btn sm ${vocabFilter === 'academic' ? 'pri' : ''}" onclick="Nexus.Views.Blitz.setVocabFilter('academic')">核心学术词</button>
      </div>
      <div class="topbar-group">
        <input id="vocabcamp-search" type="text" value="${App.esc(vocabQuery)}" placeholder="搜索单词或中文释义..." style="padding:5px 10px;border:1px solid var(--bd);border-radius:6px;background:var(--bg);color:var(--txt);" oninput="Nexus.Views.Blitz.setVocabQuery(this.value)">
        <button class="btn sm" onclick="Nexus.Views.Blitz.stepVocabPage(-1)">上一页</button>
        <span id="vocabcamp-page" style="font-size:12px;">${vocabPage + 1} / ${totalPages}</span>
        <button class="btn sm" onclick="Nexus.Views.Blitz.stepVocabPage(1)">下一页</button>
      </div>`;

    document.getElementById('content').innerHTML = `<div id="vocabcamp-grid">${buildVocabGridHtml(all, slice)}</div>`;
  }

  function getFilteredTraps() {
    const all = Nexus.State.getTraps() || [];
    if (trapFilter === '全部') return all;
    return all.filter(t => t.trapType === trapFilter);
  }

  function renderTraps() {
    activeMode = 'traps';
    clearInterval(posTimer);
    const all = Nexus.State.getTraps() || [];
    const items = getFilteredTraps();
    document.getElementById('audio-dock').innerHTML = '';

    const filters = ['全部', ...TRAP_TYPES];
    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group">
        <b>💣 干扰项排雷实验室</b>
        <span class="tag">${items.length} / ${all.length} 雷区样本</span>
        ${filters.map(f => `<button class="btn sm ${trapFilter === f ? 'pri' : ''}" onclick="Nexus.Views.Blitz.setTrapFilter('${f}')">${f}</button>`).join('')}
      </div>
      <div class="topbar-group">
        <span class="combo-pill">Combo ×${trapCombo}</span>
      </div>`;

    if (!items.length) {
      document.getElementById('content').innerHTML = '<div class="card">当前筛选下暂无干扰项排雷样本。</div>';
      return;
    }

    if (trapIdx >= items.length) trapIdx = 0;
    const cur = items[trapIdx];
    const isOk = trapDone && trapPicked === cur.trapType;

    document.getElementById('content').innerHTML = `
      <div class="trap-card" id="trap-arena" style="max-width:860px;margin:0 auto;">
        <div class="card-title">
          <span>${App.esc(cur.label || '真题')} · ${App.esc(cur.part || 'reading')} Q${App.esc(String(cur.qNo || ''))}</span>
          <span>${trapIdx + 1} / ${items.length}（键盘 1-6 快速排雷）</span>
        </div>
        ${cur.stem ? `<div style="font-weight:700;margin-bottom:10px;font-size:15px;">题干：${App.esc(cur.stem)}</div>` : ''}
        ${cur.locate ? `
          <div style="margin-bottom:10px;">
            <div style="font-size:12px;color:var(--txt-muted);margin-bottom:4px;">📍 原文定位句</div>
            <div class="trap-locate">${App.esc(cur.locate)}</div>
          </div>` : ''}
        <div style="margin-bottom:12px;">
          <div style="font-size:12px;color:var(--err, #ef4444);font-weight:700;margin-bottom:4px;">💣 待识别干扰选项（已确定为错误项）</div>
          <div class="trap-option-box">${App.esc(cur.trapOption || '')}</div>
        </div>
        <div style="font-weight:600;margin-bottom:8px;">该干扰项属于六大命题陷阱中的哪一种？</div>
        <div class="trap-grid">
          ${TRAP_TYPES.map((tp, i) => {
            let cls = 'trap-btn';
            if (trapDone) {
              if (tp === cur.trapType) cls += ' ok';
              else if (tp === trapPicked) cls += ' err';
            }
            return `<button class="${cls}" onclick="Nexus.Views.Blitz.pickTrap('${tp}')">
              <div><b>${i + 1}. ${tp}</b></div>
              <div style="font-size:11px;opacity:0.8;font-weight:400;margin-top:2px;">${TRAP_HINTS[tp]}</div>
            </button>`;
          }).join('')}
        </div>
        ${trapDone ? `
          <div class="trap-reason exp-card" style="border-left-color:${isOk ? 'var(--ok)' : 'var(--err)'};">
            <div><b>${isOk ? '✅ 排雷成功！' : '❌ 识别偏差'}</b> · 命题陷阱类型：<b>${App.esc(cur.trapType)}</b></div>
            <div class="exp-kv" style="margin-top:6px;"><b>【排雷解析】</b>${App.esc(cur.reason || '对比定位句与干扰选项的核心主干及限定词差异。')}</div>
            <div style="margin-top:10px;text-align:right;"><button class="btn pri" onclick="Nexus.Views.Blitz.nextTrap()">下一题 (→) →</button></div>
          </div>` : ''}
      </div>`;
  }

  function onKey(e) {
    const tag = (e.target && e.target.tagName || '').toLowerCase();
    if (tag === 'textarea' || tag === 'input' || tag === 'select') return;
    const k = e.key;
    if (activeMode === 'pos') {
      const map = { '1': '动词', '2': '形容词', '3': '名词', '4': '副词' };
      if (map[k]) {
        e.preventDefault();
        api.pickPos(map[k]);
      } else if ((k === 'ArrowRight' || k === 'Enter') && posDone) {
        e.preventDefault();
        api.nextPos();
      }
    } else if (activeMode === 'traps') {
      if (/^[1-6]$/.test(k)) {
        e.preventDefault();
        api.pickTrap(TRAP_TYPES[Number(k) - 1]);
      } else if ((k === 'ArrowRight' || k === 'Enter') && trapDone) {
        e.preventDefault();
        api.nextTrap();
      }
    } else if (activeMode === 'forge') {
      if (k === 'ArrowLeft') { e.preventDefault(); api.stepForge(-1); }
      else if (k === 'ArrowRight') { e.preventDefault(); api.stepForge(1); }
    } else if (activeMode === 'sniper' && sniperMode === 'choice') {
      const idxMap = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3, A: 0, B: 1, C: 2, D: 3 };
      if (k in idxMap) {
        e.preventDefault();
        api.pickSniper(idxMap[k]);
      } else if ((k === 'ArrowRight' || k === 'Enter') && sniperDone) {
        e.preventDefault();
        api.nextSniper();
      }
    }
  }

  const api = {
    onKey,
    resetForMode() {
      clearInterval(posTimer);
      sniperPairs = null;
      sniperIdx = 0;
      sniperCombo = 0;
      sniperDone = false;
      sniperPicked = -1;
      sniperOpts = [];
      matchRound = [];
      matchRight = [];
      matchSelLeft = null;
      matchMatched = new Set();
      posItems = null;
      posFilter = '全部';
      posIdx = 0;
      posCombo = 0;
      posDone = false;
      posSec = 5;
      forgeItems = null;
      forgeIdx = 0;
      forgeStep = 0;
      forgeDrafts = {};
      forgeDiffHtml = '';
      vocabQuery = '';
      vocabFilter = 'all';
      vocabPage = 0;
      vocabSlice = [];
      trapFilter = '全部';
      trapIdx = 0;
      trapCombo = 0;
      trapDone = false;
      trapPicked = '';
    },
    renderSniper,
    setSniperMode(m) {
      sniperMode = m;
      if (m === 'match') prepMatchRound();
      else prepSniperQ();
      renderSniper();
    },
    pickSniper(i) {
      if (sniperDone) return;
      sniperDone = true;
      sniperPicked = i;
      const pairs = buildSniperPairs();
      const cur = pairs[sniperIdx % pairs.length];
      if (sniperOpts[i] === cur.para) { sniperCombo++; playHitFeedback(sniperCombo); App.toast('🎯 狙击命中！'); }
      else { sniperCombo = 0; playMissFeedback(); App.toast('❌ 未命中，注意同义替换逻辑'); }
      const st = Nexus.State.get();
      st.activity[Nexus.State.today()] = (st.activity[Nexus.State.today()] || 0) + 1;
      Nexus.State.save();
      renderSniper();
    },
    nextSniper() { sniperIdx++; prepSniperQ(); renderSniper(); },
    pickMatchLeft(i) { matchSelLeft = i; renderSniper(); },
    pickMatchRight(rightIdx) {
      if (matchSelLeft === null) { App.toast('请先点击左侧原文表达'); return; }
      if (matchSelLeft === rightIdx) {
        matchMatched.add(rightIdx);
        matchSelLeft = null;
        sniperCombo++;
        if (Nexus.Sound) {
          if (matchMatched.size === matchRound.length || (sniperCombo >= 3 && sniperCombo % 3 === 0)) Nexus.Sound.combo();
          else Nexus.Sound.hit();
        }
        const st = Nexus.State.get();
        st.activity[Nexus.State.today()] = (st.activity[Nexus.State.today()] || 0) + 1;
        Nexus.State.save();
        App.toast('✅ 配对成功！');
      } else {
        sniperCombo = 0;
        matchSelLeft = null;
        playMissFeedback();
        App.toast('❌ 不匹配，再仔细对比词义');
      }
      renderSniper();
    },
    nextMatchRound() { sniperIdx += 5; prepMatchRound(); renderSniper(); },

    renderPosBlitz,
    setPosFilter(f) { posFilter = f; posIdx = 0; posDone = false; renderPosBlitz(); },
    pickPos(pc) {
      if (posDone) return;
      posDone = true;
      clearInterval(posTimer);
      const items = getFilteredPosItems();
      const cur = items[posIdx % items.length];
      if (pc === cur.q.pos) { posCombo++; playHitFeedback(posCombo); App.toast('⚡ 词性判断正确！'); }
      else { posCombo = 0; playMissFeedback(); App.toast(`❌ 应为 ${cur.q.pos}`); }
      const st = Nexus.State.get();
      st.activity[Nexus.State.today()] = (st.activity[Nexus.State.today()] || 0) + 1;
      Nexus.State.save();
      renderPosBlitz();
    },
    nextPos() { posIdx++; posDone = false; renderPosBlitz(); },

    renderTransForge,
    saveForgeDraft(id, val) {
      forgeDrafts[id] = val;
      const st = Nexus.State.get();
      st.drafts = st.drafts || {};
      st.drafts['forge_' + id] = val;
      Nexus.State.save();
    },
    setForgeStep(st) { forgeStep = st; renderTransForge(); },
    setForgeIdx(i) {
      const len = buildForgeItems().length;
      if (!len) return;
      forgeIdx = ((Number(i) || 0) % len + len) % len;
      forgeStep = 0;
      forgeDiffHtml = '';
      renderTransForge();
    },
    stepForge(d) {
      const len = buildForgeItems().length;
      if (!len) return;
      forgeIdx = (forgeIdx + d + len) % len;
      forgeStep = 0;
      forgeDiffHtml = '';
      renderTransForge();
    },
    checkForgeDiff() {
      const items = buildForgeItems();
      if (!items.length) return;
      const cur = items[forgeIdx % items.length];
      const ed = document.getElementById('forge-editor');
      const st = Nexus.State.get();
      const draft = ed ? ed.value : ((st.drafts && st.drafts['forge_' + cur.id]) || forgeDrafts[cur.id] || '');
      if (ed) api.saveForgeDraft(cur.id, draft);
      forgeDiffHtml = computeLcsDiffHtml(cur.s.target, draft);
      const box = document.getElementById('forge-diff-box');
      if (box) box.innerHTML = forgeDiffHtml;
      else renderTransForge();
    },
    speakForge() {
      const items = buildForgeItems();
      if (!items.length) return;
      const cur = items[forgeIdx % items.length];
      if (cur && cur.s && cur.s.target) Nexus.Dict.speak(cur.s.target);
    },

    renderVocabCamp,
    setVocabFilter(f) { vocabFilter = f; vocabPage = 0; renderVocabCamp(); },
    setVocabQuery(q) {
      vocabQuery = q;
      vocabPage = 0;
      const grid = document.getElementById('vocabcamp-grid');
      const meta = document.getElementById('vocabcamp-meta');
      const pageEl = document.getElementById('vocabcamp-page');
      if (!grid || !meta) { renderVocabCamp(); return; }
      const { all, filtered, totalPages, slice } = getVocabData();
      meta.textContent = `共 ${all.length} 词 · 当前 ${filtered.length} 词`;
      if (pageEl) pageEl.textContent = `${vocabPage + 1} / ${totalPages}`;
      grid.innerHTML = buildVocabGridHtml(all, slice);
    },
    stepVocabPage(d) { vocabPage = Math.max(0, vocabPage + d); renderVocabCamp(); },
    speakVocab(i) {
      const v = vocabSlice[i];
      if (v && v.word) Nexus.Dict.speak(v.word);
    },
    addVocabAt(i) {
      const v = vocabSlice[i];
      if (!v) return;
      api.addVocabWord(v.word || '', v.mean || v.zh || '', String(v.freq || v.count || ''));
    },
    addVocabWord(word, mean, freq) {
      if (typeof Nexus.Dict.addWordDirect === 'function') {
        Nexus.Dict.addWordDirect({ word, mean, freq, source: '高频词营地' });
        return;
      }
      const st = Nexus.State.get();
      if (!st.vocab.some(v => v.word.toLowerCase() === word.toLowerCase())) {
        st.vocab.unshift({ word, mean, freq, source: '高频词营地', interval: 0, ease: 2.5, due: Nexus.State.today(), time: Nexus.State.today() });
        Nexus.State.save();
        App.toast(`已加入3D生词闪卡：${word}`);
      } else {
        App.toast(`生词本已有：${word}`);
      }
    },

    renderTraps,
    setTrapFilter(f) { trapFilter = f; trapIdx = 0; trapDone = false; trapPicked = ''; renderTraps(); },
    pickTrap(tp) {
      if (trapDone) return;
      const items = getFilteredTraps();
      if (!items.length) return;
      const cur = items[trapIdx % items.length];
      trapDone = true;
      trapPicked = tp;
      if (tp === cur.trapType) {
        trapCombo++;
        playHitFeedback(trapCombo);
        App.toast('💣 排雷命中！');
      } else {
        trapCombo = 0;
        playMissFeedback();
        App.toast(`❌ 实际为：${cur.trapType}`);
      }
      const st = Nexus.State.get();
      st.activity[Nexus.State.today()] = (st.activity[Nexus.State.today()] || 0) + 1;
      Nexus.State.save();
      renderTraps();
    },
    nextTrap() { trapIdx++; trapDone = false; trapPicked = ''; renderTraps(); }
  };

  return api;
})();
