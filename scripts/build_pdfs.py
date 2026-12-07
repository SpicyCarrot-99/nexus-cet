#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Build 50 print-grade A4 PDFs for CET-4 past 3 years:
  - 18 Pure Exam PDFs (01_整套真题PDF/纯试题卷/)
  - 18 Answer & Analysis PDFs (01_整套真题PDF/答案解析卷/)
  - 14 Topic-Focused Practice & Analysis PDFs (02_题型专项训练/)
Rendered via Chrome Headless --print-to-pdf.
"""

import html
import json
import os
import re
import shutil
import subprocess
import tempfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(r"e:\gemini\工作与学习\CET4_近三年真题刷题库")
BANK_PATH = ROOT / "scripts" / "data" / "cet4_bank.json"
HTML_CACHE = ROOT / "scripts" / "_html_cache"

EXAM_Q_DIR = ROOT / "01_整套真题PDF" / "纯试题卷"
EXAM_A_DIR = ROOT / "01_整套真题PDF" / "答案解析卷"
TOPIC_ROOT = ROOT / "02_题型专项训练"

CHROME_CANDIDATES = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
]


def find_browser() -> str:
    for p in CHROME_CANDIDATES:
        if os.path.exists(p):
            return p
    raise FileNotFoundError("Chrome or Edge not found.")


BROWSER = find_browser()


def esc(s) -> str:
    return html.escape("" if s is None else str(s))


def sec_to_mmss(sec: float) -> str:
    m = int(sec // 60)
    s = int(round(sec % 60))
    if s == 60:
        m += 1
        s = 0
    return f"{m:02d}:{s:02d}"


def fmt_cloze_passage(text: str) -> str:
    # Replace __(26)__ or __26__ with clean underlined blank
    t = esc(text)
    t = re.sub(r"__\((\d+)\)__", r'<span class="blank">(\1)</span>', t)
    t = re.sub(r"__(\d+)__", r'<span class="blank">(\1)</span>', t)
    paras = [f"<p>{p.strip()}</p>" for p in t.split("\n") if p.strip()]
    return "\n".join(paras)


def base_css(header_title: str) -> str:
    return f"""
