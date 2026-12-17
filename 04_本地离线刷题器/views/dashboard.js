window.Nexus = window.Nexus || {};
Nexus.Views = Nexus.Views || {};

Nexus.Views.Dashboard = (function () {
  const MATRIX_PARTS = [
    { key: 'writing', label: '写作' },
    { key: 'listening', label: '听力' },
    { key: 'cloze', label: '选词' },
    { key: 'matching', label: '匹配' },
    { key: 'reading', label: '精读' },
    { key: 'translation', label: '翻译' }
  ];

  function calcDaysLeft(examDate) {
    const td = Nexus.State.today();
    const target = examDate || '2026-12-12';
    const d1 = new Date(td + 'T00:00:00');
    const d2 = new Date(target + 'T00:00:00');
    if (Number.isNaN(d2.getTime())) return null;
    return Math.ceil((d2 - d1) / 86400000);
  }

  function buildRadarSVG() {
    const rates = Nexus.State.getPartRates();
    const keys = ['writing', 'listening', 'cloze', 'matching', 'reading', 'translation'];
    const labels = ['写作', '听力', '选词', '长篇阅读', '仔细阅读', '翻译'];
    const cx = 135, cy = 122, R = 82;
    const pt = (i, r) => {
      const ang = -Math.PI / 2 + (i * 2 * Math.PI) / 6;
      return [cx + r * Math.cos(ang), cy + r * Math.sin(ang)];
    };
    let rings = '';
    [0.25, 0.5, 0.75, 1].forEach(f => {
      rings += `<polygon points="${keys.map((_, i) => pt(i, R * f).join(',')).join(' ')}" fill="none" stroke="var(--bd)" stroke-width="1"/>`;
    });
    let axes = '', lbls = '';
    keys.forEach((k, i) => {
      const [x, y] = pt(i, R);
      const [lx, ly] = pt(i, R + 22);
      const r = rates[k] ? rates[k].rate : null;
      const txt = r === null ? `${labels[i]} 待测` : `${labels[i]} ${Math.round(r * 100)}%`;
      axes += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="var(--bd)" stroke-width="1"/>`;
      lbls += `<text x="${lx}" y="${ly}" text-anchor="middle" dominant-baseline="middle" font-size="11" fill="var(--txt)">${txt}</text>`;
    });
    const poly = keys.map((k, i) => {
      const r = !rates[k] || rates[k].rate === null ? 0.12 : Math.max(0.15, rates[k].rate);
      return pt(i, R * r).join(',');
    }).join(' ');
    return `<svg viewBox="0 0 270 245" style="width:100%;max-width:290px;display:block;margin:auto;">
      ${rings}${axes}
      <polygon points="${poly}" fill="var(--pri-soft)" stroke="var(--pri)" stroke-width="2.2"/>
      ${lbls}
    </svg>`;
  }

  function buildMockTrendSVG(history) {
    const list = Array.isArray(history) ? history.slice(-10).reverse() : [];
    if (!list.length) {
      return '<div style="color:var(--txt-muted);font-size:13px;padding:24px 0;text-align:center;">完成至少 1 次全真模考后，这里将展示你的 710 分数趋势曲线。</div>';
    }
    const W = 320, H = 130, padL = 32, padR = 16, padT = 18, padB = 26;
    const iw = W - padL - padR, ih = H - padT - padB;
    const minY = 200, maxY = 710;
    const xAt = (i) => list.length === 1 ? padL + iw / 2 : padL + (i / (list.length - 1)) * iw;
    const yAt = (v) => padT + ih - ((Math.max(minY, Math.min(maxY, v)) - minY) / (maxY - minY)) * ih;
    const pts = list.map((m, i) => {
      const val = Number(m.score710 ?? m.total ?? 0);
      return [xAt(i), yAt(val), m, val];
    });
    const pathD = pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    const passY = yAt(425).toFixed(1);
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;display:block;">
      <line x1="${padL}" y1="${passY}" x2="${W - padR}" y2="${passY}" stroke="var(--ok, #10b981)" stroke-dasharray="4 3" stroke-width="1"/>
      <text x="${padL - 4}" y="${passY}" text-anchor="end" dominant-baseline="middle" font-size="9" fill="var(--ok, #10b981)">425</text>
      <path d="${pathD}" fill="none" stroke="var(--pri)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
      ${pts.map(([x, y, m, val]) => `
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="var(--pri)" stroke="var(--bg)" stroke-width="1.5">
          <title>${App.esc((m.label || m.pid || '模考') + ': ' + val + '分 (' + (m.date || '') + ')')}</title>
        </circle>
        <text x="${x.toFixed(1)}" y="${(y - 8).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="var(--txt)">${val}</text>
      `).join('')}
    </svg>`;
  }

  function cellStatusInfo(cell) {
    if (!cell) return { cls: '', txt: '未练', title: '未开始' };
    const status = cell.status || 'none';
    const cls = status === 'ok' || status === 'warn' || status === 'err' || status === 'partial' ? status : '';
    const txt = cell.label || (status === 'ok' ? '✓' : status === 'partial' ? '◐' : '未练');
    const title = cell.rate !== undefined && cell.rate !== null
      ? `正确率 ${Math.round(cell.rate * 100)}%`
      : cell.score !== undefined
        ? `自评 ${cell.score}/15`
        : txt;
    return { cls, txt, title };
  }

  function buildPaperMatrixHTML() {
    const cfg = Nexus.State.getModeConfig();
    if (typeof Nexus.State.getPaperMasteryMatrix !== 'function') {
      return `<div style="color:var(--txt-muted);font-size:13px;">18套${App.esc(cfg.name)}真题掌握矩阵加载中...</div>`;
    }
    const matrix = Nexus.State.getPaperMasteryMatrix() || [];
    if (!matrix.length) {
      return '<div style="color:var(--txt-muted);font-size:13px;">暂无真题数据。</div>';
    }
    return `
      <div class="matrix-grid">
        <div class="matrix-row matrix-head">
          <div class="matrix-label">${App.esc(cfg.name)}真题套卷 (${matrix.length}套)</div>
          ${MATRIX_PARTS.map(pt => `<div>${pt.label}</div>`).join('')}
        </div>
        ${matrix.map(row => {
          const pid = row.id || row.pid || '';
          const lbl = `${row.label || pid}${row.setLabel ? ' ' + row.setLabel : ''}`.trim();
          const parts = row.sections || row.parts || row;
          return `
            <div class="matrix-row">
              <div class="matrix-label" title="${App.esc(lbl)}">${App.esc(lbl)}</div>
              ${MATRIX_PARTS.map(pt => {
                const info = cellStatusInfo(parts[pt.key]);
                return `<button class="mx-cell ${info.cls}" title="${App.esc(lbl)} · ${pt.label}（${info.title}）点击直达" onclick="App.go('${pt.key}', { paperId: '${App.esc(pid)}' })">${App.esc(info.txt)}</button>`;
              }).join('')}
            </div>`;
        }).join('')}
      </div>`;
  }

  function render() {
    const st = Nexus.State.get();
    const cfg = Nexus.State.getModeConfig();
    const sc = Nexus.State.calc710();
    const todayCount = st.activity[Nexus.State.today()] || 0;
    const goalPct = Math.min(100, Math.round((todayCount / (st.dailyGoal || 30)) * 100));
    const scorePct = sc === null ? 0 : Math.min(100, Math.round((sc / 710) * 100));
    const weakList = Nexus.State.getWeakTop3();

    const examDate = st.examDate || '2026-12-12';
    const targetScore = Number(st.targetScore || 550);
    const daysLeft = calcDaysLeft(examDate);
    const countdownText = daysLeft === null ? '未设置' : daysLeft > 0 ? `距离${cfg.name}考场还有 ${daysLeft} 天` : daysLeft === 0 ? `今天就是${cfg.name}考场日！` : `已过考试日 ${Math.abs(daysLeft)} 天`;
    const scoreGap = sc === null ? '尚无做题记录' : sc >= targetScore ? `已超越目标 +${sc - targetScore} 分` : `距目标 ${targetScore} 分还差 ${targetScore - sc} 分`;

    const missions = typeof Nexus.State.getDailyMissions === 'function'
      ? Nexus.State.getDailyMissions()
      : [];
    const isMissionDone = (m) => typeof m.done === 'boolean' ? m.done : Number(m.done) >= Number(m.target || 1);
    const doneMissions = missions.filter(isMissionDone).length;

    document.getElementById('topbar').innerHTML = `
      <div class="topbar-group"><b>📊 战备总览仪表盘</b><span class="tag">${App.esc(cfg.short)} ${App.esc(cfg.name)}</span></div>
      <div class="topbar-group">
        <button class="btn sm" onclick="App.exportBackup()">导出进度 JSON</button>
        <label class="btn sm" style="cursor:pointer;">导入进度<input type="file" accept=".json" style="display:none;" onchange="App.importBackup(this)"></label>
      </div>`;
    document.getElementById('audio-dock').innerHTML = '';

    const cells = [];
    for (let i = 34; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const k = d.toISOString().slice(0, 10);
      const c = st.activity[k] || 0;
      const cls = c === 0 ? '' : c < 10 ? 'hm-l1' : c < 25 ? 'hm-l2' : c < 45 ? 'hm-l3' : 'hm-l4';
      cells.push(`<div class="hm-cell ${cls}" title="${k}: ${c} 题"></div>`);
    }

    document.getElementById('content').innerHTML = `
      <div class="card" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;border-left:4px solid var(--pri);">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="tag" style="font-weight:700;">${App.esc(cfg.short)} ${App.esc(cfg.name)}</span>
            <span style="font-size:18px;font-weight:800;">⏳ ${App.esc(countdownText)}</span>
          </div>
          <div style="font-size:13px;color:var(--txt-muted);margin-top:4px;">目标分数：<b>${targetScore}</b> / 710 · 当前状态：<b>${App.esc(scoreGap)}</b></div>
        </div>
        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
          <label style="font-size:12px;color:var(--txt-muted);">考试日期
            <input type="date" id="dash-exam-date" value="${App.esc(examDate)}" onchange="Nexus.Views.Dashboard.setExamDate(this.value)" style="margin-left:4px;padding:4px 8px;border:1px solid var(--bd);border-radius:6px;background:var(--bg);color:var(--txt);">
          </label>
          <label style="font-size:12px;color:var(--txt-muted);">目标分
            <input type="number" id="dash-target-score" min="220" max="710" step="5" value="${targetScore}" onchange="Nexus.Views.Dashboard.setTargetScore(this.value)" style="width:76px;margin-left:4px;">
          </label>
          <button class="btn sm pri" onclick="App.go('traps')">💣 干扰项排雷</button>
        </div>
      </div>

      <div class="blitz-hero">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;">
          <div>
            <div style="font-size:17px;font-weight:800;">🔥 今日提分特训任务（${todayCount} / ${st.dailyGoal || 30} 题 · ${goalPct}%）</div>
            <div style="font-size:13px;color:var(--txt-muted);margin-top:4px;">推荐组合：5分钟「同义替换狙击」 + 5分钟「干扰项排雷」 + 1篇「仔细阅读精研」</div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn pri" onclick="App.go('sniper')">🎯 同义替换狙击</button>
            <button class="btn" onclick="App.go('posblitz')">⚡ 3秒词性槽</button>
            <button class="btn" onclick="App.go('transforge')">🔨 翻译主干锻造</button>
            <button class="btn" onclick="App.go('vocabcamp')">📚 高频词营地</button>
          </div>
        </div>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:8px;margin-top:12px;">
          ${missions.map((m, idx) => {
            const done = isMissionDone(m);
            const statusTxt = m.label ? m.label : `${m.done || 0}/${m.target || 1}${m.unit || ''}`;
            return `
              <div onclick="App.go('${App.esc(m.target && typeof m.target === 'string' ? m.target : (m.view || 'reading'))}')" style="cursor:pointer;padding:8px 10px;border-radius:8px;border:1px solid ${done ? 'var(--ok, #10b981)' : 'var(--bd)'};background:${done ? 'rgba(16,185,129,0.08)' : 'var(--bg)'};display:flex;align-items:center;justify-content:space-between;gap:8px;">
                <span style="font-size:12px;font-weight:600;${done ? 'text-decoration:line-through;color:var(--txt-muted);' : ''}">${idx + 1}. ${App.esc(m.title || '')}</span>
                <span style="font-size:12px;white-space:nowrap;">${done ? '✅' : '⬜'} <small style="color:var(--txt-muted);">${App.esc(statusTxt)}</small></span>
              </div>`;
          }).join('')}
        </div>
        <div style="font-size:11px;color:var(--txt-muted);margin-top:6px;">今日任务进度：${doneMissions} / ${missions.length}</div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-title"><span>🎯 710分制动态战力估分 <span class="tag">${App.esc(cfg.short)} ${App.esc(cfg.name)}</span></span><span class="tag">${sc === null ? '尚未做题' : '实时计算'}</span></div>
          <div style="font-size:38px;font-weight:800;font-family:'Cascadia Mono',monospace;color:var(--pri);">${sc === null ? '待测' : sc} <small style="font-size:15px;color:var(--txt-muted);">/ 710</small></div>
          <div style="height:10px;background:var(--bg-soft);border-radius:999px;overflow:hidden;margin:10px 0;">
            <div style="width:${scorePct}%;height:100%;background:linear-gradient(90deg,#2563eb,#10b981);"></div>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:12px;color:var(--txt-muted);">
            <span>425 及格线</span><span>550 高分线</span><span>600+ 冲刺线</span>
          </div>
          <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn pri" onclick="App.go('reading')">🔬 仔细阅读</button>
            <button class="btn" onclick="App.go('listening')">🎧 真题听力</button>
            <button class="btn" onclick="App.go('mock')">⏱️ 全真模考</button>
          </div>
        </div>
        <div class="card">
          <div class="card-title"><span>🕸️ 六维能力雷达图</span></div>
          ${buildRadarSVG()}
        </div>
      </div>

      <div class="card">
        <div class="card-title"><span>🗺️ 18套${App.esc(cfg.name)}真题六维掌握矩阵 <span class="tag">${App.esc(cfg.short)} ${App.esc(cfg.name)}</span> (18×6 · 点击任意格子直达该卷专项)</span><span class="tag">2023.12 – 2026.06</span></div>
        ${buildPaperMatrixHTML()}
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-title"><span>🩺 弱项手术刀诊断 (Top 3)</span></div>
          ${weakList.length ? weakList.map(w => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 0;border-bottom:1px dashed var(--bd);">
              <div><b>${App.esc(w.sub)}</b> <span class="tag">${App.esc(w.part)}</span><div style="font-size:12px;color:var(--txt-muted);">正确率 ${Math.round(w.ok/w.tot*100)}% (${w.ok}/${w.tot})</div></div>
              <button class="btn sm pri" data-part="${App.esc(w.part)}" data-sub="${App.esc(w.sub)}" onclick="App.go(this.dataset.part, {filter: this.dataset.sub})">一键专攻</button>
            </div>`).join('') : '<div style="color:var(--txt-muted);">完成任意专项、闪电战或模考后，系统将自动识别你的薄弱题型并推荐专攻入口。</div>'}
        </div>
        <div class="card">
          <div class="card-title"><span>📅 近 35 天刷题热力图</span><span style="font-size:12px;color:var(--txt-muted);">连胜 ${Nexus.State.calcStreak()} 天</span></div>
          <div class="heatmap">${cells.join('')}</div>
        </div>
      </div>

      <div class="card" style="margin-top:16px;">
        <div class="card-title"><span>📈 全真模考 710 分数趋势</span><span class="tag">${(st.mockHistory || []).length} 次模考</span></div>
        ${buildMockTrendSVG(st.mockHistory)}
      </div>`;
  }

  return {
    render,
    resetForMode() {},
    setExamDate(val) {
      const st = Nexus.State.get();
      st.examDate = val || '2026-12-12';
      Nexus.State.save();
      App.toast(`已更新考试日期：${st.examDate}`);
      render();
    },
    setTargetScore(val) {
      const num = Math.max(220, Math.min(710, Number(val) || 550));
      const st = Nexus.State.get();
      st.targetScore = num;
      Nexus.State.save();
      App.toast(`已更新目标分：${num}`);
      render();
    }
  };
})();
