window.Nexus = window.Nexus || {};

Nexus.AITutor = (function () {
  let settingsInitial = null;
  function getConfig() {
    // Read the current persisted preferences, not another tab's old key.
    // If storage is unreadable, use the offline tutor rather than a stale credential.
    try { return Nexus.State.getLatestShared().aiConfig; }
    catch { return { endpoint: '', apiKey: '', model: '' }; }
  }

  function openSettings() {
    const cfg = getConfig();
    settingsInitial = { ...cfg };
    const st = Nexus.State.get();
    const modeCfg = (Nexus.State && Nexus.State.getModeConfig) ? Nexus.State.getModeConfig() : { name: '四级' };
    App.showModal(`
      <div class="card-title">
        <span>⚙️ AI 精批与备考目标设置</span>
        <button class="btn sm" onclick="App.closeModal()">关闭</button>
      </div>
      <div class="ai-settings-form">
        <div class="muted" style="font-size:12px;">
          配置兼容 OpenAI 格式的接口（如 DeepSeek / OpenAI / 本地 Ollama）即可启用在线 AI 逐句精批；留空时自动使用本地 5 维规则引擎即时批改。
        </div>
        <label>
          API Endpoint (Base URL)
          <input id="ai-cfg-endpoint" type="text" value="${App.esc(cfg.endpoint)}" placeholder="https://api.openai.com/v1">
        </label>
        <label>
          API Key（仅保存在本地浏览器 localStorage）
          <input id="ai-cfg-key" type="password" value="${App.esc(cfg.apiKey)}" placeholder="sk-...">
        </label>
        <label>
          Model 名称
          <input id="ai-cfg-model" type="text" value="${App.esc(cfg.model)}" placeholder="gpt-4o-mini / deepseek-chat">
        </label>
        <div class="grid-2" style="gap:8px;">
          <label>
            ${App.esc(modeCfg.name)}考试日期
            <input id="ai-cfg-date" type="date" value="${App.esc(st.examDate || '2026-12-12')}">
          </label>
          <label>
            目标分数 (710)
            <input id="ai-cfg-target" type="number" min="425" max="710" value="${App.esc(st.targetScore || 550)}">
          </label>
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px;">
          <button class="btn sm" onclick="Nexus.AITutor.clearSettings()">清空 AI 配置</button>
          <button class="btn pri" onclick="Nexus.AITutor.saveSettings()">保存设置</button>
        </div>
      </div>`);
  }

  function saveSettings() {
    const st = Nexus.State.get();
    const form = {
      endpoint: (document.getElementById('ai-cfg-endpoint')?.value || '').trim(),
      apiKey: (document.getElementById('ai-cfg-key')?.value || '').trim(),
      model: (document.getElementById('ai-cfg-model')?.value || '').trim()
    };
    const initial = settingsInitial || getConfig();
    const edited = [];
    // A form left open in an old tab must not save a key the user did not edit.
    for (const key of Object.keys(form)) {
      if (form[key] !== (initial[key] || '')) {
        st.aiConfig[key] = form[key];
        edited.push('aiConfig.' + key);
      }
    }
    const dt = (document.getElementById('ai-cfg-date')?.value || '').trim();
    const tgt = Number(document.getElementById('ai-cfg-target')?.value || 550);
    if (dt) st.examDate = dt;
    if (tgt >= 200 && tgt <= 710) st.targetScore = tgt;
    Nexus.State.save(edited);
    settingsInitial = null;
    App.closeModal();
    App.toast('AI 批改与备考设置已保存');
    if (typeof App.rerender === 'function') App.rerender();
  }

  function clearSettings() {
    const st = Nexus.State.get();
    st.aiConfig = { endpoint: '', apiKey: '', model: '' };
    // Clearing is an explicit action even when this tab already shows blanks.
    Nexus.State.save(['aiConfig']);
    settingsInitial = null;
    App.closeModal();
    App.toast('已清空在线 AI 配置，当前使用离线规则精批');
  }

  function tokenize(text) {
    return String(text || '').toLowerCase().match(/[a-z']+/g) || [];
  }

  function renderCritiqueCard(res) {
    const isAI = res.mode === 'ai';
    const dimsHtml = (res.dimensions || []).map(d => `
      <div class="ai-dim-item">
        <div><b>${App.esc(d.name)}</b> · ${d.score}/${d.max || 3}</div>
        <div class="muted" style="margin-top:3px;">${App.esc(d.comment)}</div>
      </div>`).join('');
    const strengthsHtml = (res.strengths || []).map(s => `<li>${App.esc(s)}</li>`).join('');
    const checklistHtml = (res.checklist || []).map(c => `<li>${App.esc(c)}</li>`).join('');
    const upgradesHtml = (res.upgrades || []).map(u => `
      <li><code>${App.esc(u.from)}</code> → <b>${App.esc(u.to)}</b>${u.note ? ` <span class="muted">(${App.esc(u.note)})</span>` : ''}</li>`).join('');

    return `
      <div class="ai-tutor-card">
        <div class="ai-tutor-head">
          <div>
            <b>${isAI ? '🤖 AI 深度精批报告' : '📐 离线 5 维规则精批报告'}</b>
            <div class="muted" style="font-size:12px;">${App.esc(res.summary || '')}</div>
          </div>
          <span class="ai-score-badge">${res.score15} / 15</span>
        </div>
        <div class="ai-dim-grid">${dimsHtml}</div>
        ${strengthsHtml ? `<div style="margin-top:8px;"><b>✨ 亮点与优势</b><ul class="ai-checklist">${strengthsHtml}</ul></div>` : ''}
        ${checklistHtml ? `<div style="margin-top:8px;"><b>🛠️ 提分修改清单</b><ul class="ai-checklist">${checklistHtml}</ul></div>` : ''}
        ${upgradesHtml ? `<div style="margin-top:8px;"><b>🚀 高分表达升级建议</b><ul class="ai-upgrades">${upgradesHtml}</ul></div>` : ''}
        ${!isAI ? `
          <div style="margin-top:10px;padding-top:8px;border-top:1px dashed var(--bd);display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <span class="muted" style="font-size:12px;">当前为离线 5 维规则引擎评估，配置 API 后可获逐句润色。</span>
            <button class="btn sm" onclick="Nexus.AITutor.openSettings()">⚙️ 配置在线 AI</button>
          </div>` : ''}
      </div>`;
  }

  function offlineGradeWriting(directions, essay, model) {
    const text = String(essay || '').trim();
    const words = tokenize(text);
    const wc = words.length;
    const paras = text ? text.split(/\n+/).filter(p => p.trim().length > 0).length : 0;
    const sents = text ? text.split(/[.!?]+/).filter(s => s.trim().length > 2) : [];
    const sc = sents.length;
    const avgLen = sc ? wc / sc : 0;
    const uniq = new Set(words).size;
    const ttr = wc ? uniq / wc : 0;

    const dirWords = new Set(tokenize(directions).filter(w => w.length > 4));
    const overlap = [...dirWords].filter(w => words.includes(w)).length;

    const connectors = ['firstly', 'secondly', 'moreover', 'furthermore', 'however', 'therefore', 'consequently', 'addition', 'conclusion', 'personally', 'although', 'because', 'while'];
    const usedConn = connectors.filter(c => words.includes(c));
    const complexMarkers = ['which', 'that', 'although', 'though', 'whereas', 'because', 'since', 'unless', 'whether'].filter(c => words.includes(c));

    const modeCfg = (Nexus.State && Nexus.State.getModeConfig) ? Nexus.State.getModeConfig() : { short: 'CET-4', name: '四级', writingRange: [120, 180] };
    const [minW, maxW] = modeCfg.writingRange || [120, 180];

    // 5 dimensions out of 3 each = 15 max
    const dContent = wc < 30 ? 1 : overlap >= 3 ? 3 : overlap >= 1 ? 2.5 : 2;
    const dStruct = paras >= 3 && usedConn.length >= 2 ? 3 : (paras >= 2 || usedConn.length >= 1) ? 2 : 1;
    const dLex = ttr >= 0.58 && wc >= 90 ? 3 : ttr >= 0.45 && wc >= 50 ? 2 : 1.5;
    const dGram = complexMarkers.length >= 2 && avgLen >= 11 ? 3 : complexMarkers.length >= 1 || avgLen >= 9 ? 2 : 1.5;
    const dMech = (wc >= minW - 5 && wc <= maxW + 10) ? 3 : (wc >= minW - 40 && wc <= maxW + 40) ? 2 : 1;

    const score15 = wc === 0 ? 0 : Math.min(15, Math.max(3, Math.round(dContent + dStruct + dLex + dGram + dMech)));

    const dimensions = [
      { name: '内容切题', score: wc ? dContent : 0, max: 3, comment: `命中题干关键词 ${overlap} 个` },
      { name: '篇章结构', score: wc ? dStruct : 0, max: 3, comment: `${paras} 段 · 衔接词 ${usedConn.length} 处` },
      { name: '词汇丰富度', score: wc ? dLex : 0, max: 3, comment: `词汇多样性 ${(ttr * 100).toFixed(0)}%` },
      { name: '句式语法', score: wc ? dGram : 0, max: 3, comment: `${sc} 句 · 均长 ${avgLen.toFixed(1)} 词` },
      { name: '篇幅与规范', score: wc ? dMech : 0, max: 3, comment: `共 ${wc} 词（${modeCfg.name}要求 ${minW}–${maxW}）` }
    ];

    const strengths = [];
    if (wc >= minW && wc <= maxW) strengths.push(`字数控制精准（${wc} 词），完全符合${modeCfg.name} ${minW}–${maxW} 词规范。`);
    if (paras >= 3) strengths.push(`分段清晰（共 ${paras} 段），具备“点题—展开—升华”三段式框架。`);
    if (usedConn.length >= 2) strengths.push(`逻辑衔接意识较好，使用了 ${usedConn.slice(0, 4).join(', ')} 等过渡词。`);
    if (complexMarkers.length >= 2) strengths.push(`具备从句意识（${complexMarkers.slice(0, 3).join(', ')}），句式有层次感。`);
    if (!strengths.length) strengths.push('已完成写作作答，建议对照高分范文补充论据细节与衔接词。');

    const checklist = [];
    if (wc < minW) checklist.push(`当前仅 ${wc} 词，建议扩充主体段具体例证至 ${minW}–${maxW} 词。`);
    else if (wc > maxW) checklist.push(`当前 ${wc} 词偏长，建议精简冗余表达至 ${maxW} 词以内。`);
    if (paras < 3) checklist.push('建议拆分为 3 段：首段点题（2句）、中段论据（4-5句）、尾段总结升华（2句）。');
    if (usedConn.length < 2) checklist.push('补充递进/转折衔接词（如 Moreover, Nevertheless, In conclusion）。');
    if (complexMarkers.length < 2) checklist.push('尝试加入 1–2 句定语从句（which/that）或让步状语从句（Although...）。');
    if (model) checklist.push('对照右侧参考范文，核对首段主题句与末段回扣句的对应关系。');

    const upgradeBank = [
      { test: /\bvery important\b/i, from: 'very important', to: 'of vital importance / crucial', note: '提升学术表达' },
      { test: /\ba lot of\b/i, from: 'a lot of', to: 'a host of / numerous', note: '替换口语量词' },
      { test: /\bi think\b/i, from: 'I think', to: 'From my perspective / I maintain that', note: '议论文观点句式' },
      { test: /\bgood\b/i, from: 'good', to: 'beneficial / rewarding / remarkable', note: '精准形容词替换' },
      { test: /\bmore and more\b/i, from: 'more and more', to: 'an increasing number of', note: `${modeCfg.name}高频升级` }
    ];
    const upgrades = upgradeBank.filter(u => u.test.test(text)).slice(0, 4);
    if (!upgrades.length) {
      upgrades.push(
        { from: 'important / good', to: 'indispensable / beneficial', note: '通用高分形容词' },
        { from: 'help us do', to: 'enable us to / contribute to', note: '动词短语升级' }
      );
    }

    const res = {
      mode: 'offline',
      score15,
      dimensions,
      strengths,
      checklist,
      upgrades,
      summary: `预估 ${score15}/15 分 · ${wc} 词 · ${paras} 段`
    };
    res.html = renderCritiqueCard(res);
    return res;
  }

  function offlineGradeTranslation(source, draft, reference) {
    const text = String(draft || '').trim();
    const draftWords = tokenize(text);
    const refWords = tokenize(reference);
    const dwSet = new Set(draftWords);
    const rwCore = [...new Set(refWords.filter(w => w.length >= 4))];
    const hitCore = rwCore.filter(w => dwSet.has(w));
    const coverage = rwCore.length ? hitCore.length / rwCore.length : 0;

    const wc = draftWords.length;
    const refWc = refWords.length || 60;
    const lenRatio = refWc ? wc / refWc : 0;
    const hasCap = /^[A-Z]/.test(text);
    const hasEnd = /[.!?]$/.test(text);
    const sents = text ? text.split(/[.!?]+/).filter(s => s.trim().length > 2).length : 0;

    const dFidelity = wc === 0 ? 0 : lenRatio >= 0.7 && lenRatio <= 1.35 ? 3 : lenRatio >= 0.45 ? 2 : 1;
    const dTrunk = wc === 0 ? 0 : sents >= 2 ? 2.5 : 1.5;
    const dTense = wc === 0 ? 0 : coverage >= 0.45 ? 3 : coverage >= 0.25 ? 2 : 1.5;
    const dDiction = wc === 0 ? 0 : coverage >= 0.5 ? 3 : coverage >= 0.3 ? 2.5 : 1.5;
    const dMech = wc === 0 ? 0 : (hasCap && hasEnd ? 3 : 2);

    const score15 = wc === 0 ? 0 : Math.min(15, Math.max(3, Math.round(dFidelity + dTrunk + dTense + dDiction + dMech)));

    const dimensions = [
      { name: '忠实完整', score: dFidelity, max: 3, comment: `译文 ${wc} 词（参考 ${refWc} 词）` },
      { name: '主干语序', score: dTrunk, max: 3, comment: `切分 ${sents} 句，注意定语后置` },
      { name: '时态语态', score: dTense, max: 3, comment: '核对客观事实一般现在时/被动语态' },
      { name: '词汇地道性', score: dDiction, max: 3, comment: `核心词命中 ${hitCore.length}/${rwCore.length}` },
      { name: '拼写标点', score: dMech, max: 3, comment: hasCap && hasEnd ? '首字母与句末标点规范' : '检查句首大写与句末标点' }
    ];

    const strengths = [];
    if (coverage >= 0.4) strengths.push(`核心实词命中率较高（${Math.round(coverage * 100)}%），关键信息传达准确。`);
    if (lenRatio >= 0.75 && lenRatio <= 1.25) strengths.push(`译文篇幅适中（${wc} 词），无明显漏译或冗余。`);
    if (!strengths.length) strengths.push('已完成段落翻译初稿，建议对照参考译文逐句校准主干谓语。');

    const missed = rwCore.filter(w => !dwSet.has(w)).slice(0, 6);
    const checklist = [];
    if (missed.length) checklist.push(`参考译文高频核心词可借鉴：${missed.join(', ')}。`);
    if (lenRatio < 0.7) checklist.push('译文篇幅偏短，检查是否有定语、状语或并列分句漏译。');
    checklist.push('优先确定每句主语和核心谓语，再用介词短语、非谓语或定语从句降级修饰成分。');

    const upgrades = [
      { from: 'very important', to: 'attach great importance to', note: '“十分重视”地道表达' },
      { from: 'take many ways', to: 'take various measures', note: '“采取多种举措”' }
    ];

    const res = {
      mode: 'offline',
      score15,
      dimensions,
      strengths,
      checklist,
      upgrades,
      summary: `预估 ${score15}/15 分 · 核心词命中 ${Math.round(coverage * 100)}%`
    };
    res.html = renderCritiqueCard(res);
    return res;
  }

  async function callOpenAI(systemPrompt, userPrompt) {
    const cfg = getConfig();
    if (!cfg.endpoint || !cfg.model) return null;
    const base = cfg.endpoint.replace(/\/+$/, '');
    const url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.apiKey) headers['Authorization'] = `Bearer ${cfg.apiKey}`;

    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: cfg.model,
        temperature: 0.3,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt }
        ]
      })
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const data = await resp.json();
    const content = data?.choices?.[0]?.message?.content || '';
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('Invalid JSON from AI');
    return JSON.parse(jsonMatch[0]);
  }

  async function gradeWriting(directions, essay, model) {
    const cfg = getConfig();
    if (!cfg.endpoint || !cfg.model) {
      return offlineGradeWriting(directions, essay, model);
    }
    try {
      const modeCfg = (Nexus.State && Nexus.State.getModeConfig) ? Nexus.State.getModeConfig() : { short: 'CET-4', name: '四级' };
      const sys = `你是大学英语${modeCfg.name}(${modeCfg.short})阅卷专家。请严格按15分制5个维度(每项0-3分)批改作文，并只返回JSON: {"score15":number,"summary":string,"dimensions":[{"name":string,"score":number,"max":3,"comment":string}],"strengths":[string],"checklist":[string],"upgrades":[{"from":string,"to":string,"note":string}]}`;
      const usr = `题目要求:\n${directions}\n\n考生作文:\n${essay}\n\n参考范文:\n${model || ''}`;
      const parsed = await callOpenAI(sys, usr);
      if (parsed && typeof parsed.score15 === 'number') {
        parsed.mode = 'ai';
        parsed.html = renderCritiqueCard(parsed);
        return parsed;
      }
    } catch (e) {
      App.toast('在线 AI 请求失败，已切换为离线 5 维精批');
    }
    return offlineGradeWriting(directions, essay, model);
  }

  async function gradeTranslation(source, draft, reference) {
    const cfg = getConfig();
    if (!cfg.endpoint || !cfg.model) {
      return offlineGradeTranslation(source, draft, reference);
    }
    try {
      const modeCfg = (Nexus.State && Nexus.State.getModeConfig) ? Nexus.State.getModeConfig() : { short: 'CET-4', name: '四级' };
      const sys = `你是大学英语${modeCfg.name}(${modeCfg.short})翻译阅卷专家。请严格按15分制5个维度(每项0-3分)批改段落翻译，并只返回JSON: {"score15":number,"summary":string,"dimensions":[{"name":string,"score":number,"max":3,"comment":string}],"strengths":[string],"checklist":[string],"upgrades":[{"from":string,"to":string,"note":string}]}`;
      const usr = `中文原文:\n${source}\n\n考生译文:\n${draft}\n\n参考译文:\n${reference || ''}`;
      const parsed = await callOpenAI(sys, usr);
      if (parsed && typeof parsed.score15 === 'number') {
        parsed.mode = 'ai';
        parsed.html = renderCritiqueCard(parsed);
        return parsed;
      }
    } catch (e) {
      App.toast('在线 AI 请求失败，已切换为离线 5 维精批');
    }
    return offlineGradeTranslation(source, draft, reference);
  }

  return {
    openSettings,
    saveSettings,
    clearSettings,
    gradeWriting,
    gradeTranslation
  };
})();
