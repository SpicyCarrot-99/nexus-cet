window.Nexus = window.Nexus || {};
Nexus.Views = Nexus.Views || {};

Nexus.Views.Studios = (function () {
  const getBank = () => Nexus.State.getBank() || [];
  const LABELS = ['A','B','C','D','E','F','G','H','I','J','K','L','M','N','O'];

  let selPaperIdx = 0;
  let readingFilter = 'all';
  let readingIdx = 0;
  let showBilingual = false;
  let matchKw = '';
  let focusPara = '';
  let clozeActiveNo = 26;
  let listenSec = 'all';
  let userAns = {};
  let submitted = false;
  let aiCritiqueHtml = '';

  function zenFontBtns() {
    return `
      <button class="btn sm" onclick="App.adjustFont && App.adjustFont(-1)" title="缩小阅读字号">A-</button>
      <button class="btn sm" onclick="App.adjustFont && App.adjustFont(1)" title="放大阅读字号">A+</button>
      <button class="btn sm" onclick="App.toggleZen && App.toggleZen()" title="禅模式专注">🧘</button>`;
  }

  function applyPaperOpts(opts) {
    const bank = getBank();
    if (selPaperIdx >= bank.length) selPaperIdx = 0;
    if (!opts || !opts.paperId) return;
    const idx = bank.findIndex(x => x.id === opts.paperId);
    if (idx >= 0) selPaperIdx = idx;
  }

  function renderObjBlock(p, q, hideStem) {
    const key = `${p.id}_${q.no}`;
    const opts = q.options || [];
    const ozh = q.optionsZh || [];
    const optsHtml = opts.map((o, i) => {
      const L = LABELS[i];
      let cls = 'opt-row';
      if (!submitted && userAns[key] === L) cls += ' selected';
      if (submitted) {
        if (L === q.answer) cls += ' correct';
        else if (userAns[key] === L) cls += ' wrong';
      }
      const zh = showBilingual && ozh[i] ? `<div style="font-size:12px;color:var(--txt-muted);">${App.esc(ozh[i])}</div>` : '';
      return `<div class="${cls}" data-qkey="${key}" data-opt="${L}" onclick="Nexus.Views.Studios.pick('${key}','${L}',this)"><b>${L})</b><div>${App.esc(o)}${zh}</div></div>`;
    }).join('');

    let expHtml = '';
    if (submitted) {
      const ok = userAns[key] === q.answer;
      const exp = typeof q.explain === 'object'
        ? Object.entries(q.explain)
            .filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '')
            .map(([k, v]) => `<div class="exp-kv"><b>【${App.esc(k)}】</b>${App.esc(v)}</div>`).join('')
        : App.esc(q.explain || '');
      const locBtn = q.part === 'reading' ? ` <button class="btn sm" onclick="Nexus.Views.Studios.locateReading(${q.no})">📍定位高亮原文</button>` : '';
      const dictBtn = q.part === 'listening' && q.explain && typeof q.explain === 'object' && q.explain['定位']
        ? ` <button class="btn sm pri" onclick="Nexus.Views.Studios.checkListeningDictation(${q.no})">⚡ 逐词听写校对</button>`
        : '';
      expHtml = `<div class="exp-card"><div><b>${ok ? '✅ 正确' : '❌ 错误'}</b> · 标准答案：<b>${App.esc(q.answer)}</b>${locBtn}${dictBtn}</div>${exp}</div>`;
    }
    const stemTxt = hideStem && !submitted ? '（考场盲听模式：请听录音作答，交卷后显示问题）' : App.esc(q.stem || '');
    const stemZh = showBilingual && q.stemZh && (!hideStem || submitted) ? `<div style="font-size:12px;color:var(--txt-muted);margin-bottom:4px;">${App.esc(q.stemZh)}</div>` : '';
    return `<div class="q-item">
      <div class="q-head"><span class="q-no">${q.no}.</span><span>${stemTxt}</span>${q.type ? `<span class="tag">${App.esc(q.type)}</span>` : ''}</div>
      ${stemZh}${optsHtml}${expHtml}
    </div>`;
  }

  function gradeQuestions(paper, qs) {
    submitted = true;
    let ok = 0, tot = 0;
    qs.forEach(q => {
      const key = `${paper.id}_${q.no}`;
      if (userAns[key]) {
        tot++;
        if (userAns[key] === q.answer) ok++;
        Nexus.State.recordAnswer(paper, q, userAns[key]);
      }
    });
    Nexus.State.save();
    App.toast(`已交卷：作答 ${tot} 题，答对 ${ok} 题`);
  }

  function getReadingList() {
    const list = [];
    getBank().forEach(p => {
      [0, 1].forEach(passIdx => {
        const qs = p.questions.filter(q => q.part === 'reading' && (passIdx === 0 ? q.no <= 50 : q.no >= 51));
        if (readingFilter === '推断题' && !qs.some(q => q.type === '推断题')) return;
        if (readingFilter === '主旨态度' && !qs.some(q => ['主旨题','态度题','词义句意题','例证目的题'].includes(q.type))) return;
        list.push({ p, passIdx, qs });
      });
    });
    return list;
  }

  function renderReading(opts) {
    if (opts && opts.filter) {
      if (opts.filter === '推断题') readingFilter = '推断题';
      else if (['主旨态度', '主旨题', '态度题', '词义句意题', '例证目的题'].includes(opts.filter)) readingFilter = '主旨态度';
      else if (opts.filter === 'all') readingFilter = 'all';
    }
    let list = getReadingList();
    if (opts && opts.paperId) {
      let foundIdx = list.findIndex(it => it.p.id === opts.paperId);
      if (foundIdx < 0 && readingFilter !== 'all') {
        readingFilter = 'all';
        list = getReadingList();
        foundIdx = list.findIndex(it => it.p.id === opts.paperId);
      }
      if (foundIdx >= 0) readingIdx = foundIdx;
    }
    if (readingIdx >= list.length) readingIdx = 0;
    const cur = list[readingIdx];
    App.setDictSource(`${cur.p.label} ${cur.p.setLabel} P${cur.passIdx + 1}`);

    const bank = getBank();
    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group">
        <b>🔬 仔细阅读精研台</b>
        <select onchange="Nexus.Views.Studios.setReadingFilter(this.value)">
          <option value="all" ${readingFilter==='all'?'selected':''}>全部 ${bank.length * 2} 篇</option>
          <option value="推断题" ${readingFilter==='推断题'?'selected':''}>专攻推断题</option>
          <option value="主旨态度" ${readingFilter==='主旨态度'?'selected':''}>专攻主旨/态度/词义</option>
        </select>
        <select onchange="Nexus.Views.Studios.setReadingIdx(this.value)">
          ${list.map((it, i) => `<option value="${i}" ${i===readingIdx?'selected':''}>${App.esc(it.p.label)} ${App.esc(it.p.setLabel)} · P${it.passIdx+1}</option>`).join('')}
        </select>
        <button class="btn sm" onclick="Nexus.Views.Studios.toggleBilingual()">${showBilingual?'隐藏译文':'双语对照'}</button>
      </div>
      <div class="topbar-group">
        ${zenFontBtns()}
        <span class="timer-badge" id="timer-val">10:00</span>
        <button class="btn sm" onclick="App.startTimer(10)">计时</button>
        <button class="btn sm" onclick="window.print()">🖨️ 打印/导出PDF</button>
        <button class="btn pri" onclick="Nexus.Views.Studios.submitReading()">交卷精解</button>
      </div>`;
    document.getElementById('audio-dock').innerHTML = '';

    const paras = cur.p.readingPassages[cur.passIdx].paragraphs.map((pr, i) => `<p id="rp_${i + 1}"><span class="para-chip">P${i+1}</span>${App.esc(pr)}</p>`).join('');
    document.getElementById('content').innerHTML = `
      <div class="split-studio">
        <div class="pane passage-text dict-zone" id="reading-passage-pane">${paras}</div>
        <div class="pane" id="reading-q-pane">${cur.qs.map(q => renderObjBlock(cur.p, q, false)).join('')}</div>
      </div>`;
  }

  function renderMatchingBody(p) {
    const kwRe = matchKw.trim().length >= 2 ? new RegExp(`(${matchKw.trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')})`, 'gi') : null;
    const paras = p.matching.paragraphs.map(pr => {
      let txt = App.esc(pr.text);
      if (kwRe) txt = txt.replace(kwRe, '<mark class="kw-hit">$1</mark>');
      return `<p id="mp_${pr.label}" class="${focusPara===pr.label?'para-focus':''}"><span class="para-chip">${App.esc(pr.label)}</span>${txt}</p>`;
    }).join('');
    const nav = p.matching.paragraphs.map(pr => `<button class="btn sm" onclick="Nexus.Views.Studios.jumpPara('${pr.label}')">${App.esc(pr.label)}</button>`).join('');
    return `<div style="margin-bottom:10px;display:flex;gap:4px;flex-wrap:wrap;">${nav}</div><h3>${App.esc(p.matching.title)}</h3>${paras}`;
  }

  function renderMatching(opts) {
    applyPaperOpts(opts);
    const bank = getBank();
    const p = bank[selPaperIdx];
    App.setDictSource(`${p.label} ${p.setLabel} 长篇阅读`);
    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group">
        <b>🔎 长篇阅读信息匹配</b>
        <select onchange="Nexus.Views.Studios.setPaperIdx(this.value)">${bank.map((x,i)=>`<option value="${i}" ${i===selPaperIdx?'selected':''}>${App.esc(x.label)} ${App.esc(x.setLabel)}</option>`).join('')}</select>
        <input id="match-kw-input" type="text" placeholder="🔍 实时高亮关键词..." value="${App.esc(matchKw)}" oninput="Nexus.Views.Studios.setMatchKw(this.value)">
      </div>
      <div class="topbar-group">
        ${zenFontBtns()}
        <span class="timer-badge" id="timer-val">15:00</span>
        <button class="btn sm" onclick="App.startTimer(15)">计时</button>
        <button class="btn pri" onclick="Nexus.Views.Studios.submitPaperPart('matching')">交卷精解</button>
      </div>`;
    document.getElementById('audio-dock').innerHTML = '';

    const mqs = p.questions.filter(q => q.part === 'matching');
    const answeredCount = mqs.filter(q => userAns[`${p.id}_${q.no}`]).length;
    const qs = mqs.map(q => {
      const key = `${p.id}_${q.no}`;
      const sel = p.matching.paragraphs.map(pr => `<option value="${pr.label}" ${userAns[key]===pr.label?'selected':''}>${pr.label}</option>`).join('');
      let exp = '';
      if (submitted) {
        const ok = userAns[key] === q.answer;
        exp = `<div class="exp-card"><b>${ok?'✅ 正确':'❌ 错误'}</b> · 答案：<b>${App.esc(q.answer)}</b> <button class="btn sm" onclick="Nexus.Views.Studios.jumpPara('${App.esc(q.answer)}')">🎯 跳至 ${App.esc(q.answer)} 段</button>
          <div class="exp-kv">${typeof q.explain==='object'?Object.entries(q.explain).map(([k,v])=>`<b>【${App.esc(k)}】</b>${App.esc(v)} `).join(''):''}</div></div>`;
      }
      return `<div class="q-item"><div class="q-head"><span class="q-no">${q.no}.</span><span>${App.esc(q.stem)}</span></div>
        <select onchange="Nexus.Views.Studios.pickSelect('${key}',this.value)"><option value="">--选择段落--</option>${sel}</select>${exp}</div>`;
    }).join('');

    document.getElementById('content').innerHTML = `
      <div class="split-studio">
        <div class="pane passage-text dict-zone" id="matching-passage-body">${renderMatchingBody(p)}</div>
        <div class="pane">
          <div style="margin-bottom:10px;">
            <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--txt-muted);margin-bottom:4px;"><span>匹配进度</span><b id="match-prog-txt">${answeredCount} / ${mqs.length}</b></div>
            <div style="height:6px;background:var(--bg-soft);border-radius:999px;overflow:hidden;"><div id="match-prog-bar" style="width:${mqs.length ? Math.round(answeredCount / mqs.length * 100) : 0}%;height:100%;background:var(--pri);transition:width .2s;"></div></div>
          </div>
          ${qs}
        </div>
      </div>`;
  }

  function renderCloze(opts) {
    applyPaperOpts(opts);
    const bank = getBank();
    const p = bank[selPaperIdx];
    const cqs = p.questions.filter(q => q.part === 'cloze');
    App.setDictSource(`${p.label} ${p.setLabel} 选词填空`);
    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group">
        <b>🧩 选词填空词性槽训练</b>
        <select onchange="Nexus.Views.Studios.setPaperIdx(this.value)">${bank.map((x,i)=>`<option value="${i}" ${i===selPaperIdx?'selected':''}>${App.esc(x.label)} ${App.esc(x.setLabel)}</option>`).join('')}</select>
        <span style="font-size:12px;color:var(--txt-muted);">当前空槽：<b>(${clozeActiveNo})</b></span>
      </div>
      <div class="topbar-group">
        ${zenFontBtns()}
        <span class="timer-badge" id="timer-val">08:00</span>
        <button class="btn sm" onclick="App.startTimer(8)">计时</button>
        <button class="btn pri" onclick="Nexus.Views.Studios.submitPaperPart('cloze')">交卷精解</button>
      </div>`;
    document.getElementById('audio-dock').innerHTML = '';

    const wb = p.cloze.wordBank;
    const usedMap = {};
    const posMap = {};
    const posAbbr = { '动词': 'v.', '名词': 'n.', '形容词': 'adj.', '副词': 'adv.' };
    cqs.forEach(q => {
      const a = userAns[`${p.id}_${q.no}`];
      if (a) usedMap[a] = q.no;
      if (q.pos) posMap[q.no] = posAbbr[q.pos] || q.pos;
    });
    const passageHtml = App.esc(p.cloze.passage).replace(/__\((\d+)\)__/g, (_, n) => {
      const no = Number(n);
      const ans = userAns[`${p.id}_${no}`];
      const posPill = posMap[no] ? `<sup style="font-size:10px;color:var(--pri);margin-left:2px;">${App.esc(posMap[no])}</sup>` : '';
      const word = ans ? `${ans}) ${wb[ans] || ''} ×` : `(${no})`;
      return `<span class="cloze-slot ${clozeActiveNo===no?'active':''}" title="${ans ? '点击清空或切换' : '点击选中空槽'}" onclick="Nexus.Views.Studios.setClozeNo(${no})">${App.esc(word)}${posPill}</span>`;
    });
    const wbCards = Object.keys(wb).sort().map(k => {
      const usedNo = usedMap[k];
      return `<div class="wb-card ${usedNo?'used':''}" onclick="Nexus.Views.Studios.pickClozeWord('${k}')"><span><b>${k})</b> ${App.esc(wb[k])}</span>${usedNo?`<span class="tag">#${usedNo}</span>`:''}</div>`;
    }).join('');
    const expList = submitted ? cqs.map(q => {
      const ok = userAns[`${p.id}_${q.no}`] === q.answer;
      return `<div class="exp-card" style="margin-bottom:8px;"><b>Q${q.no} ${ok?'✅':'❌'}</b> 答案：<b>${q.answer}) ${App.esc(q.answerText)}</b> <span class="tag">${App.esc(q.pos)}</span>
        <div class="exp-kv">${typeof q.explain==='object'?Object.entries(q.explain).map(([k,v])=>`<b>【${App.esc(k)}】</b>${App.esc(v)} `).join(''):''}</div></div>`;
    }).join('') : '';

    document.getElementById('content').innerHTML = `
      <div class="split-studio">
        <div class="pane passage-text dict-zone">${passageHtml.split('\n').map(x=>`<p>${x}</p>`).join('')}</div>
        <div class="pane"><div class="wb-grid">${wbCards}</div>${expList || '<div style="color:var(--txt-muted);font-size:13px;">点击左侧空槽号，再点击上方词卡自动填入预览语感。</div>'}</div>
      </div>`;
  }

  function getListeningPapers() {
    return getBank().filter(p => !p.listeningSharedWith);
  }

  function renderListening(opts) {
    const uniq = getListeningPapers();
    const cfg = Nexus.State.getModeConfig();
    if (opts && opts.filter && ['Section A', 'Section B', 'Section C'].includes(opts.filter)) {
      listenSec = opts.filter;
    }
    if (opts && opts.paperId) {
      let found = uniq.findIndex(x => x.id === opts.paperId);
      if (found < 0) {
        const ref = getBank().find(x => x.id === opts.paperId);
        if (ref && ref.listeningSharedWith) {
          found = uniq.findIndex(x => x.id === ref.listeningSharedWith);
        }
      }
      if (found >= 0) selPaperIdx = found;
    }
    const idx = Math.min(selPaperIdx, uniq.length - 1);
    const p = uniq[idx];
    const secOpts = (cfg.listenSections || []).map(s =>
      `<option value="${App.esc(s.k)}" ${listenSec === s.k ? 'selected' : ''}>${App.esc(s.label)}</option>`
    ).join('');
    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group">
        <b>🎧 听力精听冲刺台（去重${uniq.length}套）</b>
        <select onchange="Nexus.Views.Studios.setPaperIdx(this.value)">${uniq.map((x,i)=>`<option value="${i}" ${i===idx?'selected':''}>${App.esc(x.label)} ${App.esc(x.setLabel)}</option>`).join('')}</select>
        <select onchange="Nexus.Views.Studios.setListenSec(this.value)">
          <option value="all" ${listenSec==='all'?'selected':''}>整套 25 题</option>
          ${secOpts}
        </select>
      </div>
      <div class="topbar-group"><button class="btn pri" onclick="Nexus.Views.Studios.submitListening()">交卷精解</button></div>`;
    Nexus.Audio.renderDock(p);
    const lqs = p.questions.filter(q => q.part === 'listening' && (listenSec === 'all' || q.section === listenSec));
    let locCard = '';
    if (submitted) {
      const locItems = lqs.filter(q => q.explain && typeof q.explain === 'object' && q.explain['定位'] && String(q.explain['定位']).trim());
      if (locItems.length) {
        locCard = `<details class="card" style="margin-bottom:12px;">
          <summary style="cursor:pointer;font-weight:700;color:var(--pri);">📖 本套听力高频定位句速览（${locItems.length} 条）</summary>
          <div style="margin-top:10px;display:flex;flex-direction:column;gap:8px;">
            ${locItems.map(q => `<div class="exp-kv"><b>Q${q.no}：</b>${App.esc(q.explain['定位'])}</div>`).join('')}
          </div>
        </details>`;
      }
    }
    document.getElementById('content').innerHTML = `${locCard}<div class="card dict-zone">${lqs.map(q => renderObjBlock(p, q, true)).join('')}</div>`;
  }

  function analyzeEssay(text) {
    const words = text.trim() ? text.trim().split(/\s+/) : [];
    const wc = words.length;
    const paras = text.split(/\n+/).filter(x => x.trim()).length;
    const sentCount = Math.max(1, (text.match(/[.!?]+/g) || []).length);
    const avgSent = wc ? Math.round(wc / sentCount) : 0;
    const connectors = (text.match(/\b(however|therefore|moreover|furthermore|consequently|nevertheless|additionally|firstly|secondly|finally|in conclusion|from my perspective|on the other hand)\b/gi) || []).length;
    const dict = window.CET4_DICT || {};
    const acad = words.filter(w => {
      const clean = w.toLowerCase().replace(/[^a-z]/g, '');
      return clean.length >= 6 && Boolean(dict[clean]);
    }).length;
    return { wc, paras, avgSent, connectors, acad };
  }

  function formatCritiqueCard(res) {
    if (!res) return '<div class="exp-card">暂无批改结果。</div>';
    if (typeof res === 'string') return `<div class="ai-critique-card exp-card">${App.esc(res)}</div>`;
    if (res.html) return `<div class="ai-critique-card">${res.html}</div>`;
    const strengths = Array.isArray(res.strengths) ? res.strengths : [];
    const list = Array.isArray(res.improvements) ? res.improvements : (Array.isArray(res.checklist) ? res.checklist : []);
    const upgraded = Array.isArray(res.upgraded) ? res.upgraded : (Array.isArray(res.suggestions) ? res.suggestions : []);
    return `
      <div class="ai-critique-card exp-card" style="border-left-color:var(--pri);margin-bottom:12px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
          <b>🤖 ${App.esc(res.title || 'AI / 规则精批报告')}</b>
          <div style="display:flex;gap:6px;align-items:center;">
            ${res.score !== undefined ? `<span class="tag">预估 ${App.esc(String(res.score))} / 15</span>` : ''}
            <span class="tag">${App.esc(res.mode || '离线规则')}</span>
          </div>
        </div>
        ${res.summary ? `<div style="margin-bottom:8px;">${App.esc(res.summary)}</div>` : ''}
        ${strengths.length ? `<div class="exp-kv"><b>【亮点】</b>${strengths.map(s => `<div>• ${App.esc(s)}</div>`).join('')}</div>` : ''}
        ${list.length ? `<div class="exp-kv"><b>【修改清单】</b>${list.map(s => `<div>• ${App.esc(s)}</div>`).join('')}</div>` : ''}
        ${upgraded.length ? `<div class="exp-kv"><b>【升级表达】</b>${upgraded.map(s => `<div>• ${App.esc(s)}</div>`).join('')}</div>` : ''}
        <div style="margin-top:8px;text-align:right;">
          <button class="btn sm" onclick="Nexus.AITutor && Nexus.AITutor.openSettings && Nexus.AITutor.openSettings()">⚙️ 配置 AI 接口</button>
        </div>
      </div>`;
  }

  function renderWriting(opts) {
    applyPaperOpts(opts);
    const bank = getBank();
    const p = bank[selPaperIdx];
    const dKey = `w_${p.id}`;
    const st = Nexus.State.get();
    const cfg = Nexus.State.getModeConfig();
    const [wMin, wMax] = cfg.writingRange || [120, 180];
    const draft = st.drafts[dKey] || '';
    const stat = analyzeEssay(draft);
    const wcColor = stat.wc < wMin ? 'var(--warn)' : stat.wc <= wMax ? 'var(--ok)' : 'var(--pri)';

    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group">
        <b>✍️ 写作实战工作台</b>
        <select onchange="Nexus.Views.Studios.setPaperIdx(this.value)">${bank.map((x,i)=>`<option value="${i}" ${i===selPaperIdx?'selected':''}>${App.esc(x.label)} ${App.esc(x.setLabel)}</option>`).join('')}</select>
        <span>词数：<b id="wc-num" style="color:${wcColor}">${stat.wc}</b> (${wMin}–${wMax}) · 段落：<b id="wc-para">${stat.paras}</b> · 均句长：<b id="wc-avg">${stat.avgSent}</b> · 逻辑词：<b id="wc-conn">${stat.connectors}</b> · 高级词：<b id="wc-acad">${stat.acad}</b></span>
      </div>
      <div class="topbar-group">
        ${zenFontBtns()}
        <span class="timer-badge" id="timer-val">30:00</span>
        <button class="btn sm" onclick="App.startTimer(30)">计时</button>
        <button class="btn sm" onclick="window.print()">🖨️ 打印/导出PDF</button>
        <button class="btn sm" onclick="Nexus.Views.Studios.runAICritique('writing')">🤖 AI / 规则精批</button>
        <button class="btn pri" onclick="Nexus.Views.Studios.revealSubjective()">对照范文</button>
      </div>`;
    document.getElementById('audio-dock').innerHTML = '';

    const w = p.writing;
    const outlineHtml = Array.isArray(w.outline) ? w.outline.map(o => `<div class="exp-kv"><b>段${o.no}：</b>${App.esc(o.text)}</div>`).join('') : App.esc(w.outline || '');
    document.getElementById('content').innerHTML = `
      <div class="split-studio">
        <div class="pane">
          <div class="card-title">题目要求</div>
          <p style="font-style:italic;">${App.esc(w.directions)}</p>
          <textarea class="studio-editor" placeholder="在此输入你的英文作文（自动保存草稿并实时统计词数与逻辑连接词）..." oninput="Nexus.Views.Studios.saveWritingDraft('${dKey}',this.value)">${App.esc(draft)}</textarea>
        </div>
        <div class="pane">
          <div id="ai-critique-box">${aiCritiqueHtml}</div>
          ${submitted ? `
            <div class="card-title">高分范文与结构拆解</div>
            <div class="passage-text dict-zone">${App.esc(w.model)}</div>
            <div class="exp-card"><div><b>【中文译文】</b>${App.esc(w.modelZh)}</div>${outlineHtml}</div>
            <div style="margin-top:10px;">自评打分 (0–15)：<input type="number" min="0" max="15" value="${st.selfScores[dKey]||11}" onchange="Nexus.Views.Studios.setSelfScore('${dKey}',this.value)"></div>
          ` : '<div style="color:var(--txt-muted);">完成写作后可点击右上角「🤖 AI / 规则精批」获取诊断，或点击「对照范文」查看高分范文、译文及段落提纲。</div>'}
        </div>
      </div>`;
  }

  function renderTranslation(opts) {
    applyPaperOpts(opts);
    const bank = getBank();
    const p = bank[selPaperIdx];
    const dKey = `t_${p.id}`;
    const st = Nexus.State.get();
    const draft = st.drafts[dKey] || '';
    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group">
        <b>🌐 段落翻译精研台</b>
        <select onchange="Nexus.Views.Studios.setPaperIdx(this.value)">${bank.map((x,i)=>`<option value="${i}" ${i===selPaperIdx?'selected':''}>${App.esc(x.label)} ${App.esc(x.setLabel)}</option>`).join('')}</select>
      </div>
      <div class="topbar-group">
        ${zenFontBtns()}
        <span class="timer-badge" id="timer-val">30:00</span>
        <button class="btn sm" onclick="App.startTimer(30)">计时</button>
        <button class="btn sm" onclick="window.print()">🖨️ 打印/导出PDF</button>
        <button class="btn sm" onclick="Nexus.Views.Studios.runAICritique('translation')">🤖 AI / 规则精批</button>
        <button class="btn pri" onclick="Nexus.Views.Studios.revealSubjective()">对照精讲</button>
      </div>`;
    document.getElementById('audio-dock').innerHTML = '';

    const tr = p.translation;
    const sents = (tr.sentences || []).map((s, i) => `
      <div class="exp-card" style="margin-bottom:8px;">
        ${s.zh ? `<div style="font-size:13px;color:var(--txt-muted);margin-bottom:4px;"><b>第 ${i+1} 句原文：</b>${App.esc(s.zh)}</div>` : ''}
        <div><b>第 ${i+1} 句译文：</b>${App.esc(s.target)} <button class="btn sm" onclick="Nexus.Views.Studios.speakTransSent(${i})">🔊</button></div>
        <div class="exp-kv"><b>【主干】</b>${App.esc(s.trunk)}</div>
        <div class="exp-kv"><b>【降级】</b>${App.esc(s.downgrade)}</div>
        <div class="exp-kv"><b>【语法】</b>${App.esc(s.grammar)}</div>
      </div>`).join('');

    document.getElementById('content').innerHTML = `
      <div class="split-studio">
        <div class="pane">
          <div class="card-title">中文原文</div>
          <p style="font-size:15.5px;line-height:1.8;text-indent:2em;">${App.esc(tr.source)}</p>
          <textarea class="studio-editor" placeholder="在此输入你的英文译文（自动保存草稿）..." oninput="Nexus.Views.Studios.saveTransDraft('${dKey}',this.value)">${App.esc(draft)}</textarea>
        </div>
        <div class="pane">
          <div id="ai-critique-box">${aiCritiqueHtml}</div>
          ${submitted ? `
            <div class="card-title">参考译文与逐句三阶精讲</div>
            <div class="passage-text dict-zone" style="margin-bottom:10px;">${App.esc(tr.reference)} <button class="btn sm" onclick="Nexus.Views.Studios.speakTransRef()">🔊 全文朗读</button></div>
            ${sents}
            <div style="margin-top:10px;">自评打分 (0–15)：<input type="number" min="0" max="15" value="${st.selfScores[dKey]||11}" onchange="Nexus.Views.Studios.setSelfScore('${dKey}',this.value)"></div>
          ` : '<div style="color:var(--txt-muted);">完成翻译后可点击右上角「🤖 AI / 规则精批」获取诊断，或点击「对照精讲」查看参考译文与主干/降级/语法逐句拆解。</div>'}
        </div>
      </div>`;
  }

  return {
    resetSession() { submitted = false; userAns = {}; aiCritiqueHtml = ''; },
    resetForMode() {
      selPaperIdx = 0;
      readingFilter = 'all';
      readingIdx = 0;
      matchKw = '';
      focusPara = '';
      clozeActiveNo = 26;
      listenSec = 'all';
      userAns = {};
      submitted = false;
      aiCritiqueHtml = '';
    },
    renderReading, renderMatching, renderCloze, renderListening, renderWriting, renderTranslation,
    setPaperIdx(i) { selPaperIdx = Number(i); submitted = false; userAns = {}; aiCritiqueHtml = ''; App.rerender(); },
    setReadingFilter(f) { readingFilter = f; readingIdx = 0; submitted = false; userAns = {}; renderReading(); },
    setReadingIdx(i) { readingIdx = Number(i); submitted = false; userAns = {}; renderReading(); },
    toggleBilingual() { showBilingual = !showBilingual; renderReading(); },
    setMatchKw(k) {
      matchKw = k;
      const box = document.getElementById('matching-passage-body');
      const bank = getBank();
      if (box && bank[selPaperIdx]) box.innerHTML = renderMatchingBody(bank[selPaperIdx]);
    },
    jumpPara(lbl) {
      focusPara = lbl;
      const box = document.getElementById('matching-passage-body');
      const bank = getBank();
      if (box && bank[selPaperIdx]) box.innerHTML = renderMatchingBody(bank[selPaperIdx]);
      const el = document.getElementById('mp_' + lbl);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    },
    locateReading(qNo) {
      const cur = getReadingList()[readingIdx];
      if (!cur) return;
      const q = cur.qs.find(x => x.no === qNo);
      if (!q) return;
      const expStr = typeof q.explain === 'object' ? Object.values(q.explain).join(' ') : String(q.explain || '');
      const m = expStr.match(/P(\d+)|第\s*(\d+)\s*段|Paragraph\s*(\d+)/i);
      const pIdx = m ? Number(m[1] || m[2] || m[3]) : 1;
      const pane = document.getElementById('reading-passage-pane');
      if (pane) pane.querySelectorAll('p').forEach(p => p.classList.remove('para-focus'));
      const el = document.getElementById(`rp_${pIdx}`);
      if (el) {
        el.classList.add('para-focus');
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    },
    checkListeningDictation(qNo) {
      const uniq = getListeningPapers();
      const p = uniq[Math.min(selPaperIdx, uniq.length - 1)];
      if (!p) return;
      const q = p.questions.find(x => x.part === 'listening' && x.no === qNo);
      const ref = (q && q.explain && typeof q.explain === 'object' && q.explain['定位']) || (q && q.stem) || '';
      const pad = document.getElementById('dictation-pad');
      if (pad && pad.style.display === 'none' && typeof Nexus.Audio.togglePad === 'function') {
        Nexus.Audio.togglePad();
      }
      if (typeof Nexus.Audio.checkDictation === 'function') {
        Nexus.Audio.checkDictation(ref);
      } else {
        App.toast('听写校对模块未加载');
      }
    },
    runAICritique(kind) {
      if (!Nexus.AITutor) { App.toast('AI 精批模块尚未加载'); return; }
      const p = getBank()[selPaperIdx];
      const st = Nexus.State.get();
      st.drafts = st.drafts || {};
      const dKey = kind === 'writing' ? `w_${p.id}` : `t_${p.id}`;
      const editor = document.querySelector('#content .studio-editor') || document.querySelector('.studio-editor');
      if (editor) {
        st.drafts[dKey] = editor.value;
        Nexus.State.save();
      }
      const draftText = st.drafts[dKey] || '';
      const box = document.getElementById('ai-critique-box');
      if (box) box.innerHTML = '<div class="exp-card">🤖 正在进行五维精批分析...</div>';
      const prom = kind === 'writing'
        ? Nexus.AITutor.gradeWriting(p.writing.directions, draftText, p.writing.model)
        : Nexus.AITutor.gradeTranslation(p.translation.source, draftText, p.translation.reference);
      Promise.resolve(prom).then(res => {
        aiCritiqueHtml = formatCritiqueCard(res);
        const curBox = document.getElementById('ai-critique-box');
        if (curBox) curBox.innerHTML = aiCritiqueHtml;
      }).catch(err => {
        aiCritiqueHtml = `<div class="exp-card">精批失败：${App.esc((err && err.message) || String(err))}</div>`;
        const curBox = document.getElementById('ai-critique-box');
        if (curBox) curBox.innerHTML = aiCritiqueHtml;
      });
    },
    speakTransSent(i) {
      const p = getBank()[selPaperIdx];
      const s = p && p.translation && p.translation.sentences && p.translation.sentences[i];
      if (s && s.target) Nexus.Dict.speak(s.target);
    },
    speakTransRef() {
      const p = getBank()[selPaperIdx];
      if (p && p.translation && p.translation.reference) Nexus.Dict.speak(p.translation.reference);
    },
    setClozeNo(n) {
      const p = getBank()[selPaperIdx];
      const key = `${p.id}_${n}`;
      if (userAns[key]) {
        delete userAns[key];
        clozeActiveNo = n;
        renderCloze();
        return;
      }
      clozeActiveNo = n;
      renderCloze();
    },
    pickClozeWord(letter) {
      const p = getBank()[selPaperIdx];
      userAns[`${p.id}_${clozeActiveNo}`] = letter;
      if (clozeActiveNo < 35) clozeActiveNo++;
      renderCloze();
    },
    setListenSec(s) { listenSec = s; submitted = false; renderListening(); },
    pick(key, val, el) {
      if (submitted) return;
      userAns[key] = val;
      document.querySelectorAll(`.opt-row[data-qkey="${key}"]`).forEach(row => {
        row.classList.toggle('selected', row.dataset.opt === val);
      });
    },
    pickSelect(key, val) {
      if (submitted) return;
      userAns[key] = val;
      const p = getBank()[selPaperIdx];
      const mqs = p.questions.filter(q => q.part === 'matching');
      const cnt = mqs.filter(q => userAns[`${p.id}_${q.no}`]).length;
      const t = document.getElementById('match-prog-txt');
      const b = document.getElementById('match-prog-bar');
      if (t) t.textContent = `${cnt} / ${mqs.length}`;
      if (b) b.style.width = `${mqs.length ? Math.round(cnt / mqs.length * 100) : 0}%`;
    },
    submitReading() {
      const cur = getReadingList()[readingIdx];
      gradeQuestions(cur.p, cur.qs);
      renderReading();
    },
    submitPaperPart(part) {
      const p = getBank()[selPaperIdx];
      gradeQuestions(p, p.questions.filter(q => q.part === part));
      App.rerender();
    },
    submitListening() {
      const uniq = getListeningPapers();
      const p = uniq[Math.min(selPaperIdx, uniq.length - 1)];
      const qs = p.questions.filter(q => q.part === 'listening' && (listenSec === 'all' || q.section === listenSec));
      gradeQuestions(p, qs);
      renderListening();
    },
    revealSubjective() { submitted = true; App.rerender(); },
    saveWritingDraft(k, v) {
      const st = Nexus.State.get(); st.drafts[k] = v; Nexus.State.save();
      const s = analyzeEssay(v);
      const [wMin, wMax] = (Nexus.State.getModeConfig().writingRange) || [120, 180];
      const e1 = document.getElementById('wc-num');
      if (e1) {
        e1.textContent = s.wc;
        e1.style.color = s.wc < wMin ? 'var(--warn)' : s.wc <= wMax ? 'var(--ok)' : 'var(--pri)';
      }
      const e2 = document.getElementById('wc-para'); if (e2) e2.textContent = s.paras;
      const e3 = document.getElementById('wc-conn'); if (e3) e3.textContent = s.connectors;
      const e4 = document.getElementById('wc-avg'); if (e4) e4.textContent = s.avgSent;
      const e5 = document.getElementById('wc-acad'); if (e5) e5.textContent = s.acad;
    },
    saveTransDraft(k, v) { const st = Nexus.State.get(); st.drafts[k] = v; Nexus.State.save(); },
    setSelfScore(k, v) { const st = Nexus.State.get(); st.selfScores[k] = Number(v); Nexus.State.save(); App.toast('已计入动态估分'); }
  };
})();
