window.Nexus = window.Nexus || {};
Nexus.Views = Nexus.Views || {};

Nexus.Views.Review = (function () {
  const LABELS = ['A','B','C','D'];
  let vocabIdx = 0;
  let vocabFlipped = false;
  let drillMode = false;
  let drillIdx = 0;
  let drillPicked = '';
  let wrongPartFilter = 'all';
  let wrongDueOnly = false;

  function findFullQuestion(pid, no) {
    const bank = Nexus.State.getBank() || [];
    const p = bank.find(x => x.id === pid);
    if (!p) return null;
    const q = (p.questions || []).find(x => x.no === no);
    return q ? { p, q } : null;
  }

  function renderWrongBook() {
    const st = Nexus.State.get();
    const cfg = Nexus.State.getModeConfig();
    const today = Nexus.State.today();
    const allItems = Object.entries(st.wrongBook);
    const items = allItems.filter(([, w]) => {
      if (wrongPartFilter !== 'all' && w.part !== wrongPartFilter) return false;
      if (wrongDueOnly && w.due && w.due > today) return false;
      return true;
    });
    const partChips = [
      ['all', '全部'],
      ['listening', '听力'],
      ['cloze', '选词'],
      ['matching', '匹配'],
      ['reading', '精读']
    ];
    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group"><b>🔥 智能错题本（SM-2 记忆调度）</b><span class="tag">${App.esc(cfg.short)} ${App.esc(cfg.name)}</span><span class="tag">${items.length}${items.length !== allItems.length ? ' / ' + allItems.length : ''} 题</span></div>
      <div class="topbar-group">
        ${items.length ? `<button class="btn sm pri" onclick="Nexus.Views.Review.toggleDrill()">${drillMode ? '返回列表' : '🔥 开始实战重刷'}</button>` : ''}
        <button class="btn sm" onclick="window.print()">🖨️ 打印/导出PDF</button>
        <button class="btn sm" onclick="if(confirm('清空错题本？')){Nexus.State.get().wrongBook={};Nexus.State.save();Nexus.Views.Review.renderWrongBook();}">清空</button>
      </div>
      <div class="topbar-group" style="width:100%;padding-top:6px;border-top:1px dashed var(--bd);">
        ${partChips.map(([k, label]) => `<button class="btn sm ${wrongPartFilter === k ? 'pri' : ''}" onclick="Nexus.Views.Review.setWrongFilter('${k}')">${label}</button>`).join('')}
        <button class="btn sm ${wrongDueOnly ? 'ok' : ''}" onclick="Nexus.Views.Review.toggleWrongDue()" style="margin-left:auto;">${wrongDueOnly ? '✓ 仅看今日到期' : '📅 仅看今日到期'}</button>
      </div>`;
    document.getElementById('audio-dock').innerHTML = '';

    if (!allItems.length) {
      drillMode = false;
      document.getElementById('content').innerHTML = '<div class="card">暂无错题记录，去专项训练或闪电战刷几组吧！</div>';
      return;
    }
    if (!items.length) {
      drillMode = false;
      document.getElementById('content').innerHTML = `<div class="card">当前筛选条件下暂无错题（错题本共 ${allItems.length} 题，可点击「全部」或关闭「仅看今日到期」查看）。</div>`;
      return;
    }

    if (drillMode) {
      if (drillIdx >= items.length) drillIdx = 0;
      const [k, w] = items[drillIdx];
      const found = findFullQuestion(w.pid, w.no);
      const p = found ? found.p : null;
      const q = found ? found.q : null;
      const opts = q && q.options ? q.options : [];
      const answered = Boolean(drillPicked);
      const isOk = answered && drillPicked === w.answer;
      const expHtml = q && typeof q.explain === 'object'
        ? Object.entries(q.explain).filter(([, v]) => v !== null && v !== undefined && String(v).trim() !== '').map(([ek, ev]) => `<div class="exp-kv"><b>【${App.esc(ek)}】</b>${App.esc(ev)}</div>`).join('')
        : App.esc((q && q.explain) || '');

      let passageHtml = '';
      if (p && q) {
        if (q.part === 'reading' && p.readingPassages) {
          const passIdx = q.no <= 50 ? 0 : 1;
          const rp = p.readingPassages[passIdx];
          if (rp && Array.isArray(rp.paragraphs)) {
            passageHtml = rp.paragraphs.map((pr, i) => `<p><span class="para-chip">P${i + 1}</span>${App.esc(pr)}</p>`).join('');
          }
        } else if (q.part === 'cloze' && p.cloze && p.cloze.passage) {
          passageHtml = p.cloze.passage.split('\n').map(x => `<p>${App.esc(x)}</p>`).join('');
        } else if (q.part === 'matching' && p.matching && Array.isArray(p.matching.paragraphs)) {
          const titleHtml = p.matching.title ? `<h4 style="margin:0 0 8px;">${App.esc(p.matching.title)}</h4>` : '';
          passageHtml = titleHtml + p.matching.paragraphs.map(pr => `<p><span class="para-chip">${App.esc(pr.label)}</span>${App.esc(pr.text)}</p>`).join('');
        }
      }

      document.getElementById('content').innerHTML = `
        <div class="card" style="max-width:780px;margin:0 auto;">
          <div class="card-title"><span>🔥 实战重刷 ${drillIdx + 1} / ${items.length} · ${App.esc(w.label)} Q${w.no}</span><span class="tag">${App.esc(w.subType)}</span></div>
          ${passageHtml ? `<details style="margin-bottom:12px;">
            <summary style="cursor:pointer;font-size:13px;font-weight:600;color:var(--pri);">📖 展开原题文章</summary>
            <div class="passage-text dict-zone" style="margin-top:8px;max-height:320px;overflow-y:auto;padding:12px;background:var(--bg-soft);border-radius:8px;font-size:13.5px;line-height:1.75;">${passageHtml}</div>
          </details>` : ''}
          <div class="passage-text" style="background:var(--bg-soft);padding:14px;border-radius:10px;margin-bottom:14px;">${App.esc((q && q.stem) || w.stem)}</div>
          ${opts.length ? opts.map((o, i) => {
            const L = LABELS[i];
            let cls = 'opt-row';
            if (answered) {
              if (L === w.answer) cls += ' correct';
              else if (L === drillPicked) cls += ' wrong';
            }
            return `<div class="${cls}" onclick="Nexus.Views.Review.pickDrill('${L}')"><b>${L})</b><span>${App.esc(o)}</span></div>`;
          }).join('') : `<div style="margin-bottom:10px;color:var(--txt-muted);">原题无四选一选项，请回忆答案后核对：<b>${answered ? App.esc(w.answer) : '???'}</b> ${!answered ? `<button class="btn sm pri" data-answer="${App.esc(w.answer)}" onclick="Nexus.Views.Review.pickDrill(this.dataset.answer)">核对答案</button>` : ''}</div>`}
          ${answered ? `
            <div class="exp-card" style="margin-top:12px;">
              <div><b>${isOk ? '✅ 重刷正确！' : '❌ 仍需巩固'}</b> · 标准答案：<b>${App.esc(w.answer)}</b></div>
              ${expHtml}
              <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;align-items:center;justify-content:space-between;">
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  <button class="btn sm" data-wrong-key="${App.esc(k)}" onclick="Nexus.Views.Review.gradeWrong(this.dataset.wrongKey,0)">重来</button>
                  <button class="btn sm" data-wrong-key="${App.esc(k)}" onclick="Nexus.Views.Review.gradeWrong(this.dataset.wrongKey,1)">困难</button>
                  <button class="btn sm pri" data-wrong-key="${App.esc(k)}" onclick="Nexus.Views.Review.gradeWrong(this.dataset.wrongKey,2)">良好</button>
                  <button class="btn sm ok" data-wrong-key="${App.esc(k)}" onclick="Nexus.Views.Review.gradeWrong(this.dataset.wrongKey,3)">简单</button>
                </div>
                <button class="btn pri" onclick="Nexus.Views.Review.nextDrill()">下一题 →</button>
              </div>
            </div>` : ''}
        </div>`;
      return;
    }
    document.getElementById('content').innerHTML = items.map(([k, w]) => `
      <div class="card">
        <div class="card-title">
          <span>${App.esc(w.label)} · Q${w.no} <span class="tag">${App.esc(w.subType)}</span></span>
          <span style="font-size:12px;color:var(--txt-muted);">下次复习：${App.esc(w.due || '今日')}</span>
        </div>
        <div style="margin-bottom:8px;">${App.esc(w.stem)}</div>
        <div class="exp-card">你的选择：<b>${App.esc(w.userAns)}</b> | 标准答案：<b>${App.esc(w.answer)}</b></div>
        <div style="margin-top:10px;display:flex;gap:6px;flex-wrap:wrap;">
          <button class="btn sm" data-wrong-key="${App.esc(k)}" onclick="Nexus.Views.Review.gradeWrong(this.dataset.wrongKey,0)">重来 (1天)</button>
          <button class="btn sm" data-wrong-key="${App.esc(k)}" onclick="Nexus.Views.Review.gradeWrong(this.dataset.wrongKey,1)">困难</button>
          <button class="btn sm pri" data-wrong-key="${App.esc(k)}" onclick="Nexus.Views.Review.gradeWrong(this.dataset.wrongKey,2)">良好</button>
          <button class="btn sm ok" data-wrong-key="${App.esc(k)}" onclick="Nexus.Views.Review.removeWrong(this.dataset.wrongKey)">✓ 已彻底掌握</button>
        </div>
      </div>`).join('');
  }

  function renderVocab() {
    const st = Nexus.State.get();
    const cfg = Nexus.State.getModeConfig();
    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group"><b>📚 3D 生词闪卡（${st.vocab.length} 词）</b><span class="tag">${App.esc(cfg.short)} ${App.esc(cfg.name)}</span></div>
      <div class="topbar-group">
        <button class="btn sm pri" onclick="Nexus.Views.Review.importTop20Vocab()">📦 一键导入高频核心词(前20词)</button>
        <button class="btn sm" onclick="Nexus.Views.Review.exportCSV()">导出 CSV</button>
      </div>`;
    document.getElementById('audio-dock').innerHTML = '';

    if (!st.vocab.length) {
      document.getElementById('content').innerHTML = '<div class="card">在阅读或选词原文中划词选中任意英文单词，点击「+ 生词本」即可收录到这里进行 3D 翻卡抽背。</div>';
      return;
    }
    if (vocabIdx >= st.vocab.length) vocabIdx = 0;
    const v = st.vocab[vocabIdx];
    document.getElementById('content').innerHTML = `
      <div class="flashcard-3d ${vocabFlipped ? 'flipped' : ''}" onclick="Nexus.Views.Review.flipVocab()">
        <div class="flashcard-inner">
          <div class="flashcard-face">
            <div style="font-size:32px;font-weight:800;font-family:Georgia,serif;">${App.esc(v.word)}</div>
            <div style="margin-top:10px;font-size:12px;color:var(--txt-muted);">点击卡片翻转查看释义 · <button class="btn sm" onclick="event.stopPropagation();Nexus.Views.Review.speakVocab()">🔊 发音</button></div>
          </div>
          <div class="flashcard-face flashcard-back">
            <div style="font-size:18px;font-weight:700;margin-bottom:8px;">${App.esc(v.mean || '暂无释义')}</div>
            <div style="font-size:12px;color:var(--txt-muted);">考频：${v.freq || 0} · 来源：${App.esc(v.source)}</div>
          </div>
        </div>
      </div>
      <div style="text-align:center;display:flex;justify-content:center;gap:10px;flex-wrap:wrap;">
        <button class="btn" onclick="Nexus.Views.Review.stepVocab(-1)">← 上一个</button>
        <button class="btn sm" onclick="Nexus.Views.Review.gradeVocab(0)">重来</button>
        <button class="btn sm" onclick="Nexus.Views.Review.gradeVocab(1)">困难</button>
        <button class="btn sm pri" onclick="Nexus.Views.Review.gradeVocab(2)">良好</button>
        <button class="btn sm ok" onclick="Nexus.Views.Review.gradeVocab(3)">简单</button>
        <button class="btn sm" onclick="Nexus.Views.Review.removeVocab()">🗑️ 移除</button>
        <button class="btn pri" onclick="Nexus.Views.Review.stepVocab(1)">下一个 →</button>
      </div>`;
  }

  return {
    renderWrongBook,
    renderVocab,
    resetForMode() {
      vocabIdx = 0;
      vocabFlipped = false;
      drillMode = false;
      drillIdx = 0;
      drillPicked = '';
      wrongPartFilter = 'all';
      wrongDueOnly = false;
    },
    onKey(e) {
      if (drillMode && document.getElementById('content')) {
        const idxMap = { '1': 'A', '2': 'B', '3': 'C', '4': 'D', a: 'A', b: 'B', c: 'C', d: 'D', A: 'A', B: 'B', C: 'C', D: 'D' };
        if (idxMap[e.key] && !drillPicked) {
          e.preventDefault();
          this.pickDrill(idxMap[e.key]);
        } else if (e.key === 'ArrowRight' && drillPicked) {
          e.preventDefault();
          this.nextDrill();
        }
      } else if (document.querySelector('.flashcard-3d')) {
        if (e.key === 'ArrowLeft') { e.preventDefault(); this.stepVocab(-1); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); this.stepVocab(1); }
      }
    },
    toggleDrill() { drillMode = !drillMode; drillIdx = 0; drillPicked = ''; renderWrongBook(); },
    setWrongFilter(part) { wrongPartFilter = part || 'all'; drillIdx = 0; drillPicked = ''; renderWrongBook(); },
    toggleWrongDue() { wrongDueOnly = !wrongDueOnly; drillIdx = 0; drillPicked = ''; renderWrongBook(); },
    importTop20Vocab() {
      const top = (Nexus.State.getTopVocab() || []).slice(0, 20);
      if (!top.length) {
        App.toast('当前级别暂无高频核心词数据');
        return;
      }
      let added = 0;
      top.forEach(v => {
        if (Nexus.Dict && typeof Nexus.Dict.addWordDirect === 'function') {
          const ok = Nexus.Dict.addWordDirect({
            word: v.word || '',
            mean: v.mean || v.zh || '',
            freq: v.freq || v.count || 0,
            source: '高频核心词TOP20'
          });
          if (ok) added++;
        }
      });
      App.toast(`📦 已导入 ${added} 个高频核心词（共扫描前 ${top.length} 词）`);
      renderVocab();
    },
    pickDrill(opt) { if (!drillPicked) { drillPicked = opt; renderWrongBook(); } },
    nextDrill() { drillIdx++; drillPicked = ''; renderWrongBook(); },
    gradeVocab(g) {
      const st = Nexus.State.get();
      if (!st.vocab.length) return;
      const v = st.vocab[vocabIdx % st.vocab.length];
      Nexus.State.sm2Review(v, g);
      Nexus.State.save();
      App.toast(`已安排下次复习：${v.due}`);
      this.stepVocab(1);
    },
    gradeWrong(k, g) {
      const st = Nexus.State.get();
      if (st.wrongBook[k]) {
        Nexus.State.sm2Review(st.wrongBook[k], g);
        Nexus.State.save();
        App.toast(`已安排下次复习：${st.wrongBook[k].due}`);
        renderWrongBook();
      }
    },
    removeWrong(k) {
      const st = Nexus.State.get();
      delete st.wrongBook[k];
      Nexus.State.save();
      App.toast('已移出错题本');
      renderWrongBook();
    },
    flipVocab() { vocabFlipped = !vocabFlipped; renderVocab(); },
    speakVocab() {
      const st = Nexus.State.get();
      if (!st.vocab.length) return;
      const v = st.vocab[vocabIdx % st.vocab.length];
      if (v && v.word) Nexus.Dict.speak(v.word);
    },
    removeVocab() {
      const st = Nexus.State.get();
      if (!st.vocab.length) return;
      const idx = vocabIdx % st.vocab.length;
      const [removed] = st.vocab.splice(idx, 1);
      if (vocabIdx >= st.vocab.length) vocabIdx = 0;
      vocabFlipped = false;
      Nexus.State.save();
      App.toast(`已移除生词：${removed ? removed.word : ''}`);
      renderVocab();
    },
    stepVocab(d) {
      const len = Nexus.State.get().vocab.length;
      if (!len) return;
      vocabIdx = (vocabIdx + d + len) % len;
      vocabFlipped = false;
      renderVocab();
    },
    exportCSV() {
      const st = Nexus.State.get();
      const csv = 'word,meaning,freq,source,date\n' + st.vocab.map(v => `"${v.word}","${(v.mean||'').replace(/"/g,'""')}",${v.freq||0},"${v.source}","${v.time}"`).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = `nexus_${Nexus.State.getMode()}_vocab.csv`;
      a.click();
    }
  };
})();
