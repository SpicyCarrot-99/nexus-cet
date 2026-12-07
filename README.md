<div align="center">

# NEXUS CET · 大学英语四六级真题精研平台

**覆盖 2023.12 – 2026.06 共 6 次考试 · 18 套 CET-4 + 18 套 CET-6 完整真题**<br/>
集 **纯离线零依赖双模 Web 工作台（v5.2.0）** · **Windows 原生单文件启动器** · **印刷级 A4 试卷 PDF** · **24 套高清听力 MP3** 于一体

[![Version](https://img.shields.io/badge/Version-v5.2.0-2563eb?style=flat-square)](https://github.com/SpicyCarrot-99/nexus-cet/releases/latest)
[![Online Demo](https://img.shields.io/badge/Online_Demo-GitHub_Pages-10b981?style=flat-square&logo=github)](https://spicycarrot-99.github.io/nexus-cet/)
[![Windows Download](https://img.shields.io/badge/Windows-NEXUS--CET.exe-0078d4?style=flat-square&logo=windows)](https://github.com/SpicyCarrot-99/nexus-cet/releases/latest)
[![Papers](https://img.shields.io/badge/CET--4_%26_CET--6-36_Papers-f59e0b?style=flat-square)](#-仓库目录结构)
[![Zero Dependencies](https://img.shields.io/badge/Runtime-Zero_Dependencies-8b5cf6?style=flat-square)](#-快速开始)

</div>

---

## 🚀 快速开始

无需配置 Node.js、数据库或复杂环境，提供以下 **两种零门槛使用方式**：

### 1. 🌐 零安装在线体验
直接打开浏览器即可开始刷题（进度保存在本地浏览器 `localStorage`，支持 JSON 导入导出备份）：
- 👉 **在线工作台**：[https://spicycarrot-99.github.io/nexus-cet/](https://spicycarrot-99.github.io/nexus-cet/)

### 2. 📦 Windows 绿色免安装包（无需 Python，双击 `NEXUS-CET.exe` 即用）
前往 Releases 下载解压，**双击根目录 `NEXUS-CET.exe`** 即可在系统托盘静默启动本地服务（支持 `HTTP Range 206` 听力进度条拖拽、单实例防重复启动、右键托盘菜单一键创建桌面快捷方式）：
- 👉 **下载地址**：[https://github.com/SpicyCarrot-99/nexus-cet/releases/latest](https://github.com/SpicyCarrot-99/nexus-cet/releases/latest)

| 发布包版本 | 体积 | 包含内容 | 适用场景 |
| :--- | :--- | :--- | :--- |
| **Full 完整离线包** | `~520 MB` | `NEXUS-CET.exe` + 完整 Web 工作台 + 36 套真题/解析 PDF + 14 份专项训练 PDF + 四六级去重共 24 套高清听力 MP3 | 彻底断网备考、需要完整听力音频与可打印 PDF 试卷 |
| **Lite 轻量精简版** | `~6 MB` | `NEXUS-CET.exe` + 完整 Web 工作台（含 36 套真题文本、逐题精解、19,999 词离线词典、四大特训引擎、模考与错题本） | 轻量快速下载、仅刷阅读/翻译/写作/词汇，或按需自备音频 |

<details>
<summary>💻 源码克隆与其它启动方式（开发者 / 跨平台）</summary>

- **Windows 源码用户（无黑框）**：双击 `静默启动_无黑框.vbs`，后台自动拉起本地 Range 音频服务并打开浏览器。
- **命令行启动**：双击 `启动刷题网站.bat` 或运行 `python start_server.py`。
- **极简直开**：直接用浏览器打开 `04_本地离线刷题器/index.html`（除部分浏览器下 `file://` 音频跳转受限外，全部功能零外部 CDN 依赖可用）。

</details>

---

## 📸 界面预览截图墙

> 以下截图均来自 **NEXUS CET v5.2.0** 实机运行效果（`1440×920` 桌面端视图）：

| CET-4 战备总览仪表盘 | CET-6 双模切换与独立档案 |
| :---: | :---: |
| ![CET-4 Dashboard](docs/screenshots/dashboard-cet4.png) | ![CET-6 Dashboard](docs/screenshots/dashboard-cet6.png) |

| 翻译主干锻造台（中文提示 + LCS 词级对照） | 干扰项排雷实验室（六大命题陷阱实战） |
| :---: | :---: |
| ![Translation Forge](docs/screenshots/transforge.png) | ![Trap Detector Arena](docs/screenshots/traps.png) |

<div align="center">

**听力精听与逐词听写 LCS 校对（交卷后自动生成高频定位句速览）**

![Listening Studio LCS Diff](docs/screenshots/listening-diff.png)

</div>

---

## ✨ 核心功能矩阵

| 模块 | 核心能力 |
| :--- | :--- |
| **⚡ CET-4 / CET-6 双模秒切** | 侧边栏一键切换四级与六级；题库、听力目录、写作字数标尺（`120–180` vs `150–200`）、模考时长（`125` vs `130` 分钟）与错题/生词进度独立隔离保存，主题与 AI 配置跨模式同步 |
| **📊 战备总览仪表盘** | 考场倒计时、每日 4 步任务清单、710 分制动态估分、SVG 六维能力雷达图、`18×6` 真题全景掌握矩阵（点击直达对应试卷与题型）、35 天学习热力图 |
| **🎧 专业听力精听台** | `Space` 播停、`R` 重播、A-B 句段复读循环、`0.75x–1.25x` 倍速、**逐词听写 LCS 校对**、四级 8 段 / 六级 7 段精准分色；**v5.2 新增**：交卷后自动折叠呈现「本套听力高频定位句速览」 |
| **📖 阅读 / 写作 / 翻译工作台** | 精读双栏对照 + 段落定位；写作支持实时字数统计、5 维离线初评与 BYOK AI 精批；翻译锻造台提供真实中文原题、主干/降级/语法/译文四阶提示与 TTS 朗读；**v5.2 新增**：A4 印刷级 `@media print` 排版与「打印/导出 PDF」一键按钮 |
| **🎮 四大提分特训引擎** | ① **同义替换狙击场**（纯英文 4 选 1 + `5×5` 配对连连看）；② **3 秒词性槽闪电战**（180 题）；③ **翻译主干锻造台**；④ **干扰项排雷实验室**（专攻原词陷阱 / 无中生有 / 偷换概念 / 张冠李戴 / 以偏概全 / 过度推断）。**v5.2 新增**：纯 Web Audio API 零依赖合成音效反馈（侧边栏支持 `🔊/🔇` 静音开关） |
| **📚 高频词营地 & 19,999 词离线词典** | 原文划词/双击 `0ms` 查词、三色高亮、加入 3D 生词闪卡（SM-2 间隔重复调度）；支持防失焦实时搜索；**v5.2 新增**：「一键导入高频核心词（前 20 词）」快速开刷 |
| **📝 全真模考 & 智能错题本** | 55 题可点击答题卡、全真倒计时模考；错题本支持 SM-2 实战重刷与原文折叠回顾；**v5.2 新增**：按题型筛选标签（全部 / 听力 / 选词 / 匹配 / 精读）与「仅看今日到期」开关 |

---

## ⌨️ 键盘快捷键

| 快捷键 | 作用域 | 功能说明 |
| :--- | :--- | :--- |
| `Ctrl + K` | 全局 | 打开快速跳转 / 全局查词命令面板 |
| `Space` | 听力精听台 | 播放 / 暂停当前听力音频 |
| `R` | 听力精听台 | 重播当前听力段落 |
| `1–4` / `A–D` | 刷题 / 特训视图 | 快速选择选项（排雷实验室支持 `1–6`） |
| `←` / `→` | 刷题 / 特训视图 | 切换上一题 / 下一题 |
| `划词 / 双击英文` | 阅读 / 听力原文 | 呼出 19,999 词离线词典 + 三色高亮 + 加入生词本 |
| `?` | 全局 | 打开 / 关闭快捷键速查面板 |
| `Esc` | 全局 | 关闭当前弹窗或词典浮层 |

---

## 📁 仓库目录结构

```text
CET4_近三年真题刷题库/
├── NEXUS-CET.exe                  # Windows 原生单文件静默启动器（.NET 4.x 编译，内置 Range 服务与系统托盘）
├── index.html                     # GitHub Pages 在线入口（自动跳转至离线刷题器）
├── 00_刷题总览与打卡计划.md        # 18 套卷清单、第 3 套共用听力对照表、三阶段打卡计划
├── 01_整套真题PDF/                # 18 份独立 A4 纯试题卷 + 18 份答案解析卷（零剧透，可打印）
├── 02_题型专项训练/                # 6 大题型（写作/听力去重/选词/匹配/精读/翻译）14 份专项册
├── 03_听力音频MP3/                 # 12 套独立四级听力 MP3 + 分段时间戳说明
├── 03_六级听力音频MP3/             # 12 套独立六级听力 MP3 + 共用套次说明
├── 04_本地离线刷题器/              # NEXUS CET v5.2 Web 工作台（零外部 CDN 依赖、三主题、SM-2、离线词典）
│   ├── core/                      # state.js / audio.js / sound.js / dict.js / ai_tutor.js
│   ├── views/                     # dashboard.js / studios.js / blitz.js / review.js / mock.js
│   ├── app.js & styles.css        # 主路由、命令面板、快捷键与 @media print 打印样式
│   └── data*.js & enrichment*.js  # 四六级 36 套真题数据、19,999 词库与精研语料
├── launcher/                      # C# 启动器源码（NexusCetLauncher.cs）
├── docs/screenshots/              # README 预览截图
├── scripts/                       # 数据构建、PDF 渲染、打包发布与 Chrome CDP 端到端校验脚本
├── start_server.py                # Python 单实例防重复启动引导器
├── 启动刷题网站.bat                # Windows 批处理启动器
└── 静默启动_无黑框.vbs             # Windows 无黑框静默启动器
```

---

## 🛠️ 开发者与维护脚本指南

`scripts/` 目录包含了完整的数据构建、编译打包与自动化校验工具链（Python 3.10+）：

| 脚本 | 用途说明 |
| :--- | :--- |
| `scripts/fetch_and_clean.py` / `fetch_cet6.py` | 拉取与清洗 CET-4 / CET-6 近三年真题文本与解析 |
| `scripts/build_pdfs.py` | 渲染印刷级 A4 纯试题卷、答案解析卷与题型专项 PDF |
| `scripts/build_dict.py` & `build_enrichment_v4.py` | 构建 19,999 词离线词典与同义替换/排雷/词性特训语料 |
| `scripts/build_webapp.py` | 生成与同步 Web 工作台数据分片（`data*.js`） |
| `scripts/download_audio.py` / `download_cet6_audio.py` | 下载并整理四六级去重听力 MP3 |
| `scripts/build_launcher.py` | 调用 `.NET Framework 4.x csc.exe` 编译 `NEXUS-CET.exe` 并执行 Range 206 / 越权防护冒烟测试 |
| `scripts/build_releases.py` | 生成 `release_dist/` 下的 Windows Lite / Full 发布压缩包与 `SHA256SUMS.txt` |
| `scripts/e2e_verify_v52.py` | 基于 `NEXUS-CET.exe` + Chrome CDP 的全量端到端回归测试与截图采集 |

---

<div align="center">

如果这个项目对你的四六级备考有帮助，欢迎点一颗 **Star ⭐** 支持！

</div>
