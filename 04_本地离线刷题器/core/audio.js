window.Nexus = window.Nexus || {};

Nexus.Audio = (function () {
  let segEnd = null;
  let lastPiece = null;
  let ab = { a: null, b: null };
  let autoPause = true;
  let padOpen = false;
  let currentPaperId = '';
  let rafId = null;

  function fmt(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(Math.floor(sec % 60)).padStart(2, '0');
    return `${m}:${s}`;
  }

  function sectionColor(label, idx) {
    const l = String(label || '');
    if (/Section\s*A/i.test(l)) return 'sec-a';
    if (/Section\s*B/i.test(l)) return 'sec-b';
    if (/Section\s*C/i.test(l)) return 'sec-c';
    const isCet6 = Nexus.State && Nexus.State.getMode && Nexus.State.getMode() === 'cet6';
    if (isCet6) {
      if (l.includes('长对话')) return 'sec-a';
      if (l.includes('篇章') || l.includes('短文')) return 'sec-b';
      if (l.includes('讲座') || l.includes('讲话')) return 'sec-c';
      return idx < 2 ? 'sec-a' : idx < 4 ? 'sec-b' : 'sec-c';
    }
    if (l.includes('新闻')) return 'sec-a';
    if (l.includes('长对话')) return 'sec-b';
    if (l.includes('篇章') || l.includes('短文')) return 'sec-c';
    return idx < 3 ? 'sec-a' : idx < 5 ? 'sec-b' : 'sec-c';
  }

  function renderDock(paper) {
    try { Nexus.LocalListening?.reset(); } catch { /* Optional source; keep rendering the built-in player. */ }
    const dock = document.getElementById('audio-dock');
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    if (!dock) return;
    if (!paper || !paper.audio) { dock.innerHTML = ''; return; }

    currentPaperId = paper.id;
    const cfg = (Nexus.State && Nexus.State.getModeConfig) ? Nexus.State.getModeConfig() : { audioDir: '../03_听力音频MP3/' };
    const src = (cfg.audioDir || '../03_听力音频MP3/') + paper.audio.mp3File;
    const pieces = paper.audio.pieces || [];
    const pills = pieces.map((pc, i) => {
      const shortLbl = pc.label.split('·')[0].trim() + ' #' + (i + 1);
      const cls = sectionColor(pc.label, i);
      return `<button class="piece-pill ${cls}" onclick="Nexus.Audio.playPiece(${pc.start}, ${pc.end})">${shortLbl}</button>`;
    }).join('');

    const draftKey = 'dict_' + paper.id;
    const draftVal = (Nexus.State.get().drafts || {})[draftKey] || '';

    dock.innerHTML = `
      <div class="audio-dock-wrap">
        <div class="audio-dock">
          <audio id="cet-audio" preload="metadata" src="${src}"></audio>
          <button class="btn sm pri" id="au-play-btn" onclick="Nexus.Audio.togglePlay()" title="播放/暂停 (Space)">▶ 播放</button>
          <canvas id="audio-viz" class="audio-viz" width="96" height="26"></canvas>
          <span class="audio-time" id="au-time">00:00 / 00:00</span>
          <button class="btn sm" onclick="Nexus.Audio.seek(-3)">-3s</button>
          <button class="btn sm" onclick="Nexus.Audio.seek(5)">+5s</button>
          <button class="btn sm" onclick="Nexus.Audio.replayLast()" title="重播本段 (R)">↻ 重播</button>
          <button class="btn sm" onclick="Nexus.Audio.setAB('a')">设A</button>
          <button class="btn sm" onclick="Nexus.Audio.setAB('b')">设B</button>
          <button class="btn sm" onclick="Nexus.Audio.clearAB()">清AB</button>
          <span class="ab-badge" id="au-ab-badge" style="display:none;"></span>
          <select onchange="Nexus.Audio.setSpeed(this.value)" style="padding:3px 6px;font-size:12px;">
            <option value="0.75">0.75x</option>
            <option value="0.9">0.9x</option>
            <option value="1" selected>1.0x</option>
            <option value="1.15">1.15x</option>
            <option value="1.25">1.25x</option>
          </select>
          <label style="font-size:12px;display:flex;align-items:center;gap:4px;cursor:pointer;">
            <input type="checkbox" ${autoPause ? 'checked' : ''} onchange="Nexus.Audio.setAutoPause(this.checked)"> 单篇暂停
          </label>
          <button class="btn sm" onclick="Nexus.Audio.togglePad()">📝 听写草稿</button>
        </div>
        <div class="audio-timeline" id="au-timeline" onclick="Nexus.Audio.seekTimeline(event)">
          <div class="au-track">
            <div class="au-progress" id="au-progress"></div>
            <div class="au-ab-range" id="au-ab-range" style="display:none;"></div>
            <div class="au-markers" id="au-markers"></div>
          </div>
        </div>
        <div class="piece-pills">${pills}</div>
        <div class="dictation-pad" id="dictation-pad" style="display:${padOpen ? 'block' : 'none'};">
          <div class="dictation-pad-head">
            <span>📝 精听听写草稿本（自动保存）</span>
            <span class="muted" style="font-size:12px;">按 Space 暂停/继续 · 按 R 重播当前段</span>
          </div>
          <textarea id="dictation-textarea" rows="3" placeholder="边听边记关键词、数字、转折词..." oninput="Nexus.Audio.saveDraft(this.value)">${App.esc(draftVal)}</textarea>
          <div id="dictation-diff-out" class="diff-box" style="display:none;"></div>
        </div>
      </div>`;

    const au = document.getElementById('cet-audio');
    if (au) {
      try { Nexus.LocalListening?.bind(au,paper,Nexus.State.getMode()); } catch { /* Optional source only. */ }
      au.onloadedmetadata = () => renderMarkers(pieces, au.duration);
      au.onplay = () => {
        const b = document.getElementById('au-play-btn');
        if (b) b.textContent = '⏸ 暂停';
        startViz(au);
      };
      au.onpause = () => {
        const b = document.getElementById('au-play-btn');
        if (b) b.textContent = '▶ 播放';
      };
      au.ontimeupdate = () => {
        if (ab.a !== null && ab.b !== null && au.currentTime >= ab.b) {
          au.currentTime = ab.a;
        } else if (autoPause && segEnd !== null && au.currentTime >= segEnd) {
          au.pause();
          segEnd = null;
        }
        updateTimeline(au);
      };
      renderMarkers(pieces, au.duration || 1500);
    }
  }

  function renderMarkers(pieces, duration) {
    const box = document.getElementById('au-markers');
    if (!box || !duration) return;
    box.innerHTML = pieces.map((pc, i) => {
      const left = Math.min(99, Math.max(0, (pc.start / duration) * 100));
      const cls = sectionColor(pc.label, i);
      return `<span class="au-marker ${cls}" style="left:${left}%" title="${App.esc(pc.label)} (${fmt(pc.start)})"></span>`;
    }).join('');
  }

  function updateTimeline(au) {
    const dur = au.duration || 0;
    const pct = dur ? Math.min(100, (au.currentTime / dur) * 100) : 0;
    const prog = document.getElementById('au-progress');
    if (prog) prog.style.width = `${pct}%`;
    const tm = document.getElementById('au-time');
    if (tm) tm.textContent = `${fmt(au.currentTime)} / ${fmt(dur)}`;
    const abEl = document.getElementById('au-ab-range');
    if (abEl && dur && ab.a !== null && ab.b !== null && ab.b > ab.a) {
      abEl.style.display = 'block';
      abEl.style.left = `${(ab.a / dur) * 100}%`;
      abEl.style.width = `${((ab.b - ab.a) / dur) * 100}%`;
    } else if (abEl) {
      abEl.style.display = 'none';
    }
  }

  function startViz(au) {
    const canvas = document.getElementById('audio-viz');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const draw = () => {
      if (!document.getElementById('audio-viz')) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const bars = 16;
      const w = canvas.width / bars;
      const t = performance.now() * 0.008;
      ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--pri').trim() || '#2563eb';
      for (let i = 0; i < bars; i++) {
        const h = au.paused ? 3 : 4 + Math.abs(Math.sin(t + i * 0.65)) * (canvas.height - 6);
        ctx.fillRect(i * w + 1, (canvas.height - h) / 2, Math.max(2, w - 2), h);
      }
      if (!au.paused) rafId = requestAnimationFrame(draw);
    };
    draw();
  }

  function togglePlay() {
    const au = document.getElementById('cet-audio');
    if (!au) return;
    au.paused ? au.play().catch(() => {}) : au.pause();
  }

  function seekTimeline(e) {
    const au = document.getElementById('cet-audio');
    const bar = document.getElementById('au-timeline');
    if (!au || !bar || !au.duration) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    au.currentTime = ratio * au.duration;
    updateTimeline(au);
  }

  function playPiece(s, e) {
    const au = document.getElementById('cet-audio');
    if (!au) return;
    ab = { a: null, b: null };
    updateABBadge();
    lastPiece = { s, e };
    segEnd = e;
    au.currentTime = s;
    au.play().catch(() => {});
  }

  function replayLast() {
    const au = document.getElementById('cet-audio');
    if (!au) return;
    if (lastPiece) {
      playPiece(lastPiece.s, lastPiece.e);
    } else {
      au.currentTime = Math.max(0, au.currentTime - 5);
      au.play().catch(() => {});
    }
  }

  function seek(delta) {
    const au = document.getElementById('cet-audio');
    if (au) au.currentTime = Math.max(0, au.currentTime + delta);
  }

  function setSpeed(r) {
    const au = document.getElementById('cet-audio');
    if (au) au.playbackRate = Number(r);
  }

  function updateABBadge() {
    const el = document.getElementById('au-ab-badge');
    if (!el) return;
    if (ab.a === null && ab.b === null) { el.style.display = 'none'; return; }
    el.style.display = 'inline-block';
    el.textContent = `AB: ${ab.a !== null ? ab.a.toFixed(1) + 's' : '?'} → ${ab.b !== null ? ab.b.toFixed(1) + 's' : '?'}`;
  }

  function setAB(pt) {
    const au = document.getElementById('cet-audio');
    if (!au) return;
    ab[pt] = au.currentTime;
    updateABBadge();
    updateTimeline(au);
    App.toast(pt === 'a' ? `已设 A 点 (${ab.a.toFixed(1)}s)` : `已设 B 点 (${ab.b.toFixed(1)}s)，开始循环精听`);
  }

  function clearAB() {
    ab = { a: null, b: null };
    updateABBadge();
    const au = document.getElementById('cet-audio');
    if (au) updateTimeline(au);
    App.toast('已取消 A-B 复读');
  }

  function setAutoPause(v) { autoPause = !!v; }

  function stop() {
    const au = document.getElementById('cet-audio');
    if (au && !au.paused) au.pause();
    if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
    segEnd = null;
    lastPiece = null;
    ab = { a: null, b: null };
  }

  function togglePad() {
    padOpen = !padOpen;
    const pad = document.getElementById('dictation-pad');
    if (pad) pad.style.display = padOpen ? 'block' : 'none';
  }

  function saveDraft(val) {
    if (!currentPaperId) return;
    const st = Nexus.State.get();
    st.drafts = st.drafts || {};
    st.drafts['dict_' + currentPaperId] = val;
    Nexus.State.save();
  }

  function tokenizeWords(text) {
    return String(text || '')
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .map(raw => ({
        raw,
        norm: raw.toLowerCase().replace(/[^a-z0-9']/g, '')
      }))
      .filter(t => t.norm.length > 0);
  }

  function checkDictation(refSentence) {
    const pad = document.getElementById('dictation-pad');
    if (pad) {
      padOpen = true;
      pad.style.display = 'block';
    }
    const ta = document.getElementById('dictation-textarea');
    const out = document.getElementById('dictation-diff-out');
    if (!out) return;

    const engRef = String(refSentence || '').split(/[\u4e00-\u9fff]/)[0].trim();
    const refTokens = tokenizeWords(engRef);
    const userTokens = tokenizeWords(ta ? ta.value : '');

    if (!refTokens.length) {
      out.style.display = 'block';
      out.innerHTML = '<span class="muted">暂无可用的英文原句参考。</span>';
      return;
    }

    const m = refTokens.length;
    const n = userTokens.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        if (refTokens[i - 1].norm === userTokens[j - 1].norm) {
          dp[i][j] = dp[i - 1][j - 1] + 1;
        } else {
          dp[i][j] = dp[i - 1][j] >= dp[i][j - 1] ? dp[i - 1][j] : dp[i][j - 1];
        }
      }
    }

    const ops = [];
    let i = m;
    let j = n;
    while (i > 0 || j > 0) {
      if (i > 0 && j > 0 && refTokens[i - 1].norm === userTokens[j - 1].norm) {
        ops.push({ type: 'ok', text: refTokens[i - 1].raw });
        i--;
        j--;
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

    out.style.display = 'block';
    out.innerHTML = `
      <div class="diff-stats">
        <span>⚡ 逐词听写校对 · 命中 <b>${matched}/${m}</b> 词 · 准确率 <b>${acc}%</b></span>
        <span><span class="diff-ok">命中</span> <span class="diff-miss">漏听</span> <span class="diff-extra">多写/误听</span></span>
      </div>
      <div>${tokensHtml}</div>`;
    return { matched, total: m, accuracy: acc };
  }

  return {
    renderDock, togglePlay, seekTimeline, playPiece, replayLast,
    seek, setSpeed, setAB, clearAB, setAutoPause, stop, togglePad, saveDraft, checkDictation
  };
})();
