#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Build:
  1. 04_本地离线刷题器/data.js + index.html (pure offline file:// app)
  2. 00_刷题总览与打卡计划.md
"""

import json
from pathlib import Path

ROOT = Path(r"e:\gemini\工作与学习\CET4_近三年真题刷题库")
BANK_PATH = ROOT / "scripts" / "data" / "cet4_bank.json"
WEB_DIR = ROOT / "04_本地离线刷题器"


def build_study_plan(bank: list):
    lines = [
        "# CET-4 近三年真题刷题总览与打卡计划",
        "",
        "## 一、资料库结构速览",
        "- `01_整套真题PDF/纯试题卷/`：18 套独立纯试题卷（零剧透，适合打印/平板限时模考）",
        "- `01_整套真题PDF/答案解析卷/`：18 套独立速查答案卡 + 逐题精解 + 范文/逐句翻译",
        "- `02_题型专项训练/`：按 **写作 / 听力(去重12套300题) / 选词填空 / 长篇阅读 / 仔细阅读 / 段落翻译** 6 大题型拆分的刷题册与解析册",
        "- `03_听力音频MP3/`：12 套独立听力 MP3（第 3 套共用对照见下表）",
        "- `04_本地离线刷题器/index.html`：双击即可离线刷题、计时、自动判分、攒错题本",
        "",
        "## 二、18 套真题与音频对照表",
        "",
        "| 场次 | 试题卷 | 听力音频 | 听力共用说明 | 模考打卡 |",
        "| :--- | :--- | :--- | :--- | :---: |",
    ]
    for p in reversed(bank):
        pid = p["id"]
        y, m, s = p["year"], p["month"], p["set"]
        q_pdf = f"CET4_{y}年{m}月_第{s}套_试题卷.pdf"
        mp3 = p["audio"]["mp3File"]
        share_note = "独立录音" if not p["listeningSharedWith"] else f"共用 `{p['listeningSharedWith']}`"
        lines.append(f"| {y}年{m}月 第{s}套 (`{pid}`) | `{q_pdf}` | `{mp3}` | {share_note} | [ ] |")

    lines.extend([
        "",
        "## 三、四级考场配速建议（总计 125 分钟）",
        "| 部分 | 题号 | 建议用时 | 分值占比 |",
        "| :--- | :--- | :--- | :--- |",
        "| Part I 写作 | — | 30 分钟 | 15% (106.5分) |",
        "| Part II 听力 | 1–25 | 25 分钟 | 35% (248.5分) |",
        "| Part III 选词填空 | 26–35 | 7–8 分钟 | 5% (35.5分) |",
        "| Part III 长篇阅读 | 36–45 | 12–15 分钟 | 10% (71分) |",
        "| Part III 仔细阅读 | 46–55 | 18–20 分钟 | 20% (142分) |",
        "| Part IV 段落翻译 | — | 25–30 分钟 | 15% (106.5分) |",
        "",
        "## 四、三阶段疯狂刷题打卡",
        "### 第一阶段：题型专项突破（建议 10–14 天）",
        "- [ ] 仔细阅读专项（36篇180题，重点统计细节/推理/主旨题失分率）",
        "- [ ] 长篇阅读专项（18篇180题，练同义替换与快速定位）",
        "- [ ] 听力专项（Section A/B/C 分段精听 12 套 300 题）",
        "- [ ] 选词填空专项（18篇180题，先判词性再填词）",
        "- [ ] 写作与翻译专项（各 18 篇，背诵高频句式与话题词汇）",
        "",
        "### 第二阶段：限时整卷模考（建议 6–9 天）",
        "- [ ] 完成 2026年06月 第1–3套 限时模考",
        "- [ ] 完成 2025年12月 第1–3套 限时模考",
        "- [ ] 完成 2025年06月 第1–3套 限时模考",
        "- [ ] 完成 2024年12月 第1–3套 限时模考",
        "",
        "### 第三阶段：错题二刷与考前冲刺（建议 3–5 天）",
        "- [ ] 在 `04_本地离线刷题器/index.html` 中清空错题本二刷",
        "- [ ] 复盘 2024年06月 与 2023年12月 错题高频考点",
    ])
    (ROOT / "00_刷题总览与打卡计划.md").write_text("\n".join(lines), encoding="utf-8")


INDEX_HTML = r"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>CET-4 近三年真题离线刷题器</title>
<style>
  :root { --bg:#f5f7fb; --card:#fff; --pri:#1e40af; --pri2:#eff6ff; --bd:#dbe2ea; --ok:#15803d; --err:#b91c1c; --txt:#1e293b; }
  * { box-sizing: border-box; }
  body { margin:0; font-family:"Microsoft YaHei", system-ui, sans-serif; background:var(--bg); color:var(--txt); }
  header { background:#1e3a5f; color:#fff; padding:12px 20px; display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:10px; }
  header h1 { margin:0; font-size:18px; }
  .nav { display:flex; gap:8px; flex-wrap:wrap; }
  .btn { border:1px solid var(--bd); background:#fff; color:var(--txt); padding:6px 12px; border-radius:6px; cursor:pointer; font-size:13px; }
  .btn.pri { background:var(--pri); color:#fff; border-color:var(--pri); }
  .btn.active { background:#2563eb; color:#fff; border-color:#2563eb; }
  .wrap { max-width:1100px; margin:16px auto; padding:0 14px; }
  .toolbar { background:var(--card); border:1px solid var(--bd); border-radius:8px; padding:12px; margin-bottom:14px; display:flex; flex-wrap:wrap; gap:10px; align-items:center; justify-content:space-between; }
  .card { background:var(--card); border:1px solid var(--bd); border-radius:8px; padding:14px 16px; margin-bottom:12px; }
  .passage { background:#f8fafc; border:1px solid #e2e8f0; padding:12px; border-radius:6px; line-height:1.65; font-family:"Times New Roman", Georgia, serif; font-size:15px; margin-bottom:10px; white-space:pre-wrap; }
  .wb { display:grid; grid-template-columns:repeat(auto-fill, minmax(150px,1fr)); gap:6px; background:#fff; border:1px solid var(--bd); padding:10px; border-radius:6px; margin-bottom:10px; font-size:14px; }
  .q { border-top:1px dashed var(--bd); padding:10px 0; }
  .q:first-child { border-top:none; }
  .q-stem { font-weight:600; margin-bottom:6px; }
  .opt { display:block; padding:5px 8px; margin:3px 0; border:1px solid #e2e8f0; border-radius:5px; cursor:pointer; }
  .opt:hover { background:var(--pri2); }
  .opt.correct { background:#dcfce7; border-color:var(--ok); color:var(--ok); font-weight:600; }
  .opt.wrong { background:#fee2e2; border-color:var(--err); color:var(--err); }
  .exp { background:#f8fafc; border-left:3px solid var(--pri); padding:8px 10px; margin-top:6px; font-size:13px; line-height:1.55; }
  .tag { display:inline-block; background:var(--pri2); color:var(--pri); font-size:12px; padding:2px 7px; border-radius:4px; margin-left:6px; }
  .audio-bar { position:sticky; top:0; z-index:10; background:#fff; border:1px solid var(--bd); border-radius:8px; padding:10px 12px; margin-bottom:12px; display:flex; flex-wrap:wrap; align-items:center; gap:8px; box-shadow:0 2px 8px rgba(0,0,0,.06); }
  .piece-btn { font-size:12px; padding:4px 8px; }
  select, input[type=text] { padding:5px 8px; border:1px solid var(--bd); border-radius:5px; font-size:13px; }
  .timer { font-weight:700; color:#b45309; font-size:14px; }
</style>
</head>
<body>
<header>
  <h1>CET-4 近三年真题离线刷题器（2023.12 – 2026.06）</h1>
  <div class="nav">
    <button class="btn active" id="tab-exam" onclick="switchMode('exam')">整套模考</button>
    <button class="btn" id="tab-topic" onclick="switchMode('topic')">题型专项</button>
    <button class="btn" id="tab-wrong" onclick="switchMode('wrong')">错题本 (<span id="wrong-count">0</span>)</button>
  </div>
</header>
<div class="wrap">
  <div class="toolbar" id="toolbar"></div>
  <div id="audio-container"></div>
  <div id="main"></div>
</div>
<script src="data.js"></script>
<script>
const BANK = window.CET4_STUDY_BANK || [];
const WRONG_KEY = 'cet4_wrong_book_v1';
let mode = 'exam';
let timerId = null;
let secondsLeft = 125 * 60;
let userAns = {};
let submitted = false;
let segmentEnd = null;

function getWrongBook() {
  try { return JSON.parse(localStorage.getItem(WRONG_KEY) || '{}'); } catch { return {}; }
}
function saveWrongBook(obj) {
  localStorage.setItem(WRONG_KEY, JSON.stringify(obj));
  document.getElementById('wrong-count').textContent = Object.keys(obj).length;
}
function esc(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
}
function switchMode(m) {
  mode = m;
  submitted = false;
  userAns = {};
  document.querySelectorAll('.nav .btn').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-' + m).classList.add('active');
  renderToolbar();
  renderMain();
}
function startTimer(mins) {
  clearInterval(timerId);
  secondsLeft = mins * 60;
  const el = document.getElementById('timer-display');
  if (!el) return;
  timerId = setInterval(() => {
    if (secondsLeft > 0) secondsLeft--;
    const m = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
    const s = String(secondsLeft % 60).padStart(2, '0');
    el.textContent = m + ':' + s;
  }, 1000);
}
function renderAudioBar(paper) {
  const box = document.getElementById('audio-container');
  if (!paper || !paper.audio) { box.innerHTML = ''; return; }
  const src = '../03_听力音频MP3/' + paper.audio.mp3File;
  const pieces = (paper.audio.pieces || []).map((pc, i) =>
    `<button class="btn piece-btn" onclick="playPiece(${pc.start}, ${pc.end})">${esc(pc.label.split('·')[0] + ' ' + (pc.label.split('·')[1]||''))}</button>`
  ).join('');
  box.innerHTML = `
    <div class="audio-bar">
      <audio id="cet-audio" controls preload="none" src="${esc(src)}" style="height:32px;"></audio>
      <button class="btn" onclick="setSpeed(0.8)">0.8x</button>
      <button class="btn" onclick="setSpeed(1.0)">1.0x</button>
      <button class="btn" onclick="setSpeed(1.2)">1.2x</button>
      <div style="display:flex;flex-wrap:wrap;gap:4px;">${pieces}</div>
    </div>`;
  const au = document.getElementById('cet-audio');
  if (au) {
    au.ontimeupdate = () => {
      if (segmentEnd !== null && au.currentTime >= segmentEnd) {
        au.pause();
        segmentEnd = null;
      }
    };
  }
}
function setSpeed(r) {
  const au = document.getElementById('cet-audio');
  if (au) au.playbackRate = r;
}
function playPiece(start, end) {
  const au = document.getElementById('cet-audio');
  if (!au) return;
  segmentEnd = end;
  au.currentTime = start;
  au.play();
}
function renderToolbar() {
  const tb = document.getElementById('toolbar');
  if (mode === 'exam') {
    const opts = [...BANK].reverse().map(p => `<option value="${p.id}">${esc(p.label)} ${esc(p.setLabel)}</option>`).join('');
    tb.innerHTML = `
      <div>选择试卷：<select id="sel-paper" onchange="submitted=false;userAns={};renderMain()">${opts}</select></div>
      <div>倒计时：<span class="timer" id="timer-display">125:00</span> <button class="btn" onclick="startTimer(125)">开始计时</button></div>
      <div><button class="btn pri" onclick="submitAnswers()">交卷判分</button></div>`;
  } else if (mode === 'topic') {
    tb.innerHTML = `
      <div>题型：<select id="sel-topic" onchange="submitted=false;userAns={};renderMain()">
        <option value="reading">仔细阅读 (36篇180题)</option>
        <option value="matching">长篇阅读 (18篇180题)</option>
        <option value="cloze">选词填空 (18篇180题)</option>
        <option value="listening">听力 (去重12套300题)</option>
        <option value="writing">写作 (18篇)</option>
        <option value="translation">段落翻译 (18篇)</option>
      </select>
      套次：<select id="sel-topic-idx" onchange="submitted=false;userAns={};renderMain()"></select></div>
      <div><button class="btn pri" onclick="submitAnswers()">提交本篇</button></div>`;
  } else {
    tb.innerHTML = `
      <div><b>错题本</b>（自动收集历次答错客观题）</div>
      <div><button class="btn" onclick="if(confirm('清空错题本？')){saveWrongBook({});renderMain();}">清空错题本</button></div>`;
    document.getElementById('audio-container').innerHTML = '';
  }
}
function renderObjectiveQ(paperId, q, hideStem) {
  const key = paperId + '_' + q.no;
  const labels = ['A','B','C','D','E','F','G','H','I','J','K','L','M','N','O'];
  let optsHtml = '';
  const opts = q.options || [];
  if (q.part === 'listening' || q.part === 'reading') {
    optsHtml = opts.map((o, i) => {
      const L = labels[i];
      let cls = 'opt';
      if (submitted) {
        if (L === q.answer) cls += ' correct';
        else if (userAns[key] === L) cls += ' wrong';
      }
      return `<label class="${cls}"><input type="radio" name="q_${key}" value="${L}" ${userAns[key]===L?'checked':''} onchange="userAns['${key}']='${L}'"> ${L}) ${esc(o)}</label>`;
    }).join('');
  } else {
    const selOpts = [''].concat(labels.slice(0, q.part === 'cloze' ? 15 : 12));
    optsHtml = `<select onchange="userAns['${key}']=this.value">` +
      selOpts.map(v => `<option value="${v}" ${userAns[key]===v?'selected':''}>${v || '--选填--'}</option>`).join('') +
      `</select>`;
  }
  let expHtml = '';
  if (submitted) {
    const ok = userAns[key] === q.answer;
    const exp = typeof q.explain === 'object'
      ? Object.entries(q.explain).map(([k,v]) => `<div><b>【${esc(k)}】</b>${esc(v)}</div>`).join('')
      : esc(q.explain || '');
    expHtml = `<div class="exp"><div><b>结果：</b>${ok ? '✅ 正确' : '❌ 错误'} · 标准答案：<b>${esc(q.answer)}</b></div>${exp}</div>`;
  }
  return `<div class="q"><div class="q-stem">${q.no}. ${hideStem && !submitted ? '(请听录音作答)' : esc(q.stem || '')} ${q.type ? `<span class="tag">${esc(q.type)}</span>`:''}</div>${optsHtml}${expHtml}</div>`;
}
function renderMain() {
  const main = document.getElementById('main');
  if (mode === 'exam') {
    const pid = document.getElementById('sel-paper').value;
    const p = BANK.find(x => x.id === pid);
    renderAudioBar(p);
    const lq = p.questions.filter(q => q.part === 'listening').map(q => renderObjectiveQ(p.id, q, true)).join('');
    const cq = p.questions.filter(q => q.part === 'cloze').map(q => renderObjectiveQ(p.id, q, false)).join('');
    const mq = p.questions.filter(q => q.part === 'matching').map(q => renderObjectiveQ(p.id, q, false)).join('');
    const rq = p.questions.filter(q => q.part === 'reading').map(q => renderObjectiveQ(p.id, q, false)).join('');
    const wb = Object.entries(p.cloze.wordBank).sort().map(([k,v]) => `<div><b>${k})</b> ${esc(v)}</div>`).join('');
    const mp = p.matching.paragraphs.map(pr => `[${pr.label}] ${pr.text}`).join('\n\n');
    main.innerHTML = `
      <div class="card"><h3>Part I Writing</h3><p>${esc(p.writing.directions)}</p>${submitted?`<div class="exp"><b>范文：</b>${esc(p.writing.model)}</div>`:''}</div>
      <div class="card"><h3>Part II Listening (1–25)</h3>${lq}</div>
      <div class="card"><h3>Part III Section A 选词填空 (26–35)</h3><div class="passage">${esc(p.cloze.passage)}</div><div class="wb">${wb}</div>${cq}</div>
      <div class="card"><h3>Part III Section B 长篇阅读 (36–45)</h3><div class="passage">${esc(p.matching.title ? p.matching.title + '\n\n' : '')}${esc(mp)}</div>${mq}</div>
      <div class="card"><h3>Part III Section C 仔细阅读 (46–55)</h3>
        <div class="passage">${esc(p.readingPassages[0].paragraphs.join('\n\n'))}</div>
        <div class="passage">${esc(p.readingPassages[1].paragraphs.join('\n\n'))}</div>${rq}</div>
      <div class="card"><h3>Part IV Translation</h3><p>${esc(p.translation.source)}</p>${submitted?`<div class="exp"><b>参考译文：</b>${esc(p.translation.reference)}</div>`:''}</div>`;
  } else if (mode === 'topic') {
    const t = document.getElementById('sel-topic').value;
    const rev = [...BANK].reverse();
    const list = t === 'listening' ? rev.filter(p => !p.listeningSharedWith) : rev;
    const selIdx = document.getElementById('sel-topic-idx');
    if (selIdx.options.length !== list.length) {
      selIdx.innerHTML = list.map((p, i) => `<option value="${i}">${esc(p.label)} ${esc(p.setLabel)}</option>`).join('');
    }
    const p = list[Number(selIdx.value) || 0];
    if (t === 'listening') renderAudioBar(p); else document.getElementById('audio-container').innerHTML = '';
    if (t === 'writing') {
      main.innerHTML = `<div class="card"><h3>${esc(p.label)} ${esc(p.setLabel)} 写作</h3><p>${esc(p.writing.directions)}</p>${submitted?`<div class="exp">${esc(p.writing.model)}</div>`:''}</div>`;
    } else if (t === 'translation') {
      main.innerHTML = `<div class="card"><h3>${esc(p.label)} ${esc(p.setLabel)} 翻译</h3><p>${esc(p.translation.source)}</p>${submitted?`<div class="exp">${esc(p.translation.reference)}</div>`:''}</div>`;
    } else if (t === 'cloze') {
      const wb = Object.entries(p.cloze.wordBank).sort().map(([k,v]) => `<div><b>${k})</b> ${esc(v)}</div>`).join('');
      const qs = p.questions.filter(q => q.part === 'cloze').map(q => renderObjectiveQ(p.id, q, false)).join('');
      main.innerHTML = `<div class="card"><div class="passage">${esc(p.cloze.passage)}</div><div class="wb">${wb}</div>${qs}</div>`;
    } else if (t === 'matching') {
      const mp = p.matching.paragraphs.map(pr => `[${pr.label}] ${pr.text}`).join('\n\n');
      const qs = p.questions.filter(q => q.part === 'matching').map(q => renderObjectiveQ(p.id, q, false)).join('');
      main.innerHTML = `<div class="card"><div class="passage">${esc(mp)}</div>${qs}</div>`;
    } else if (t === 'reading') {
      const qs1 = p.questions.filter(q => q.part === 'reading' && q.no <= 50).map(q => renderObjectiveQ(p.id, q, false)).join('');
      const qs2 = p.questions.filter(q => q.part === 'reading' && q.no >= 51).map(q => renderObjectiveQ(p.id, q, false)).join('');
      main.innerHTML = `<div class="card"><h4>Passage 1</h4><div class="passage">${esc(p.readingPassages[0].paragraphs.join('\n\n'))}</div>${qs1}</div>
        <div class="card"><h4>Passage 2</h4><div class="passage">${esc(p.readingPassages[1].paragraphs.join('\n\n'))}</div>${qs2}</div>`;
    } else if (t === 'listening') {
      const qs = p.questions.filter(q => q.part === 'listening').map(q => renderObjectiveQ(p.id, q, true)).join('');
      main.innerHTML = `<div class="card">${qs}</div>`;
    }
  } else {
    const wb = getWrongBook();
    const keys = Object.keys(wb);
    if (!keys.length) { main.innerHTML = '<div class="card">暂无错题，快去刷题吧！</div>'; return; }
    main.innerHTML = keys.map(k => {
      const item = wb[k];
      return `<div class="card"><div><b>${esc(item.paperLabel)} · Q${item.no} (${esc(item.part)})</b></div><p>${esc(item.stem)}</p><div class="exp">你的选择：${esc(item.userAns)} | 正确答案：<b>${esc(item.answer)}</b></div></div>`;
    }).join('');
  }
}
function submitAnswers() {
  submitted = true;
  const wb = getWrongBook();
  for (const p of BANK) {
    for (const q of p.questions) {
      const key = p.id + '_' + q.no;
      if (userAns[key] && userAns[key] !== q.answer) {
        wb[key] = { paperLabel: p.label + ' ' + p.setLabel, no: q.no, part: q.part, stem: q.stem || '', userAns: userAns[key], answer: q.answer };
      }
    }
  }
  saveWrongBook(wb);
  renderMain();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
saveWrongBook(getWrongBook());
renderToolbar();
renderMain();
</script>
</body>
</html>
"""


def main():
    WEB_DIR.mkdir(parents=True, exist_ok=True)
    bank = json.loads(BANK_PATH.read_text(encoding="utf-8"))
    (WEB_DIR / "data.js").write_text(
        "window.CET4_STUDY_BANK = " + json.dumps(bank, ensure_ascii=False) + ";\n",
        encoding="utf-8",
    )
    (WEB_DIR / "index.html").write_text(INDEX_HTML, encoding="utf-8")
    build_study_plan(bank)
    print("SUCCESS: Webapp & 00_刷题总览与打卡计划.md generated.")


if __name__ == "__main__":
    main()
