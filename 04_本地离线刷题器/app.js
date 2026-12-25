(function () {
  'use strict';

  let currentView = 'dashboard';
  let currentOpts = null;
  let dictSource = '真题阅读';

  function esc(s) {
    return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  }

  function toast(msg) {
    const box = document.getElementById('toast-box');
    if (!box) return;
    while (box.children.length >= 2) {
      box.firstElementChild.remove();
    }
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }

  let timerId = null;
  let secLeft = 0;
  function startTimer(mins) {
    clearInterval(timerId);
    secLeft = mins * 60;
    const tick = () => {
      const el = document.getElementById('timer-val');
      if (el) {
        const m = String(Math.floor(secLeft / 60)).padStart(2, '0');
        const s = String(secLeft % 60).padStart(2, '0');
        el.textContent = `${m}:${s}`;
      }
      if (secLeft > 0) secLeft--;
    };
    tick();
    timerId = setInterval(tick, 1000);
  }
  function stopTimer() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
  }

  function getActiveViewModule() {
    const V = Nexus.Views || {};
    const map = {
      dashboard: V.Dashboard,
      sniper: V.Blitz,
      posblitz: V.Blitz,
      transforge: V.Blitz,
      traps: V.Blitz,
      reading: V.Studios,
      matching: V.Studios,
      cloze: V.Studios,
      listening: V.Studios,
      writing: V.Studios,
      translation: V.Studios,
      mock: V.Mock,
      wrongbook: V.Review,
      vocab: V.Review,
      vocabcamp: V.Review || V.Blitz
    };
    return map[currentView] || null;
  }

  function rerender(opts) {
    if (opts !== undefined) currentOpts = opts;
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === currentView));
    const V = Nexus.Views;
    const o = currentOpts;
    if (currentView === 'dashboard') V.Dashboard.render(o);
    else if (currentView === 'sniper') V.Blitz.renderSniper(o);
    else if (currentView === 'posblitz') V.Blitz.renderPosBlitz(o);
    else if (currentView === 'transforge') V.Blitz.renderTransForge(o);
    else if (currentView === 'traps') V.Blitz.renderTraps(o);
    else if (currentView === 'reading') V.Studios.renderReading(o);
    else if (currentView === 'matching') V.Studios.renderMatching(o);
    else if (currentView === 'cloze') V.Studios.renderCloze(o);
    else if (currentView === 'listening') V.Studios.renderListening(o);
    else if (currentView === 'writing') V.Studios.renderWriting(o);
    else if (currentView === 'translation') V.Studios.renderTranslation(o);
    else if (currentView === 'mock') V.Mock.render(o);
    else if (currentView === 'wrongbook') V.Review.renderWrongBook(o);
    else if (currentView === 'vocab') V.Review.renderVocab(o);
    else if (currentView === 'vocabcamp') {
      if (V.Review && V.Review.renderVocabCamp) V.Review.renderVocabCamp(o);
      else if (V.Blitz && V.Blitz.renderVocabCamp) V.Blitz.renderVocabCamp(o);
    }
  }

  // Command Palette (Ctrl+K)
  const VIEW_ITEMS = [
    { type: 'view', id: 'dashboard', title: '战备总览', sub: 'Dashboard · 710分预测与每日任务' },
    { type: 'view', id: 'mock', title: '全真限时模考', sub: 'Mock · 18套真题全真模考' },
    { type: 'view', id: 'sniper', title: '同义替换狙击', sub: 'Blitz · 高频同义替换特训' },
    { type: 'view', id: 'posblitz', title: '3秒词性槽闪电', sub: 'Blitz · 选词填空词性秒杀' },
    { type: 'view', id: 'transforge', title: '翻译主干锻造', sub: 'Blitz · 段落翻译句型锻造' },
    { type: 'view', id: 'traps', title: '干扰项排雷实验室', sub: 'Blitz · 六大干扰项陷阱识别' },
    { type: 'view', id: 'reading', title: '仔细阅读精研', sub: 'Studio · 36篇仔细阅读' },
    { type: 'view', id: 'matching', title: '长篇阅读匹配', sub: 'Studio · 18篇段落匹配' },
    { type: 'view', id: 'cloze', title: '选词填空词槽', sub: 'Studio · 18篇选词填空' },
    { type: 'view', id: 'listening', title: '听力精听冲刺', sub: 'Studio · 12套听力精听' },
    { type: 'view', id: 'writing', title: '写作实战台', sub: 'Studio · 18篇真题写作' },
    { type: 'view', id: 'translation', title: '段落翻译精研', sub: 'Studio · 18篇真题翻译' },
    { type: 'view', id: 'wrongbook', title: '智能错题本', sub: 'SM-2 · 错题间隔重复复习' },
    { type: 'view', id: 'vocab', title: '3D生词闪卡', sub: 'SM-2 · 生词本3D闪卡' },
    { type: 'view', id: 'vocabcamp', title: '真题高频300词', sub: 'VocabCamp · 高频词突击营' }
  ];

  function openCommandPalette() {
    App.showModal(`
      <div class="cmd-palette">
        <div class="cmd-head">
          <span>⌘K</span>
          <input id="cmd-input" class="cmd-input" type="text" placeholder="搜索模块、真题年份/套卷、或英文单词..." autocomplete="off">
          <button class="btn sm" onclick="App.closeModal()">Esc</button>
        </div>
        <div class="cmd-list" id="cmd-list"></div>
      </div>`);

    const inp = document.getElementById('cmd-input');
    const list = document.getElementById('cmd-list');
    let activeIdx = 0;
    let currentResults = [];

    const renderList = (q) => {
      const kw = (q || '').trim().toLowerCase();
      const res = [];

      VIEW_ITEMS.forEach(v => {
        if (!kw || v.title.toLowerCase().includes(kw) || v.sub.toLowerCase().includes(kw) || v.id.includes(kw)) {
          res.push({ kind: '模块', title: v.title, sub: v.sub, action: () => { App.closeModal(); App.go(v.id); } });
        }
      });

      const papers = (Nexus.State && Nexus.State.getBank) ? Nexus.State.getBank() : (window.CET4_STUDY_BANK || []);
      papers.forEach((p, idx) => {
        const lbl = `${p.label || ''} ${p.setLabel || ''}`.trim();
        if (!kw || lbl.toLowerCase().includes(kw) || (p.id && p.id.toLowerCase().includes(kw))) {
          res.push({
            kind: '真题',
            title: lbl || p.id,
            sub: '跳转至仔细阅读精研',
            action: () => { App.closeModal(); App.go('reading', { paperIdx: idx, paperId: p.id }); }
          });
        }
      });

      if (kw.length >= 2 && window.CET4_DICT) {
        let count = 0;
        for (const w in window.CET4_DICT) {
          if (w.startsWith(kw)) {
            const entry = window.CET4_DICT[w];
            res.push({
              kind: '词典',
              title: w,
              sub: `${entry.n ? `[考频${entry.n}] ` : ''}${entry.m || ''}`,
              action: () => {
                Nexus.Dict.addWordDirect({ word: w, mean: entry.m, freq: entry.n, source: '快速搜索' });
              }
            });
            if (++count >= 8) break;
          }
        }
      }

      currentResults = res.slice(0, 18);
      activeIdx = 0;
      list.innerHTML = currentResults.length
        ? currentResults.map((r, i) => `
            <div class="cmd-item ${i === 0 ? 'active' : ''}" data-idx="${i}">
              <span class="tag">${esc(r.kind)}</span>
              <div class="cmd-item-main">
                <div class="cmd-item-title">${esc(r.title)}</div>
                <div class="cmd-item-sub">${esc(r.sub)}</div>
              </div>
            </div>`).join('')
        : '<div class="muted" style="padding:16px;text-align:center;">未找到匹配项</div>';

      list.querySelectorAll('.cmd-item').forEach(el => {
        el.onclick = () => {
          const item = currentResults[Number(el.dataset.idx)];
          if (item) item.action();
        };
      });
    };

    inp.oninput = () => renderList(inp.value);
    inp.onkeydown = (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (currentResults.length) activeIdx = (activeIdx + 1) % currentResults.length;
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (currentResults.length) activeIdx = (activeIdx - 1 + currentResults.length) % currentResults.length;
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (currentResults[activeIdx]) currentResults[activeIdx].action();
        return;
      } else if (e.key === 'Escape') {
        App.closeModal();
        return;
      } else {
        return;
      }
      list.querySelectorAll('.cmd-item').forEach((el, i) => el.classList.toggle('active', i === activeIdx));
      const activeEl = list.querySelector('.cmd-item.active');
      if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
    };

    renderList('');
    setTimeout(() => inp.focus(), 20);
  }

  // Click/select word offline dictionary
  document.addEventListener('mouseup', () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.toString().trim()) return;
    const node = sel.anchorNode && sel.anchorNode.parentElement;
    if (!node || !node.closest('.dict-zone')) return;
    const rect = sel.getRangeAt(0).getBoundingClientRect();
    Nexus.Dict.showForSelection(rect, sel.toString(), dictSource);
  });

  // Global keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
      return;
    }
    if (e.key === 'Escape') {
      App.closeModal();
      Nexus.Dict.close();
      return;
    }
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;

    if (e.key === '?') {
      App.toggleShortcuts();
    } else if (e.code === 'Space' && document.getElementById('cet-audio')) {
      e.preventDefault();
      Nexus.Audio.togglePlay();
    } else if ((e.key === 'r' || e.key === 'R') && document.getElementById('cet-audio')) {
      e.preventDefault();
      Nexus.Audio.replayLast();
    } else if (/^[1-6a-dA-D]$/.test(e.key) || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      if (/^[56]$/.test(e.key) && currentView !== 'traps') return;
      const mod = getActiveViewModule();
      if (mod && typeof mod.onKey === 'function') {
        mod.onKey(e);
      }
    }
  });

  window.App = {
    esc,
    toast,
    startTimer,
    stopTimer,
    rerender,
    openCommandPalette,
    toggleZen() {
      const shell = document.querySelector('.app-shell');
      if (!shell) return;
      const on = shell.classList.toggle('zen');
      toast(on ? '已进入专注禅模式（点击右下角可退出）' : '已退出专注禅模式');
    },
    toggleSound() {
      if (!Nexus.Sound) return;
      const on = Nexus.Sound.toggle();
      const btn = document.getElementById('sound-toggle-btn');
      if (btn) {
        btn.textContent = on ? '🔊' : '🔇';
        btn.title = on ? '答题音效：开启' : '答题音效：静音';
      }
      toast(on ? '🔊 已开启答题音效' : '🔇 已关闭答题音效');
    },
    adjustFont(delta) {
      const st = Nexus.State.get();
      const cur = Number(st.fontSize || 15.5);
      const next = Math.min(22, Math.max(13, Number((cur + Number(delta || 0)).toFixed(1))));
      st.fontSize = next;
      document.documentElement.style.setProperty('--reading-font', `${next}px`);
      Nexus.State.save(['fontSize']);
      toast(`阅读字号: ${next}px`);
    },
    openAISettings() {
      if (Nexus.AITutor && Nexus.AITutor.openSettings) {
        Nexus.AITutor.openSettings();
      }
    },
    setDictSource(s) { dictSource = s; },
    setMode(m) {
      stopTimer();
      if (Nexus.Audio && typeof Nexus.Audio.stop === 'function') Nexus.Audio.stop();
      Nexus.State.setMode(m);
      currentOpts = null;
      const V = Nexus.Views || {};
      Object.values(V).forEach(mod => {
        if (mod && typeof mod.resetForMode === 'function') mod.resetForMode();
      });
      const dock = document.getElementById('audio-dock');
      if (dock) dock.innerHTML = '';
      Nexus.State.refreshSidebar();
      const cfg = Nexus.State.getModeConfig();
      document.title = `NEXUS CET v5.0 · ${cfg.short} ${cfg.name}全能精研台`;
      toast(`已切换至 ${cfg.short} ${cfg.name}模式`);
      rerender();
    },
    go(v, opts) {
      stopTimer();
      if (Nexus.Audio && typeof Nexus.Audio.stop === 'function') Nexus.Audio.stop();
      currentView = v;
      currentOpts = opts || null;
      if (Nexus.Views.Studios && Nexus.Views.Studios.resetSession) {
        Nexus.Views.Studios.resetSession();
      }
      rerender(currentOpts);
    },
    setTheme(t) {
      const st = Nexus.State.get();
      st.theme = t;
      document.documentElement.setAttribute('data-theme', t);
      Nexus.State.save(['theme']);
    },
    showModal(html) {
      document.getElementById('modal-card').innerHTML = html;
      document.getElementById('modal-backdrop').style.display = 'grid';
    },
    closeModal() { document.getElementById('modal-backdrop').style.display = 'none'; },
    toggleShortcuts() {
      App.showModal(`
        <div class="card-title"><span>⌨️ 键盘快捷键</span><button class="btn sm" onclick="App.closeModal()">关闭</button></div>
        <p><code>Ctrl + K</code>：打开全局快速跳转 / 查词面板</p>
        <p><code>Space</code>：听力音频 播放 / 暂停</p>
        <p><code>R</code>：听力音频 重播当前段落</p>
        <p><code>1-4 / A-D</code>：快速选择选项 · <code>← / →</code>：切换题目</p>
        <p><code>划词/双击英文</code>：呼出 19,999 词离线词典 + 三色高亮 + 加入生词本</p>
        <p><code>?</code>：打开 / 关闭快捷键面板</p>`);
    },
    exportBackup() {
      try {
        const backup = Nexus.State.createStudyBackup();
        const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
        try {
          const a = document.createElement('a');
          a.href = url;
          a.download = `nexus_${backup.mode}_backup_${Nexus.State.today()}.json`;
          a.click();
        } finally {
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
      } catch {
        toast('未能导出学习备份');
      }
    },
    async importBackup(inp) {
      const file = inp.files[0];
      if (!file) return;
      inp.value = '';
      const mode = Nexus.State.getMode();
      const name = Nexus.State.getModeConfig(mode).name;
      let raw;
      try {
        raw = JSON.parse(await file.text());
      } catch {
        toast('没有导入：文件无法读取或不是有效的 JSON');
        return;
      }
      let preview;
      try {
        preview = Nexus.State.inspectStudyBackup(raw, mode);
      } catch (err) {
        toast(err.message);
        return;
      }
      const warning = preview.legacy
        ? `这份旧备份没有四级／六级标记，无法自动核对。只有在你确定它来自${name}时才继续。\n将替换当前${name}档案中备份包含的学习数据，其他模式和 AI 设置不变。确定导入到${name}？`
        : `将替换当前${name}档案中备份包含的学习数据，其他模式和 AI 设置不变。确定导入？`;
      if (!window.confirm(warning)) return;
      try {
        Nexus.State.restoreStudyBackup(raw, mode);
      } catch {
        toast('没有导入：无法保存到当前档案，请重试');
        return;
      }
      try {
        Nexus.State.refreshSidebar();
        rerender();
        toast(`${name}学习进度已恢复`);
      } catch {
        toast(`${name}学习进度已保存，请刷新页面查看`);
      }
    }
  };

  const initSt = Nexus.State.get();
  document.documentElement.setAttribute('data-theme', initSt.theme || 'paper');
  document.documentElement.style.setProperty('--reading-font', `${initSt.fontSize || 15.5}px`);
  const initCfg = Nexus.State.getModeConfig();
  document.title = `NEXUS CET v5.0 · ${initCfg.short} ${initCfg.name}全能精研台`;
  Nexus.State.refreshSidebar();
  const soundBtn = document.getElementById('sound-toggle-btn');
  if (soundBtn && Nexus.Sound) {
    const on = Nexus.Sound.isEnabled();
    soundBtn.textContent = on ? '🔊' : '🔇';
    soundBtn.title = on ? '答题音效：开启' : '答题音效：静音';
  }
  rerender();
})();
