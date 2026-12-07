window.Nexus = window.Nexus || {};
Nexus.Views = Nexus.Views || {};

Nexus.Views.Mock = (function () {
  const LABELS = ['A','B','C','D'];
  let paperIdx = 0;
  let part = 'listening';
  let userAns = {};
  let flags = {};
  let submitted = false;
  let showSheet = false;

  function render(opts) {
    const bank = Nexus.State.getBank() || [];
    const cfg = Nexus.State.getModeConfig();
    const mockMins = Number(cfg.mockMins || 125);
    if (opts && opts.paperId) {
      const idx = bank.findIndex(x => x.id === opts.paperId);
      if (idx >= 0 && idx !== paperIdx) {
        paperIdx = idx;
        userAns = {};
        flags = {};
        submitted = false;
      }
    }
    if (opts && opts.part) {
      part = opts.part;
    }
    if (paperIdx >= bank.length) paperIdx = 0;
    const p = bank[paperIdx];
    const parts = [
      ['writing', 'Part I 写作'], ['listening', 'Part II 听力'], ['cloze', 'Part III 选词'],
      ['matching', 'Part III 匹配'], ['reading', 'Part III 精读'], ['translation', 'Part IV 翻译']
    ];
    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group">
        <b>⏱️ 全真考场模考</b>
        <span class="tag">${App.esc(cfg.short)} ${App.esc(cfg.name)}</span>
        <select onchange="Nexus.Views.Mock.setPaper(this.value)">${bank.map((x,i)=>`<option value="${i}" ${i===paperIdx?'selected':''}>${App.esc(x.label)} ${App.esc(x.setLabel)}</option>`).join('')}</select>
        ${parts.map(([k, lbl]) => `<button class="btn sm ${part===k?'pri':''}" onclick="Nexus.Views.Mock.setPart('${k}')">${lbl}</button>`).join('')}
      </div>
      <div class="topbar-group">
        <button class="btn sm" onclick="Nexus.Views.Mock.toggleSheet()">答题卡 (${Object.keys(userAns).length}/55)</button>
        <span class="timer-badge" id="timer-val">${mockMins}:00</span>
        <button class="btn sm" onclick="App.startTimer(${mockMins})">开始计时</button>
        <button class="btn pri" onclick="Nexus.Views.Mock.submit()">交卷出分</button>
      </div>`;

    if (part === 'listening') Nexus.Audio.renderDock(p);
    else document.getElementById('audio-dock').innerHTML = '';

    let body = '';
    if (part === 'writing') {
      const dKey = `w_${p.id}`;
      const draft = Nexus.State.get().drafts[dKey] || '';
      body = `<div class="card"><h3>Part I Writing</h3><p style="font-style:italic;">${App.esc(p.writing.directions)}</p>
        <textarea class="studio-editor" oninput="Nexus.Views.Studios.saveWritingDraft('${dKey}',this.value)">${App.esc(draft)}</textarea>
        ${submitted ? `<div class="exp-card" style="margin-top:10px;"><b>【高分范文】</b>${App.esc(p.writing.model)}</div>` : ''}</div>`;
    } else if (part === 'translation') {
      const dKey = `t_${p.id}`;
      const draft = Nexus.State.get().drafts[dKey] || '';
      body = `<div class="card"><h3>Part IV Translation</h3><p style="font-size:15.5px;line-height:1.8;">${App.esc(p.translation.source)}</p>
        <textarea class="studio-editor" oninput="Nexus.Views.Studios.saveTransDraft('${dKey}',this.value)">${App.esc(draft)}</textarea>
        ${submitted ? `<div class="exp-card" style="margin-top:10px;"><b>【参考译文】</b>${App.esc(p.translation.reference)}</div>` : ''}</div>`;
    } else if (part === 'listening') {
      const qs = p.questions.filter(q => q.part === 'listening');
      body = `<div class="card">${qs.map(q => renderMockObjQ(p, q, true)).join('')}</div>`;
    } else if (part === 'cloze') {
      const wb = Object.entries(p.cloze.wordBank).sort().map(([k, v]) => `<div><b>${k})</b> ${App.esc(v)}</div>`).join('');
      const qs = p.questions.filter(q => q.part === 'cloze').map(q => {
        const key = `${p.id}_${q.no}`;
        const opts = Object.keys(p.cloze.wordBank).sort().map(L => `<option value="${L}" ${userAns[key]===L?'selected':''}>${L}) ${p.cloze.wordBank[L]}</option>`).join('');
        return `<div class="q-item" id="mock-q-${q.no}"><b>Q${q.no}.</b> <select onchange="Nexus.Views.Mock.pick('${key}',this.value)"><option value="">--选词--</option>${opts}</select> <button class="btn sm" onclick="Nexus.Views.Mock.toggleFlag('${key}')">${flags[key]?'🚩':'⚑'}</button>${submitted?` <span class="tag">答案: ${q.answer}</span>`:''}</div>`;
      }).join('');
      body = `<div class="split-studio"><div class="pane passage-text dict-zone">${App.esc(p.cloze.passage)}</div><div class="pane"><div class="wb-grid">${wb}</div>${qs}</div></div>`;
    } else if (part === 'matching') {
      const paras = p.matching.paragraphs.map(pr => `<p><span class="para-chip">${App.esc(pr.label)}</span>${App.esc(pr.text)}</p>`).join('');
      const qs = p.questions.filter(q => q.part === 'matching').map(q => {
        const key = `${p.id}_${q.no}`;
        const opts = p.matching.paragraphs.map(pr => `<option value="${pr.label}" ${userAns[key]===pr.label?'selected':''}>${pr.label}</option>`).join('');
        return `<div class="q-item" id="mock-q-${q.no}"><div class="q-head"><span class="q-no">${q.no}.</span><span>${App.esc(q.stem)}</span><button class="btn sm" onclick="Nexus.Views.Mock.toggleFlag('${key}')">${flags[key]?'🚩':'⚑'}</button></div><select onchange="Nexus.Views.Mock.pick('${key}',this.value)"><option value="">--选段--</option>${opts}</select>${submitted?` <span class="tag">答案: ${q.answer}</span>`:''}</div>`;
      }).join('');
      body = `<div class="split-studio"><div class="pane passage-text dict-zone"><h3>${App.esc(p.matching.title)}</h3>${paras}</div><div class="pane">${qs}</div></div>`;
    } else {
      const r1 = p.questions.filter(q => q.part === 'reading' && q.no <= 50).map(q => renderMockObjQ(p, q, false)).join('');
      const r2 = p.questions.filter(q => q.part === 'reading' && q.no >= 51).map(q => renderMockObjQ(p, q, false)).join('');
      body = `<div class="card"><h4>Passage One</h4><div class="passage-text dict-zone">${p.readingPassages[0].paragraphs.map(x=>`<p>${App.esc(x)}</p>`).join('')}</div>${r1}</div>
        <div class="card"><h4>Passage Two</h4><div class="passage-text dict-zone">${p.readingPassages[1].paragraphs.map(x=>`<p>${App.esc(x)}</p>`).join('')}</div>${r2}</div>`;
    }

    const sheetHtml = showSheet ? `<div class="card" style="margin-bottom:12px;"><div class="card-title"><span>📋 55题答题卡</span><button class="btn sm" onclick="Nexus.Views.Mock.toggleSheet()">收起</button></div>
      <div style="display:flex;flex-wrap:wrap;gap:6px;">${p.questions.map(q => {
        const key = `${p.id}_${q.no}`;
        const ans = userAns[key];
        let bg = ans ? 'var(--pri-soft)' : 'var(--bg-soft)';
        if (submitted) bg = ans === q.answer ? 'var(--ok-soft)' : 'var(--err-soft)';
        const flagged = flags[key];
        return `<span onclick="Nexus.Views.Mock.jumpToQ('${q.part}', ${q.no})" style="cursor:pointer;width:32px;height:28px;display:grid;place-items:center;border-radius:6px;border:1px solid ${flagged?'var(--warn, #f59e0b)':'var(--bd)'};background:${bg};font-size:12px;font-weight:700;" title="点击跳转至第${q.no}题">${q.no}${flagged?'🚩':''}</span>`;
      }).join('')}</div></div>` : '';

    document.getElementById('content').innerHTML = sheetHtml + body;
  }

  function renderMockObjQ(p, q, hideStem) {
    const key = `${p.id}_${q.no}`;
    const opts = (q.options || []).map((o, i) => {
      const L = LABELS[i];
      let cls = 'opt-row';
      if (!submitted && userAns[key] === L) cls += ' selected';
      if (submitted) {
        if (L === q.answer) cls += ' correct';
        else if (userAns[key] === L) cls += ' wrong';
      }
      return `<div class="${cls}" data-qkey="${key}" data-opt="${L}" onclick="Nexus.Views.Mock.pick('${key}','${L}',this)"><b>${L})</b><div>${App.esc(o)}</div></div>`;
    }).join('');
    const flagged = flags[key];
    return `<div class="q-item" id="mock-q-${q.no}"><div class="q-head"><span class="q-no">${q.no}.</span><span>${hideStem && !submitted ? '（请听录音作答）' : App.esc(q.stem || '')}</span><button class="btn sm" onclick="Nexus.Views.Mock.toggleFlag('${key}')">${flagged?'🚩':'⚑'}</button></div>${opts}${submitted?`<div class="exp-card">标准答案：<b>${q.answer}</b></div>`:''}</div>`;
  }

  return {
    render,
    resetForMode() {
      paperIdx = 0;
      part = 'listening';
      userAns = {};
      flags = {};
      submitted = false;
      showSheet = false;
    },
    setPaper(i) {
      if (typeof App.stopTimer === 'function') App.stopTimer();
      if (Nexus.Audio && typeof Nexus.Audio.stop === 'function') Nexus.Audio.stop();
      paperIdx = Number(i);
      userAns = {};
      flags = {};
      submitted = false;
      render();
    },
    setPart(k) { part = k; render(); },
    toggleSheet() { showSheet = !showSheet; render(); },
    toggleFlag(key) { flags[key] = !flags[key]; render(); },
    jumpToQ(qPart, qNo) {
      part = qPart;
      render();
      setTimeout(() => {
        const el = document.getElementById(`mock-q-${qNo}`);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 30);
    },
    pick(key, val, el) {
      if (submitted) return;
      userAns[key] = val;
      if (el) {
        document.querySelectorAll(`.opt-row[data-qkey="${key}"]`).forEach(r => r.classList.toggle('selected', r.dataset.opt === val));
      }
    },
    submit() {
      submitted = true;
      const bank = Nexus.State.getBank() || [];
      const cfg = Nexus.State.getModeConfig();
      const p = bank[Math.min(paperIdx, bank.length - 1)];
      let ok = 0, answeredCount = 0, lOk = 0, lTot = 0, rOk = 0, rTot = 0;
      p.questions.forEach(q => {
        const key = `${p.id}_${q.no}`;
        const isOk = userAns[key] === q.answer;
        if (q.part === 'listening') { lTot++; if (isOk) lOk++; }
        else { rTot++; if (isOk) rOk++; }
        if (userAns[key]) {
          answeredCount++;
          if (isOk) ok++;
          Nexus.State.recordAnswer(p, q, userAns[key]);
        }
      });
      const lScore = Math.round(71 + (lOk / Math.max(1, lTot)) * 177.5);
      const rScore = Math.round(71 + (rOk / Math.max(1, rTot)) * 177.5);
      const wtScore = 142;
      const total710 = lScore + rScore + wtScore;
      if (typeof Nexus.State.recordMock === 'function') {
        Nexus.State.recordMock({
          pid: p.id,
          label: `${p.label} ${p.setLabel}`,
          score710: total710,
          objOk: ok,
          answered: answeredCount || 1,
          listening: lScore,
          reading: rScore,
          wt: wtScore
        });
      }
      Nexus.State.save();
      const badge = total710 >= 600 ? '🔥 600+ 冲刺高分' : total710 >= 550 ? '🌟 550+ 优秀' : total710 >= 425 ? '✅ 425+ 过线' : '⚠️ 暂未过线';
      App.showModal(`
        <div class="card-title"><span>🏆 710分制模考战绩报告 · <span class="tag">${App.esc(cfg.short)} ${App.esc(cfg.name)}</span> ${App.esc(p.label)} ${App.esc(p.setLabel)}</span><button class="btn sm" onclick="App.closeModal()">关闭</button></div>
        <div style="display:flex;align-items:baseline;gap:12px;margin:8px 0;">
          <span style="font-size:38px;font-weight:800;color:var(--pri);">${total710} <small style="font-size:15px;color:var(--txt-muted);">/ 710</small></span>
          <span class="tag">${badge}</span>
        </div>
        <div class="grid-3" style="gap:8px;margin:10px 0;">
          <div class="card" style="margin:0;padding:10px;"><div style="font-size:12px;color:var(--txt-muted);">听力 (248.5)</div><b>${lScore}</b> <small>(${lOk}/${lTot})</small></div>
          <div class="card" style="margin:0;padding:10px;"><div style="font-size:12px;color:var(--txt-muted);">阅读 (248.5)</div><b>${rScore}</b> <small>(${rOk}/${rTot})</small></div>
          <div class="card" style="margin:0;padding:10px;"><div style="font-size:12px;color:var(--txt-muted);">写译估分 (213)</div><b>${wtScore}</b></div>
        </div>
        <p style="font-size:13px;color:var(--txt-muted);">客观题答对 ${ok} / 55 题。所有错题已自动加入「智能错题本」，现在可以切换到各 Part 复盘解析。</p>`);
      render();
    }
  };
})();