@page {{
  size: A4;
  margin: 16mm 15mm 18mm 15mm;
  @top-center {{
    content: "{header_title}";
    font-family: "Microsoft YaHei", sans-serif;
    font-size: 8pt;
    color: #666;
  }}
  @bottom-center {{
    content: "第 " counter(page) " 页 / 共 " counter(pages) " 页";
    font-family: "Microsoft YaHei", sans-serif;
    font-size: 8pt;
    color: #666;
  }}
}}
* {{ box-sizing: border-box; }}
body {{
  font-family: "Times New Roman", Georgia, "Microsoft YaHei", serif;
  font-size: 10pt;
  line-height: 1.55;
  color: #1a1a1a;
  margin: 0;
  padding: 0;
}}
h1, h2, h3, h4, .zh, .meta-bar, .badge, .ans-grid {{
  font-family: "Microsoft YaHei", "SimHei", sans-serif;
}}
.doc-header {{
  border-bottom: 2px solid #1e3a5f;
  padding-bottom: 8px;
  margin-bottom: 12px;
}}
.doc-title {{
  font-size: 15pt;
  font-weight: 700;
  color: #1e3a5f;
  margin: 0 0 4px 0;
  text-align: center;
}}
.doc-sub {{
  font-size: 9.5pt;
  color: #444;
  text-align: center;
  margin: 0;
}}
.meta-bar {{
  display: flex;
  justify-content: space-between;
  background: #f4f6f9;
  border: 1px solid #d0d7de;
  border-radius: 4px;
  padding: 6px 10px;
  margin: 8px 0 12px 0;
  font-size: 8.8pt;
  color: #333;
}}
.notice-box {{
  background: #fff8e6;
  border-left: 3px solid #d97706;
  padding: 6px 10px;
  font-size: 8.8pt;
  margin-bottom: 10px;
  font-family: "Microsoft YaHei", sans-serif;
}}
.part-title {{
  font-size: 11.5pt;
  font-weight: 700;
  color: #1e3a5f;
  border-left: 4px solid #1e3a5f;
  padding-left: 8px;
  margin: 14px 0 6px 0;
  break-after: avoid;
}}
.sec-title {{
  font-size: 10pt;
  font-weight: 700;
  color: #2c4a70;
  margin: 10px 0 5px 0;
  break-after: avoid;
}}
.directions {{
  font-style: italic;
  color: #333;
  margin-bottom: 8px;
  font-size: 9.5pt;
}}
.passage-box {{
  background: #fafbfc;
  border: 1px solid #e1e4e8;
  border-radius: 4px;
  padding: 10px 12px;
  margin-bottom: 10px;
  text-align: justify;
}}
.passage-box p {{
  margin: 0 0 6px 0;
  text-indent: 1.5em;
}}
.passage-box p:last-child {{ margin-bottom: 0; }}
.blank {{
  display: inline-block;
  min-width: 44px;
  border-bottom: 1px solid #222;
  text-align: center;
  font-weight: 700;
  margin: 0 2px;
}}
.word-bank {{
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px 12px;
  border: 1px solid #b8c2cc;
  padding: 8px 12px;
  margin: 8px 0 12px 0;
  background: #fff;
  font-size: 9.5pt;
  break-inside: avoid;
}}
.q-block {{
  margin-bottom: 7px;
  break-inside: avoid;
  page-break-inside: avoid;
}}
.q-stem {{
  font-weight: 600;
  margin-bottom: 2px;
}}
.opts {{
  padding-left: 14px;
  font-size: 9.5pt;
}}
.opt-line {{
  margin: 1px 0;
}}
.opts-2col {{
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 2px 14px;
  padding-left: 14px;
  font-size: 9.5pt;
}}
.match-item {{
  margin-bottom: 6px;
  break-inside: avoid;
}}
.match-box {{
  display: inline-block;
  width: 24px;
  border-bottom: 1px solid #222;
  margin-right: 6px;
  text-align: center;
}}
.writing-lines {{
  margin-top: 8px;
  break-inside: avoid;
}}
.w-line {{
  height: 22px;
  border-bottom: 1px dashed #bbb;
}}
.page-break {{
  break-before: page;
  page-break-before: always;
}}
/* Analysis styles */
.ans-grid {{
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 4px;
  margin: 8px 0 12px 0;
  font-size: 8.8pt;
  break-inside: avoid;
}}
.ans-cell {{
  border: 1px solid #d0d7de;
  padding: 3px 6px;
  background: #f8fafc;
}}
.ans-table {{
  width: 100%;
  border-collapse: collapse;
  font-size: 8.8pt;
  margin: 6px 0 12px 0;
  font-family: "Microsoft YaHei", sans-serif;
  break-inside: avoid;
}}
.ans-table th, .ans-table td {{
  border: 1px solid #d0d7de;
  padding: 4px 6px;
  text-align: left;
}}
.ans-table th {{ background: #eef2f7; }}
.exp-block {{
  border: 1px solid #e2e8f0;
  border-radius: 4px;
  padding: 7px 10px;
  margin-bottom: 8px;
  background: #fff;
  break-inside: avoid;
}}
.exp-head {{
  font-family: "Microsoft YaHei", sans-serif;
  font-weight: 700;
  color: #1e3a5f;
  margin-bottom: 3px;
}}
.badge {{
  display: inline-block;
  background: #e0ecff;
  color: #1e40af;
  font-size: 8pt;
  padding: 1px 6px;
  border-radius: 3px;
  margin-left: 6px;
  font-weight: 600;
}}
.exp-detail {{
  font-family: "Microsoft YaHei", sans-serif;
  font-size: 9pt;
  color: #2d3748;
  margin-top: 3px;
}}
.exp-detail div {{ margin: 2px 0; }}
.model-box {{
  background: #f8fafc;
  border: 1px solid #cbd5e1;
  padding: 8px 12px;
  border-radius: 4px;
  margin-bottom: 8px;
  break-inside: avoid;
}}
"""


def wrap_html(title: str, header_title: str, body_html: str) -> str:
    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>{esc(title)}</title>
<style>{base_css(header_title)}</style>
</head>
<body>
{body_html}
</body>
</html>"""


def render_word_bank(wb: dict) -> str:
    keys = sorted(wb.keys())
    items = [f"<div><b>{esc(k)})</b> {esc(wb[k])}</div>" for k in keys]
    return f'<div class="word-bank">{"".join(items)}</div>'


def render_listening_options_only(q: dict) -> str:
    opts = q.get("options", [])
    labels = ["A", "B", "C", "D"]
    opt_html = "".join(f'<div class="opt-line">{labels[i]}) {esc(opts[i])}</div>' for i in range(min(4, len(opts))))
    return f'<div class="q-block"><div class="q-stem">{q["no"]}.</div><div class="opts">{opt_html}</div></div>'


def render_reading_question_only(q: dict) -> str:
    opts = q.get("options", [])
    labels = ["A", "B", "C", "D"]
    opt_html = "".join(f'<div class="opt-line">{labels[i]}) {esc(opts[i])}</div>' for i in range(min(4, len(opts))))
    return f'<div class="q-block"><div class="q-stem">{q["no"]}. {esc(q["stem"])}</div><div class="opts">{opt_html}</div></div>'


def build_pure_exam_html(paper: dict) -> str:
    title = f"CET4 {paper['label']} {paper['setLabel']} 试题卷"
    notice = ""
    if paper["listeningSharedWith"]:
        y, m, s = paper["listeningSharedWith"].split("-")
        notice = f'<div class="notice-box">注：本卷 Part II 听力与 <b>{y}年{m}月 第{s}套</b> 共用同一套录音（音频文件：<code>{esc(paper["audio"]["mp3File"])}</code>）。</div>'

    # Writing
    w_lines = '<div class="writing-lines">' + ('<div class="w-line"></div>' * 12) + "</div>"
    writing_html = f"""
    <div class="part-title">Part I &nbsp; Writing (30 minutes)</div>
    <div class="directions">{esc(paper['writing']['directions'])}</div>
    {w_lines}
    """

    # Listening (options only, zero stems!)
    lq = [q for q in paper["questions"] if q["part"] == "listening"]
    sec_a = "".join(render_listening_options_only(q) for q in lq if 1 <= q["no"] <= 7)
    sec_b = "".join(render_listening_options_only(q) for q in lq if 8 <= q["no"] <= 15)
    sec_c = "".join(render_listening_options_only(q) for q in lq if 16 <= q["no"] <= 25)
    listening_html = f"""
    <div class="part-title">Part II &nbsp; Listening Comprehension (25 minutes)</div>
    <div class="sec-title">Section A (Questions 1 to 7)</div>
    {sec_a}
    <div class="sec-title">Section B (Questions 8 to 15)</div>
    {sec_b}
    <div class="sec-title">Section C (Questions 16 to 25)</div>
    {sec_c}
    """

    # Cloze
    cloze_html = f"""
    <div class="part-title">Part III &nbsp; Reading Comprehension (40 minutes)</div>
    <div class="sec-title">Section A (Questions 26 to 35) — 选词填空</div>
    <div class="passage-box">{fmt_cloze_passage(paper['cloze']['passage'])}</div>
    {render_word_bank(paper['cloze']['wordBank'])}
    """

    # Matching
    m_paras = "".join(
        f"<p><b>[{esc(p['label'])}]</b> {esc(p['text'])}</p>" if p["label"] else f"<p>{esc(p['text'])}</p>"
        for p in paper["matching"]["paragraphs"]
    )
    m_qs = "".join(
        f'<div class="match-item"><span class="match-box"></span><b>{q["no"]}.</b> {esc(q["stem"])}</div>'
        for q in paper["questions"] if q["part"] == "matching"
    )
    m_title = f'<div style="font-weight:700;text-align:center;margin-bottom:6px;">{esc(paper["matching"]["title"])}</div>' if paper["matching"]["title"] else ""
    matching_html = f"""
    <div class="sec-title">Section B (Questions 36 to 45) — 长篇阅读信息匹配</div>
    <div class="passage-box">{m_title}{m_paras}</div>
    {m_qs}
    """

    # Reading Section C
    r1_paras = "".join(f"<p>{esc(p)}</p>" for p in paper["readingPassages"][0]["paragraphs"])
    r2_paras = "".join(f"<p>{esc(p)}</p>" for p in paper["readingPassages"][1]["paragraphs"])
    r1_qs = "".join(render_reading_question_only(q) for q in paper["questions"] if q["part"] == "reading" and q["no"] <= 50)
    r2_qs = "".join(render_reading_question_only(q) for q in paper["questions"] if q["part"] == "reading" and q["no"] >= 51)
    reading_html = f"""
    <div class="sec-title">Section C (Questions 46 to 55) — 仔细阅读</div>
    <div><b>Passage One (Questions 46 to 50)</b></div>
    <div class="passage-box">{r1_paras}</div>
    {r1_qs}
    <div style="margin-top:10px;"><b>Passage Two (Questions 51 to 55)</b></div>
    <div class="passage-box">{r2_paras}</div>
    {r2_qs}
    """

    # Translation
    t_lines = '<div class="writing-lines">' + ('<div class="w-line"></div>' * 10) + "</div>"
    trans_html = f"""
    <div class="part-title">Part IV &nbsp; Translation (30 minutes)</div>
    <div class="directions">{esc(paper['translation']['directions'])}</div>
    <div class="passage-box zh" style="text-indent:2em;">{esc(paper['translation']['source'])}</div>
    {t_lines}
    """

    body = f"""
    <div class="doc-header">
      <div class="doc-title">全国大学英语四级考试（CET-4）真题试卷</div>
      <div class="doc-sub">{esc(paper['label'])} · {esc(paper['setLabel'])}（纯试题卷 · 限时 125 分钟）</div>
    </div>
    <div class="meta-bar">
      <span>练习日期：____年__月__日</span>
      <span>实际用时：____分钟</span>
      <span>客观题得分：____ / 55</span>
    </div>
    {notice}
    {writing_html}
    {listening_html}
    {cloze_html}
    {matching_html}
    {reading_html}
    {trans_html}
    """
    return wrap_html(title, title, body)


def fmt_explain_dict(exp) -> str:
    if isinstance(exp, dict):
        return "".join(f'<div><b>【{esc(k)}】</b>{esc(v)}</div>' for k, v in exp.items() if v)
    return f"<div>{esc(exp)}</div>" if exp else ""


def build_exam_analysis_html(paper: dict) -> str:
    title = f"CET4 {paper['label']} {paper['setLabel']} 答案与精解"
    qs = paper["questions"]

    # Quick answer grid
    cells = [f'<div class="ans-cell"><b>{q["no"]}.</b> {esc(q["answer"])}</div>' for q in qs]
    ans_grid = f'<div class="ans-grid">{"".join(cells)}</div>'

    # Audio timestamp table
    pieces = paper["audio"].get("pieces", [])
    piece_rows = "".join(
        f'<tr><td>{esc(pc["label"])}</td><td>{sec_to_mmss(pc["start"])} – {sec_to_mmss(pc["end"])}</td></tr>'
        for pc in pieces
    )
    audio_table = f"""
    <table class="ans-table">
      <thead><tr><th>听力分段（音频：{esc(paper['audio']['mp3File'])}）</th><th>时间戳</th></tr></thead>
      <tbody>{piece_rows}</tbody>
    </table>
    """

    # Writing
    w = paper["writing"]
    outline_html = ""
    if w.get("outline"):
        if isinstance(w["outline"], list):
            outline_html = "<div><b>【写作提纲】</b>" + " | ".join(esc(x) for x in w["outline"]) + "</div>"
        else:
            outline_html = f"<div><b>【写作提纲】</b>{esc(w['outline'])}</div>"
    writing_html = f"""
    <div class="part-title">Part I &nbsp; Writing 范文与提纲</div>
    <div class="model-box">
      <div><b>【高分范文】</b></div>
      <div>{esc(w.get('model',''))}</div>
      <div class="exp-detail" style="margin-top:6px;">
        <div><b>【中文译文】</b>{esc(w.get('modelZh',''))}</div>
        {outline_html}
      </div>
    </div>
    """

    # Listening
    l_blocks = []
    for q in [x for x in qs if x["part"] == "listening"]:
        opts = q.get("options") or []
        ozh = q.get("optionsZh") or []
        labels = ["A", "B", "C", "D"]
        opt_lines = "".join(
            f"<div>{labels[i]}) {esc(opts[i])} <span style='color:#555;'>({esc(ozh[i]) if i < len(ozh) else ''})</span></div>"
            for i in range(min(4, len(opts)))
        )
        l_blocks.append(f"""
        <div class="exp-block">
          <div class="exp-head">Q{q['no']} 答案：{esc(q['answer'])} <span class="badge">{esc(q.get('section',''))} · {esc(q.get('type',''))}</span></div>
          <div><b>录音问题：</b>{esc(q.get('stem',''))} <span style="color:#555;">({esc(q.get('stemZh',''))})</span></div>
          <div class="exp-detail">{opt_lines}{fmt_explain_dict(q.get('explain'))}</div>
        </div>
        """)

    # Cloze
    c_blocks = []
    for q in [x for x in qs if x["part"] == "cloze"]:
        c_blocks.append(f"""
        <div class="exp-block">
          <div class="exp-head">Q{q['no']} 答案：{esc(q['answer'])} ({esc(q.get('answerText',''))}) <span class="badge">{esc(q.get('pos',''))}</span></div>
          <div class="exp-detail">{fmt_explain_dict(q.get('explain'))}</div>
        </div>
        """)

    # Matching
    m_blocks = []
    for q in [x for x in qs if x["part"] == "matching"]:
        m_blocks.append(f"""
        <div class="exp-block">
          <div class="exp-head">Q{q['no']} 答案：{esc(q['answer'])} <span class="badge">锚点：{esc(q.get('anchor',''))}</span></div>
          <div>{esc(q.get('stem',''))}</div>
          <div class="exp-detail">{fmt_explain_dict(q.get('explain'))}</div>
        </div>
        """)

    # Reading
    r_blocks = []
    for q in [x for x in qs if x["part"] == "reading"]:
        r_blocks.append(f"""
        <div class="exp-block">
          <div class="exp-head">Q{q['no']} 答案：{esc(q['answer'])} <span class="badge">{esc(q.get('type',''))}</span></div>
          <div><b>{esc(q.get('stem',''))}</b> <span style="color:#555;">({esc(q.get('stemZh',''))})</span></div>
          <div class="exp-detail">{fmt_explain_dict(q.get('explain'))}</div>
        </div>
        """)

    # Translation
    tr = paper["translation"]
    sents_html = ""
    if isinstance(tr.get("sentences"), list):
        for idx, st in enumerate(tr["sentences"], 1):
            if isinstance(st, dict):
                sents_html += f"<div style='margin-top:5px;'><b>第{idx}句：</b>{esc(st.get('zh',''))}<br/><b>参考译法：</b>{esc(st.get('target',''))}<br/><span style='color:#444;'>{esc(st.get('grammar',''))}</span></div>"
    trans_html = f"""
    <div class="part-title">Part IV &nbsp; Translation 参考译文与逐句精讲</div>
    <div class="model-box">
      <div><b>【参考译文】</b>{esc(tr.get('reference',''))}</div>
      <div class="exp-detail">{sents_html}</div>
    </div>
    """

    body = f"""
    <div class="doc-header">
      <div class="doc-title">全国大学英语四级考试（CET-4）答案与逐题精解</div>
      <div class="doc-sub">{esc(paper['label'])} · {esc(paper['setLabel'])}</div>
    </div>
    <div class="part-title">客观题速查答案卡（1–55题）</div>
    {ans_grid}
    {audio_table}
    {writing_html}
    <div class="part-title">Part II &nbsp; Listening 逐题精解（1–25题）</div>
    {"".join(l_blocks)}
    <div class="part-title">Part III Section A &nbsp; 选词填空精解（26–35题）</div>
    {"".join(c_blocks)}
    <div class="part-title">Part III Section B &nbsp; 长篇阅读精解（36–45题）</div>
    {"".join(m_blocks)}
    <div class="part-title">Part III Section C &nbsp; 仔细阅读精解（46–55题）</div>
    {"".join(r_blocks)}
    {trans_html}
    """
    return wrap_html(title, title, body)


def build_topic_pdfs(papers_newest_first: list) -> list[tuple[str, str, Path]]:
    jobs = []  # (html_name, html_content, out_pdf_path)

    # 1. Writing
    w_dir = TOPIC_ROOT / "01_写作专项_Writing"
    w_dir.mkdir(parents=True, exist_ok=True)
    w_q_items = []
    w_a_items = []
    for i, p in enumerate(papers_newest_first, 1):
        w_q_items.append(f"""
        <div class="q-block" style="margin-bottom:14px;">
          <div class="meta-bar"><span><b>第 {i} 篇</b> · 来源：{esc(p['label'])} {esc(p['setLabel'])}</span><span>建议用时：30分钟</span><span>实际用时：___分钟</span></div>
          <div class="directions">{esc(p['writing']['directions'])}</div>
          <div class="writing-lines">{'<div class="w-line"></div>' * 11}</div>
        </div>
        """)
        w_a_items.append(f"""
        <div class="model-box">
          <div class="exp-head">第 {i} 篇 · {esc(p['label'])} {esc(p['setLabel'])}</div>
          <div>{esc(p['writing'].get('model',''))}</div>
          <div class="exp-detail" style="margin-top:5px;"><b>【中文译文】</b>{esc(p['writing'].get('modelZh',''))}</div>
        </div>
        """)
    jobs.append(("topic_writing_q", wrap_html("写作专项刷题册", "CET-4 近三年写作专项刷题册（18篇）",
        f'<div class="doc-header"><div class="doc-title">CET-4 近三年写作专项刷题册（18篇）</div><div class="doc-sub">2023年12月 – 2026年6月 · 按最新年份倒序</div></div>{"".join(w_q_items)}'),
        w_dir / "CET4近三年_写作专项_刷题册(18篇).pdf"))
    jobs.append(("topic_writing_a", wrap_html("写作专项范文解析册", "CET-4 近三年写作专项范文与提纲解析册",
        f'<div class="doc-header"><div class="doc-title">CET-4 近三年写作专项范文与提纲解析册</div><div class="doc-sub">共18篇高分范文与译文</div></div>{"".join(w_a_items)}'),
        w_dir / "CET4近三年_写作专项_范文与提纲解析册.pdf"))

    # 2. Listening (deduplicated 12 sets)
    l_dir = TOPIC_ROOT / "02_听力专项_Listening"
    l_dir.mkdir(parents=True, exist_ok=True)
    unique_l_papers = [p for p in papers_newest_first if not p["listeningSharedWith"]]
    assert len(unique_l_papers) == 12

    sec_specs = [
        ("Section A", "短篇新闻", range(1, 8), [(0, "第1篇 (1-2题)"), (1, "第2篇 (3-4题)"), (2, "第3篇 (5-7题)")],
         "CET4近三年_听力专项_SectionA短篇新闻_刷题册(36篇84题).pdf"),
        ("Section B", "长对话", range(8, 16), [(3, "第1篇 (8-11题)"), (4, "第2篇 (12-15题)")],
         "CET4近三年_听力专项_SectionB长对话_刷题册(24篇96题).pdf"),
        ("Section C", "听力篇章", range(16, 26), [(5, "第1篇 (16-18题)"), (6, "第2篇 (19-21题)"), (7, "第3篇 (22-25题)")],
         "CET4近三年_听力专项_SectionC听力篇章_刷题册(36篇120题).pdf"),
    ]
    l_ans_sections = []
    for sec_name, sec_zh, q_range, piece_defs, fname in sec_specs:
        q_blocks = []
        a_blocks = []
        for p in unique_l_papers:
            pieces = p["audio"].get("pieces", [])
            ts_str = " | ".join(
                f"{lbl}: {sec_to_mmss(pieces[idx]['start'])}–{sec_to_mmss(pieces[idx]['end'])}"
                for idx, lbl in piece_defs if idx < len(pieces)
            )
            lqs = [q for q in p["questions"] if q["part"] == "listening" and q["no"] in q_range]
            opts_html = "".join(render_listening_options_only(q) for q in lqs)
            q_blocks.append(f"""
            <div style="margin-bottom:12px;">
              <div class="meta-bar"><span><b>{esc(p['label'])} {esc(p['setLabel'])}</b> · 音频：<code>{esc(p['audio']['mp3File'])}</code></span><span>错题：___/{len(lqs)}</span></div>
              <div class="notice-box" style="margin-bottom:6px;">分篇时间戳：{esc(ts_str)}</div>
              {opts_html}
            </div>
            """)
            ans_cards = []
            for q in lqs:
                ans_cards.append(f"""
                <div class="exp-block">
                  <div class="exp-head">{esc(p['label'])} {esc(p['setLabel'])} · Q{q['no']} 答案：{esc(q['answer'])}</div>
                  <div><b>问题：</b>{esc(q.get('stem',''))}</div>
                  <div class="exp-detail">{fmt_explain_dict(q.get('explain'))}</div>
                </div>
                """)
            a_blocks.append("".join(ans_cards))
        jobs.append((f"topic_listen_{sec_name.replace(' ','')}", wrap_html(f"听力{sec_zh}刷题册", f"CET-4 近三年听力专项 · {sec_name} {sec_zh}",
            f'<div class="doc-header"><div class="doc-title">CET-4 近三年听力专项 · {sec_name} {sec_zh}刷题册</div><div class="doc-sub">已自动剔除第3套重复听力 · 保留12套独立真题</div></div>{"".join(q_blocks)}'),
            l_dir / fname))
        l_ans_sections.append(f'<div class="part-title">{sec_name} · {sec_zh}答案与精解</div>{"".join(a_blocks)}')

    jobs.append(("topic_listen_ans", wrap_html("听力专项答案与精解册", "CET-4 近三年听力专项答案与精解册（300题）",
        f'<div class="doc-header"><div class="doc-title">CET-4 近三年听力专项答案与精解册</div><div class="doc-sub">12套独立听力 · 共300题逐题精解</div></div>{"".join(l_ans_sections)}'),
        l_dir / "CET4近三年_听力专项_答案与精解册(含音频分段时间戳).pdf"))

    # 3. Cloze
    c_dir = TOPIC_ROOT / "03_选词填空专项_SectionA"
    c_dir.mkdir(parents=True, exist_ok=True)
    c_q, c_a = [], []
    for i, p in enumerate(papers_newest_first, 1):
        c_q.append(f"""
        <div style="margin-bottom:14px;">
          <div class="meta-bar"><span><b>第 {i} 篇</b> · {esc(p['label'])} {esc(p['setLabel'])}</span><span>建议用时：7–8分钟</span><span>得分：___/10</span></div>
          <div class="passage-box">{fmt_cloze_passage(p['cloze']['passage'])}</div>
          {render_word_bank(p['cloze']['wordBank'])}
        </div>
        """)
        cqs = [q for q in p["questions"] if q["part"] == "cloze"]
        c_a.append(f'<div class="sec-title">第 {i} 篇 · {esc(p["label"])} {esc(p["setLabel"])}</div>' + "".join(
            f'<div class="exp-block"><div class="exp-head">Q{q["no"]} 答案：{esc(q["answer"])} ({esc(q.get("answerText",""))}) <span class="badge">{esc(q.get("pos",""))}</span></div><div class="exp-detail">{fmt_explain_dict(q.get("explain"))}</div></div>'
            for q in cqs
        ))
    jobs.append(("topic_cloze_q", wrap_html("选词填空专项刷题册", "CET-4 近三年选词填空专项刷题册（18篇180题）",
        f'<div class="doc-header"><div class="doc-title">CET-4 近三年选词填空专项刷题册（18篇180题）</div></div>{"".join(c_q)}'),
        c_dir / "CET4近三年_选词填空专项_刷题册(18篇180题).pdf"))
    jobs.append(("topic_cloze_a", wrap_html("选词填空专项精解册", "CET-4 近三年选词填空专项答案与词性精解册",
        f'<div class="doc-header"><div class="doc-title">CET-4 近三年选词填空专项答案与词性精解册</div></div>{"".join(c_a)}'),
        c_dir / "CET4近三年_选词填空专项_答案与词性精解册.pdf"))

    # 4. Matching
    m_dir = TOPIC_ROOT / "04_长篇阅读专项_SectionB"
    m_dir.mkdir(parents=True, exist_ok=True)
    m_q, m_a = [], []
    for i, p in enumerate(papers_newest_first, 1):
        m_paras = "".join(f"<p><b>[{esc(pr['label'])}]</b> {esc(pr['text'])}</p>" for pr in p["matching"]["paragraphs"])
        m_title = f'<div style="font-weight:700;text-align:center;margin-bottom:6px;">{esc(p["matching"]["title"])}</div>' if p["matching"]["title"] else ""
        mqs = [q for q in p["questions"] if q["part"] == "matching"]
        m_items = "".join(f'<div class="match-item"><span class="match-box"></span><b>{q["no"]}.</b> {esc(q["stem"])}</div>' for q in mqs)
        m_q.append(f"""
        <div style="margin-bottom:14px;">
          <div class="meta-bar"><span><b>第 {i} 篇</b> · {esc(p['label'])} {esc(p['setLabel'])}</span><span>建议用时：12–15分钟</span><span>得分：___/10</span></div>
          <div class="passage-box">{m_title}{m_paras}</div>
          {m_items}
        </div>
        """)
        m_a.append(f'<div class="sec-title">第 {i} 篇 · {esc(p["label"])} {esc(p["setLabel"])}</div>' + "".join(
            f'<div class="exp-block"><div class="exp-head">Q{q["no"]} 答案：{esc(q["answer"])} <span class="badge">锚点：{esc(q.get("anchor",""))}</span></div><div class="exp-detail">{fmt_explain_dict(q.get("explain"))}</div></div>'
            for q in mqs
        ))
    jobs.append(("topic_match_q", wrap_html("长篇阅读专项刷题册", "CET-4 近三年长篇阅读信息匹配专项刷题册（18篇180题）",
        f'<div class="doc-header"><div class="doc-title">CET-4 近三年长篇阅读信息匹配专项刷题册（18篇180题）</div></div>{"".join(m_q)}'),
        m_dir / "CET4近三年_长篇阅读信息匹配专项_刷题册(18篇180题).pdf"))
    jobs.append(("topic_match_a", wrap_html("长篇阅读专项精解册", "CET-4 近三年长篇阅读信息匹配专项答案与定位精解册",
        f'<div class="doc-header"><div class="doc-title">CET-4 近三年长篇阅读信息匹配专项答案与定位精解册</div></div>{"".join(m_a)}'),
        m_dir / "CET4近三年_长篇阅读信息匹配专项_答案与定位精解册.pdf"))

    # 5. Reading Section C
    r_dir = TOPIC_ROOT / "05_仔细阅读专项_SectionC"
    r_dir.mkdir(parents=True, exist_ok=True)
    r_q, r_a = [], []
    type_counter = Counter()
    p_idx = 0
    for p in papers_newest_first:
        for pass_no, q_slice in [(1, range(46, 51)), (2, range(51, 56))]:
            p_idx += 1
            paras = "".join(f"<p>{esc(pr)}</p>" for pr in p["readingPassages"][pass_no - 1]["paragraphs"])
            rqs = [q for q in p["questions"] if q["part"] == "reading" and q["no"] in q_slice]
            for q in rqs:
                type_counter[q.get("type") or "未分类"] += 1
            r_q.append(f"""
            <div style="margin-bottom:14px;">
              <div class="meta-bar"><span><b>第 {p_idx} 篇</b> · {esc(p['label'])} {esc(p['setLabel'])} Passage {pass_no}</span><span>建议用时：9–10分钟</span><span>得分：___/5</span></div>
              <div class="passage-box">{paras}</div>
              {"".join(render_reading_question_only(q) for q in rqs)}
            </div>
            """)
            r_a.append(f'<div class="sec-title">第 {p_idx} 篇 · {esc(p["label"])} {esc(p["setLabel"])} Passage {pass_no}</div>' + "".join(
                f'<div class="exp-block"><div class="exp-head">Q{q["no"]} 答案：{esc(q["answer"])} <span class="badge">{esc(q.get("type",""))}</span></div><div><b>{esc(q.get("stem",""))}</b></div><div class="exp-detail">{fmt_explain_dict(q.get("explain"))}</div></div>'
                for q in rqs
            ))
    type_rows = "".join(f"<tr><td>{esc(k)}</td><td>{v} 题</td></tr>" for k, v in type_counter.most_common())
    type_summary = f'<table class="ans-table"><thead><tr><th>命题题型</th><th>近三年题量分布（共180题）</th></tr></thead><tbody>{type_rows}</tbody></table>'
    jobs.append(("topic_read_q", wrap_html("仔细阅读专项刷题册", "CET-4 近三年仔细阅读专项刷题册（36篇180题）",
        f'<div class="doc-header"><div class="doc-title">CET-4 近三年仔细阅读专项刷题册（36篇180题）</div></div>{"".join(r_q)}'),
        r_dir / "CET4近三年_仔细阅读专项_刷题册(36篇180题).pdf"))
    jobs.append(("topic_read_a", wrap_html("仔细阅读专项精解册", "CET-4 近三年仔细阅读专项答案与题型精解册",
        f'<div class="doc-header"><div class="doc-title">CET-4 近三年仔细阅读专项答案与题型精解册</div></div>{type_summary}{"".join(r_a)}'),
        r_dir / "CET4近三年_仔细阅读专项_答案与题型精解册(含细节推理主旨标签).pdf"))

    # 6. Translation
    t_dir = TOPIC_ROOT / "06_段落翻译专项_Translation"
    t_dir.mkdir(parents=True, exist_ok=True)
    t_q, t_a = [], []
    for i, p in enumerate(papers_newest_first, 1):
        t_q.append(f"""
        <div class="q-block" style="margin-bottom:14px;">
          <div class="meta-bar"><span><b>第 {i} 篇</b> · {esc(p['label'])} {esc(p['setLabel'])}</span><span>建议用时：25–30分钟</span><span>自评：___/15分</span></div>
          <div class="passage-box zh" style="text-indent:2em;">{esc(p['translation']['source'])}</div>
          <div class="writing-lines">{'<div class="w-line"></div>' * 9}</div>
        </div>
        """)
        tr = p["translation"]
        sents_html = ""
        if isinstance(tr.get("sentences"), list):
            for idx, st in enumerate(tr["sentences"], 1):
                if isinstance(st, dict):
                    sents_html += f"<div><b>第{idx}句：</b>{esc(st.get('zh',''))} → {esc(st.get('target',''))} <span style='color:#444;'>({esc(st.get('grammar',''))})</span></div>"
        t_a.append(f"""
        <div class="model-box">
          <div class="exp-head">第 {i} 篇 · {esc(p['label'])} {esc(p['setLabel'])}</div>
          <div><b>【参考译文】</b>{esc(tr.get('reference',''))}</div>
          <div class="exp-detail" style="margin-top:4px;">{sents_html}</div>
        </div>
        """)
    jobs.append(("topic_trans_q", wrap_html("段落翻译专项刷题册", "CET-4 近三年段落翻译专项刷题册（18篇）",
        f'<div class="doc-header"><div class="doc-title">CET-4 近三年段落翻译专项刷题册（18篇）</div></div>{"".join(t_q)}'),
        t_dir / "CET4近三年_段落翻译专项_刷题册(18篇).pdf"))
    jobs.append(("topic_trans_a", wrap_html("段落翻译专项精解册", "CET-4 近三年段落翻译专项参考译文与逐句精讲册",
        f'<div class="doc-header"><div class="doc-title">CET-4 近三年段落翻译专项参考译文与逐句精讲册</div></div>{"".join(t_a)}'),
        t_dir / "CET4近三年_段落翻译专项_参考译文与逐句精讲册.pdf"))

    return jobs


def render_one_pdf(html_path: Path, pdf_path: Path) -> str:
    if pdf_path.exists() and pdf_path.stat().st_size > 1000:
        return pdf_path.name
    pdf_path.parent.mkdir(parents=True, exist_ok=True)
    prof = Path(tempfile.mkdtemp(prefix="cet4_chrome_"))
    try:
        cmd = [
            BROWSER,
            "--headless=new",
            "--disable-gpu",
            "--no-pdf-header-footer",
            f"--user-data-dir={prof}",
            f"--print-to-pdf={pdf_path}",
            html_path.as_uri(),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
        if res.returncode != 0 or not pdf_path.exists() or pdf_path.stat().st_size < 1000:
            raise RuntimeError(f"PDF render failed for {pdf_path.name}: {res.stderr[:300]}")
        return pdf_path.name
    finally:
        shutil.rmtree(prof, ignore_errors=True)


def main():
    HTML_CACHE.mkdir(parents=True, exist_ok=True)
    EXAM_Q_DIR.mkdir(parents=True, exist_ok=True)
    EXAM_A_DIR.mkdir(parents=True, exist_ok=True)

    bank = json.loads(BANK_PATH.read_text(encoding="utf-8"))
    papers_newest = list(reversed(bank))

    all_jobs = []
    for p in bank:
        y, m, s = p["year"], p["month"], p["set"]
        all_jobs.append((
            f"exam_q_{p['id']}",
            build_pure_exam_html(p),
            EXAM_Q_DIR / f"CET4_{y}年{m}月_第{s}套_试题卷.pdf",
        ))
        all_jobs.append((
            f"exam_a_{p['id']}",
            build_exam_analysis_html(p),
            EXAM_A_DIR / f"CET4_{y}年{m}月_第{s}套_答案解析.pdf",
        ))

    all_jobs.extend(build_topic_pdfs(papers_newest))
    print(f"Prepared {len(all_jobs)} PDF render jobs. Writing HTML cache...")

    html_jobs = []
    for key, content, pdf_path in all_jobs:
        hp = HTML_CACHE / f"{key}.html"
        hp.write_text(content, encoding="utf-8")
        html_jobs.append((hp, pdf_path))

    print(f"Rendering {len(html_jobs)} PDFs with {BROWSER}...")
    with ThreadPoolExecutor(max_workers=3) as pool:
        futs = [pool.submit(render_one_pdf, hp, pdfp) for hp, pdfp in html_jobs]
        done = 0
        for fut in as_completed(futs):
            name = fut.result()
            done += 1
            if done % 10 == 0 or done == len(html_jobs):
                print(f"  Rendered {done}/{len(html_jobs)}: {name}")

    print(f"SUCCESS: All {len(html_jobs)} PDFs generated.")


if __name__ == "__main__":
    main()
