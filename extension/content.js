// Sentilens Shadow DOM floating sidebar for Bilibili video pages
(function () {
  if (document.getElementById("sentilens-ext-root")) return;

  const DIMS = ["内容", "讲解", "画面", "音频", "节奏"];
  const GATE_MIN = 5;

  const host = document.createElement("div");
  host.id = "sentilens-ext-root";
  document.documentElement.appendChild(host);
  const shadow = host.attachShadow({ mode: "open" });

  const STYLE = `
    :host {
      all: initial;
      --paper: #F7F6F3;
      --card: #FFFFFF;
      --ink: #1C1B18;
      --ink-2: #524F48;
      --ink-3: #8D8980;
      --line: #E6E3DC;
      --accent: #4F46E5;
      --accent-soft: #EEF2FF;
      --good: #2E6F68;
      --warn: #AE7C4F;
      --bad: #B64D4D;
      --font-sans: "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      --font-serif: "Georgia", "Noto Serif SC", "Source Han Serif SC", "Songti SC", serif;
      font-family: var(--font-sans);
      -webkit-font-smoothing: antialiased;
    }
    * { box-sizing: border-box; }
    .pill {
      position: fixed;
      right: 16px;
      bottom: 84px;
      z-index: 2147483000;
      display: flex;
      align-items: center;
      gap: 7px;
      padding: 9px 14px;
      border-radius: 999px;
      border: 1px solid #DCD8CE;
      background: rgba(247, 246, 243, 0.96);
      color: var(--ink);
      font-size: 13px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 8px 24px rgba(28, 27, 24, 0.14);
      backdrop-filter: blur(8px);
      transition: transform 0.18s ease, box-shadow 0.18s ease, border-color 0.18s ease;
    }
    .pill:hover {
      transform: translateY(-2px);
      border-color: var(--accent);
      box-shadow: 0 12px 28px rgba(79, 70, 229, 0.18);
    }
    .pill-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--accent);
      box-shadow: 0 0 0 3px rgba(79, 70, 229, 0.18);
    }
    .drawer {
      position: fixed;
      top: 0;
      right: 0;
      width: 420px;
      max-width: 94vw;
      height: 100vh;
      z-index: 2147483001;
      background: var(--paper);
      color: var(--ink);
      border-left: 1px solid var(--line);
      box-shadow: -12px 0 40px rgba(28, 27, 24, 0.16);
      display: flex;
      flex-direction: column;
      transform: translateX(100%);
      transition: transform 0.24s cubic-bezier(0.22, 1, 0.36, 1);
    }
    .drawer.open { transform: translateX(0); }
    .hdr {
      padding: 14px 16px 12px;
      background: var(--card);
      border-bottom: 1px solid var(--line);
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }
    .brand {
      font-family: var(--font-serif);
      font-size: 16.5px;
      font-weight: 700;
      letter-spacing: 0.2px;
      display: flex;
      align-items: center;
      gap: 7px;
    }
    .brand span {
      font-size: 10.5px;
      font-weight: 600;
      color: var(--accent);
      background: var(--accent-soft);
      padding: 2px 7px;
      border-radius: 999px;
      font-family: var(--font-sans);
      letter-spacing: 0.1px;
    }
    .sub-title {
      font-size: 12px;
      color: var(--ink-2);
      margin-top: 4px;
      line-height: 1.35;
      letter-spacing: 0.1px;
      display: -webkit-box;
      -webkit-line-clamp: 1;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .hdr-acts { display: flex; gap: 6px; flex-shrink: 0; }
    .icon-btn {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      border: 1px solid var(--line);
      background: var(--paper);
      color: var(--ink-2);
      cursor: pointer;
      font-size: 14px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .icon-btn:hover { border-color: var(--accent); color: var(--accent); }
    .body {
      flex: 1;
      overflow-y: auto;
      padding: 12px 14px 24px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .badge-bar {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      font-size: 11px;
      line-height: 1.45;
      color: var(--ink-2);
      background: #EFECE6;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 7px 10px;
    }
    .badge-bar b { color: var(--accent); }
    .card {
      background: var(--card);
      border: 1px solid var(--line);
      border-radius: 12px;
      padding: 12px 14px;
      box-shadow: 0 2px 10px rgba(28, 27, 24, 0.04);
    }
    .metrics {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
      text-align: center;
    }
    .m-val {
      font-size: 18px;
      font-weight: 700;
      color: var(--ink);
      font-family: var(--font-serif);
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.2px;
    }
    .m-lab {
      font-size: 11px;
      color: var(--ink-3);
      margin-top: 2px;
      font-family: var(--font-sans);
    }
    .radar-wrap { display: flex; justify-content: center; padding: 2px 0; }
    .radar-wrap svg { width: 236px; height: 218px; overflow: visible; }
    .radar-node { cursor: pointer; transition: opacity 0.15s ease; }
    .dim-row {
      display: grid;
      grid-template-columns: 44px 1fr 48px 54px;
      align-items: center;
      gap: 8px;
      padding: 5.5px 7px;
      border-radius: 7px;
      font-size: 12.5px;
      cursor: pointer;
      transition: background 0.15s ease, box-shadow 0.15s ease;
    }
    .dim-row:hover, .dim-row.active { background: var(--accent-soft); }
    .dim-row.selected { background: var(--accent-soft); box-shadow: inset 0 0 0 1px rgba(79, 70, 229, 0.35); }
    .bar-bg { height: 7px; border-radius: 99px; background: #ECE9E2; overflow: hidden; }
    .bar-fg { height: 100%; border-radius: 99px; transition: width 0.3s ease; }
    .dim-score {
      text-align: right;
      font-weight: 700;
      font-family: var(--font-serif);
      font-variant-numeric: tabular-nums;
    }
    .dim-vol { text-align: right; font-size: 11px; color: var(--ink-3); font-family: var(--font-sans); font-variant-numeric: tabular-nums; }
    .sec-head {
      font-size: 12px;
      font-weight: 600;
      color: var(--ink-2);
      margin-bottom: 8px;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
    .heat {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 6px;
      height: 54px;
      padding: 8px 4px 0;
      border-bottom: 1px solid #DDD8CE;
    }
    .heat-col {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-end;
      height: 100%;
      cursor: pointer;
    }
    .heat-bar {
      position: relative;
      width: 100%;
      max-width: 16px;
      min-width: 5px;
      background: linear-gradient(180deg, #98A5C4, #D1D6E4);
      border-radius: 99px 99px 2px 2px;
      transition: transform 0.16s ease, background 0.16s ease, filter 0.16s ease;
    }
    .heat-col:hover .heat-bar {
      background: linear-gradient(180deg, #4F46E5, #A5B4FC);
      transform: scaleY(1.06);
      transform-origin: bottom;
    }
    .heat-bar.peak {
      background: linear-gradient(180deg, #B64D4D, #DCABA9);
    }
    .heat-bar.peak::after {
      content: "";
      position: absolute;
      top: -5px;
      left: 50%;
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: #B64D4D;
      transform: translateX(-50%);
    }
    .heat-axis {
      display: flex;
      justify-content: space-between;
      gap: 6px;
      margin-top: 6px;
      font-size: 10px;
      color: var(--ink-3);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-variant-numeric: tabular-nums;
    }
    .heat-axis span { flex: 1; text-align: center; }
    .heat-short {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 4px 0 2px;
    }
    .heat-short-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      font-size: 11.5px;
      color: var(--ink-2);
    }
    .heat-short-range {
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 10.5px;
      color: var(--ink-3);
      letter-spacing: 0.02em;
    }
    .heat-short-track {
      height: 4px;
      border-radius: 99px;
      background: #ECE9E2;
      overflow: hidden;
    }
    .heat-short-fill {
      height: 100%;
      border-radius: 99px;
      background: linear-gradient(90deg, #98A5C4, #B64D4D);
      transition: width 0.35s ease;
    }
    .heat-short-note {
      font-size: 11px;
      color: var(--ink-3);
    }
    .tabs-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid var(--line);
      margin-bottom: 10px;
    }
    .tabs {
      display: flex;
      gap: 16px;
    }
    .filter-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-size: 11px;
      color: var(--accent);
      background: var(--accent-soft);
      border: none;
      border-radius: 999px;
      padding: 2px 8px;
      margin-bottom: 5px;
      cursor: pointer;
      font-family: var(--font-sans);
    }
    .filter-pill:hover { background: #E0E7FF; }
    .tab {
      background: none;
      border: none;
      padding: 4px 0 8px;
      font-size: 12.5px;
      font-weight: 600;
      color: var(--ink-3);
      cursor: pointer;
      border-bottom: 2px solid transparent;
      font-family: var(--font-sans);
      transition: color 0.15s ease;
    }
    .tab.active { color: var(--ink); border-bottom-color: var(--accent); }
    .quote {
      padding: 10px 12px;
      border: 1px solid #EAE6DE;
      background: #FCFBF8;
      border-radius: 10px;
      margin-bottom: 8px;
      font-size: 13px;
      line-height: 1.62;
      color: #242320;
      letter-spacing: 0.01em;
      transition: transform 0.16s ease, box-shadow 0.16s ease, border-color 0.16s ease;
    }
    .quote:hover {
      transform: translateY(-1px);
      border-color: #DCD6CA;
      box-shadow: 0 6px 18px rgba(28, 27, 24, 0.055);
    }
    .q-meta {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 5px;
      font-size: 11px;
      font-family: var(--font-sans);
      color: var(--ink-3);
    }
    .q-left {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      letter-spacing: 0.04em;
    }
    .q-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      flex-shrink: 0;
      background: #A39E93;
    }
    .q-dot.neg { background: var(--bad); }
    .q-dot.pos { background: var(--good); }
    .seek-btn {
      background: #F3F1EC;
      border: 1px solid #E5E0D6;
      border-radius: 6px;
      padding: 1.5px 6px;
      color: var(--ink-2);
      cursor: pointer;
      font-size: 10.5px;
      font-weight: 500;
      text-decoration: none;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      transition: background 0.15s ease, color 0.15s ease, border-color 0.15s ease;
    }
    .seek-btn:hover {
      background: var(--accent-soft);
      border-color: #C7D2FE;
      color: var(--accent);
    }
    .empty {
      text-align: center;
      color: var(--ink-3);
      font-size: 12px;
      padding: 18px 8px;
    }
    .toast {
      position: fixed;
      right: 438px;
      bottom: 84px;
      z-index: 2147483002;
      background: #1C1B18;
      color: #FFFFFF;
      font-size: 12px;
      padding: 7px 12px;
      border-radius: 8px;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.2s ease;
      font-family: -apple-system, sans-serif;
    }
    .toast.show { opacity: 0.94; }

    /* ---- Option A: Danmaku Laser-Scan & 360° Sonar Radar ---- */
    @keyframes slSpin {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    @keyframes slSonarPulse {
      0% { transform: scale(0.18); opacity: 0.65; }
      100% { transform: scale(1.05); opacity: 0; }
    }
    @keyframes slBeamGlow {
      0%, 100% { opacity: 0.72; box-shadow: 0 0 10px rgba(79,70,229,0.55), 0 0 22px rgba(79,70,229,0.22); }
      50% { opacity: 1; box-shadow: 0 0 16px rgba(79,70,229,0.85), 0 0 32px rgba(79,70,229,0.38); }
    }
    @keyframes slDriftPos {
      0% { transform: translateX(360px); color: #524F48; background: #EFECE6; border-color: #DFDBD2; opacity: 0; }
      10% { opacity: 1; }
      46% { color: #524F48; background: #EFECE6; border-color: #DFDBD2; }
      52% { color: #2E6F68; background: #E6F2F0; border-color: #99D5CD; }
      90% { opacity: 1; }
      100% { transform: translateX(-220px); color: #2E6F68; background: #E6F2F0; border-color: #99D5CD; opacity: 0; }
    }
    @keyframes slDriftNeg {
      0% { transform: translateX(360px); color: #524F48; background: #EFECE6; border-color: #DFDBD2; opacity: 0; }
      10% { opacity: 1; }
      46% { color: #524F48; background: #EFECE6; border-color: #DFDBD2; }
      52% { color: #B64D4D; background: #FBEAEA; border-color: #E8B4B4; }
      90% { opacity: 1; }
      100% { transform: translateX(-220px); color: #B64D4D; background: #FBEAEA; border-color: #E8B4B4; opacity: 0; }
    }
    @keyframes slDriftSelf {
      0% { transform: translateX(360px); color: #524F48; background: #EFECE6; border-color: #DFDBD2; opacity: 0; text-decoration: none; }
      10% { opacity: 1; }
      46% { color: #524F48; background: #EFECE6; border-color: #DFDBD2; text-decoration: none; opacity: 0.95; }
      52% { color: #9CA3AF; background: #F3F2EF; border-color: #E5E1D8; text-decoration: line-through; opacity: 0.45; }
      90% { opacity: 0.38; }
      100% { transform: translateX(-220px); color: #9CA3AF; background: #F3F2EF; border-color: #E5E1D8; text-decoration: line-through; opacity: 0; }
    }
    @keyframes slDriftNeu {
      0% { transform: translateX(360px); color: #524F48; background: #EFECE6; border-color: #DFDBD2; opacity: 0; }
      10% { opacity: 0.92; }
      52% { color: #6B675E; background: #F4F2ED; border-color: #E4E0D7; }
      90% { opacity: 0.78; }
      100% { transform: translateX(-220px); color: #6B675E; background: #F4F2ED; border-color: #E4E0D7; opacity: 0; }
    }
    @keyframes slOrbitCW {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    @keyframes slOrbitCCW {
      from { transform: rotate(360deg); }
      to { transform: rotate(0deg); }
    }
    @keyframes slPrismBreath {
      0%, 100% { transform: scale(1); opacity: 0.92; }
      50% { transform: scale(1.07); opacity: 1; }
    }
    @keyframes slRayFlow {
      from { stroke-dashoffset: 24; }
      to { stroke-dashoffset: 0; }
    }
    @keyframes slNodePulse {
      0%, 100% { opacity: 0.55; }
      50% { opacity: 1; }
    }
    @keyframes slShimmer {
      0% { background-position: -220px 0; }
      100% { background-position: 220px 0; }
    }
    @keyframes slCardIn {
      from { opacity: 0; transform: translateY(6px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .sl-card-in { animation: slCardIn 0.24s cubic-bezier(0.22, 1, 0.36, 1) both; }
    .scan-stage {
      position: relative;
      height: 88px;
      border-radius: 10px;
      background: #FAF9F6;
      border: 1px solid #E5E1D8;
      overflow: hidden;
      -webkit-mask-image: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent);
      mask-image: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent);
    }
    .scan-beam {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 50%;
      width: 2px;
      transform: translateX(-50%);
      background: linear-gradient(180deg, rgba(79,70,229,0.15), #4F46E5 50%, rgba(79,70,229,0.15));
      animation: slBeamGlow 1.8s ease-in-out infinite;
      z-index: 3;
    }
    .scan-pill {
      position: absolute;
      left: 0;
      white-space: nowrap;
      font-size: 11px;
      font-weight: 500;
      padding: 2.5px 9px;
      border-radius: 999px;
      border: 1px solid #DFDBD2;
      font-family: var(--font-sans);
      z-index: 2;
    }
    .scan-pill.pos { animation: slDriftPos 4.6s linear infinite; }
    .scan-pill.neg { animation: slDriftNeg 4.9s linear infinite; }
    .scan-pill.self { animation: slDriftSelf 4.7s linear infinite; }
    .scan-pill.neu { animation: slDriftNeu 5.0s linear infinite; }
    .prism-wrap {
      display: flex;
      justify-content: center;
      padding: 4px 0 6px;
    }
    @keyframes slGlassSheen {
      0% { transform: translateX(-110px) rotate(22deg); opacity: 0; }
      20% { opacity: 0.65; }
      55% { opacity: 0.25; }
      80% { opacity: 0; }
      100% { transform: translateX(120px) rotate(22deg); opacity: 0; }
    }
    @keyframes slSingleOrbit {
      from { transform: rotate(0deg); }
      to { transform: rotate(360deg); }
    }
    .prism-sheen {
      animation: slGlassSheen 3.8s cubic-bezier(0.37, 0, 0.63, 1) infinite;
    }
    .prism-orbit {
      transform-origin: 118px 104px;
      animation: slSingleOrbit 9.5s linear infinite;
    }
    .prism-core {
      transform-origin: 118px 102px;
      animation: slPrismBreath 3.2s ease-in-out infinite;
    }
    .load-status {
      text-align: center;
      font-size: 12px;
      color: var(--ink-2);
      margin-top: 2px;
      font-family: var(--font-sans);
    }
    .load-legend {
      display: flex;
      justify-content: center;
      gap: 10px;
      margin-top: 7px;
      font-size: 10.5px;
      color: var(--ink-3);
      font-family: var(--font-sans);
    }
    .load-legend i {
      display: inline-block;
      width: 6px;
      height: 6px;
      border-radius: 50%;
      margin-right: 4px;
      vertical-align: middle;
    }
    .skel-row {
      display: grid;
      grid-template-columns: 38px 1fr 34px;
      gap: 10px;
      align-items: center;
      margin-top: 8px;
    }
    .skel-line {
      height: 10px;
      border-radius: 99px;
      background: linear-gradient(90deg, #ECE9E2 25%, #F6F4EF 50%, #ECE9E2 75%);
      background-size: 440px 100%;
      animation: slShimmer 1.4s ease-in-out infinite;
    }
  `;

  shadow.innerHTML = `
    <style>${STYLE}</style>
    <button class="pill" id="slPill" title="打开 Sentilens 五维弹幕体检雷达">
      <i class="pill-dot"></i>
      <span>Sentilens</span>
    </button>
    <aside class="drawer" id="slDrawer" aria-label="Sentilens 侧边栏">
      <div class="hdr">
        <div style="min-width:0">
          <div class="brand">Sentilens <span id="slMode">待命</span></div>
          <div class="sub-title" id="slTitle">打开 B 站视频后点击刷新</div>
        </div>
        <div class="hdr-acts">
          <button class="icon-btn" id="slRefresh" title="重新分析">↻</button>
          <button class="icon-btn" id="slClose" title="收起">✕</button>
        </div>
      </div>
      <div class="body" id="slBody">
        <div class="empty">正在等待启动分析…</div>
      </div>
    </aside>
    <div class="toast" id="slToast"></div>
  `;

  const pill = shadow.getElementById("slPill");
  const drawer = shadow.getElementById("slDrawer");
  const modeEl = shadow.getElementById("slMode");
  const titleEl = shadow.getElementById("slTitle");
  const bodyEl = shadow.getElementById("slBody");
  const toastEl = shadow.getElementById("slToast");

  let currentBV = null;
  let lastAnalyzedBV = null;
  let pollTimer = null;
  let hotUpgradeTimer = null;
  let hotUpgrading = false;
  let activeTab = "quotes";
  let filterDim = null;
  let lastData = null;
  let toastTimer = null;

  function getBV() {
    const m = location.pathname.match(/BV[0-9A-Za-z]{10}/);
    return m ? m[0] : null;
  }

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function showToast(text) {
    toastEl.textContent = text;
    toastEl.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1600);
  }

  function seekVideo(sec) {
    const v = document.querySelector("video");
    if (!v) {
      showToast("未找到当前页播放器");
      return;
    }
    const target = Math.max(0, Number(sec || 0));
    v.currentTime = target;
    v.play && v.play().catch(() => {});
    const mm = String(Math.floor(target / 60)).padStart(2, "0");
    const ss = String(Math.floor(target % 60)).padStart(2, "0");
    showToast(`已跳转到 ${mm}:${ss}`);
  }

  function parseSec(q) {
    if (typeof q.sec === "number") return q.sec;
    const m = String(q.t || "").match(/(\d+):(\d+)/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  }

  function sendMsg(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, (resp) => resolve(resp || { ok: false, error: "无响应" }));
    });
  }

  function fmtNum(n) {
    n = Number(n || 0);
    if (n >= 10000) return (n / 10000).toFixed(1) + "万";
    return String(n);
  }

  function barColor(score) {
    if (score >= 80) return "linear-gradient(90deg,#2E6F68,#4B9C94)";
    if (score >= 65) return "linear-gradient(90deg,#AE7C4F,#D2A273)";
    return "linear-gradient(90deg,#B64D4D,#D47777)";
  }

  function wilson(pos, neg) {
    const n = pos + neg;
    if (!n) return null;
    const z = 1.96;
    const p = pos / n;
    const d = 1 + (z * z) / n;
    const c = (p + (z * z) / (2 * n)) / d;
    const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
    return [Math.max(0, Math.round((c - h) * 100)), Math.min(100, Math.round((c + h) * 100))];
  }

  function buildRadarSVG(scores, activeDim) {
    const cx = 118, cy = 109, R = 75;
    const angles = DIMS.map((_, i) => -Math.PI / 2 + (i * 2 * Math.PI) / 5);
    const pt = (r, i) => [cx + r * Math.cos(angles[i]), cy + r * Math.sin(angles[i])];
    const polyStr = (r) => angles.map((_, i) => pt(r, i).join(",")).join(" ");

    const defs = `<defs>
      <linearGradient id="slRadarWash" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#4F46E5" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="#2E6F68" stop-opacity="0.10"/>
      </linearGradient>
    </defs>`;

    let rings = [0.25, 0.5, 0.75, 1].map((f) =>
      `<polygon points="${polyStr(R * f)}" fill="none" stroke="#E5E1D8" stroke-width="1"/>`
    ).join("");
    rings += `<circle cx="${cx}" cy="${cy}" r="${R * 0.16}" fill="none" stroke="#C4BFB5" stroke-dasharray="3 3" stroke-width="1"/>`;
    const axes = angles.map((_, i) => {
      const [x, y] = pt(R, i);
      return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="#E5E1D8" stroke-width="1"/>`;
    }).join("");

    const allPts = [];
    let validCount = 0;
    const nodes = DIMS.map((d, i) => {
      const s = (scores && scores[d]) || {};
      const gated = d === "节奏" || s.score == null || Number(s.volume || 0) < GATE_MIN;
      const r = gated ? R * 0.16 : R * Math.max(0.16, s.score / 100);
      const [x, y] = pt(r, i);
      allPts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
      if (!gated) validCount += 1;
      const [lx, ly] = pt(R + 19, i);
      const isAct = activeDim === d;
      return `
        <g class="radar-node" data-dim="${d}">
          <circle cx="${x}" cy="${y}" r="${isAct ? 6.2 : (gated ? 3.8 : 4.6)}"
            fill="${gated ? "#FFFFFF" : "#4F46E5"}"
            stroke="${isAct ? "#312E81" : (gated ? "#9CA3AF" : "#FFFFFF")}"
            stroke-width="${isAct ? 2.2 : (gated ? 1.5 : 1.4)}"/>
          <text x="${lx}" y="${ly + 4}" text-anchor="middle" font-size="${isAct ? 12.5 : 11.5}"
            font-weight="${isAct ? 700 : 600}"
            fill="${isAct ? "#4F46E5" : (gated ? "#8D8980" : "#1C1B18")}">${d}</text>
        </g>`;
    }).join("");

    const area = validCount >= 1
      ? `<polygon points="${allPts.join(" ")}" fill="url(#slRadarWash)" stroke="#4F46E5" stroke-width="1.8" stroke-linejoin="round"/>`
      : "";

    return `<svg viewBox="0 0 236 218">${defs}${rings}${axes}${area}${nodes}</svg>`;
  }

  function grabLiveDomDanmaku() {
    const out = [];
    const seen = new Set();
    const nodes = document.querySelectorAll(".bili-danmaku-x-dm, .b-danmaku, .bpx-player-dm-item");
    for (const el of nodes) {
      const raw = (el.textContent || "").replace(/\s+/g, " ").trim();
      if (raw.length < 2) continue;
      const snip = raw.length <= 15 ? raw : raw.slice(0, 15) + "…";
      if (seen.has(snip)) continue;
      seen.add(snip);
      const kind = (self.SentilensLexicon && self.SentilensLexicon.classifyForScan)
        ? self.SentilensLexicon.classifyForScan(raw)
        : "neu";
      out.push({ text: snip, kind });
      if (out.length >= 9) break;
    }
    return out;
  }

  function renderScanPills(samples) {
    const list = (samples && samples.length) ? samples : [
      { text: "正在捕获当前视频弹幕…", kind: "neu" },
      { text: "等待激光线实时染色…", kind: "neu" },
      { text: "自嘲语义自动过滤中…", kind: "self" }
    ];
    const lanes = [10, 35, 60];
    return list.slice(0, 9).map((item, i) => {
      const top = lanes[i % 3];
      const slot = Math.floor(i / 3);
      const delay = -(0.5 + slot * 1.65 + (i % 3) * 0.52);
      const cls = ["pos", "neg", "self", "neu"].includes(item.kind) ? item.kind : "neu";
      return `<span class="scan-pill ${cls}" style="top:${top}px;animation-delay:${delay.toFixed(2)}s">${esc(item.text)}</span>`;
    }).join("");
  }

  function buildPrismOrbitSVG() {
    const cx = 118, cy = 104, R = 76;
    const angles = DIMS.map((_, i) => -Math.PI / 2 + (i * 2 * Math.PI) / 5);
    const pt = (r, i) => [cx + r * Math.cos(angles[i]), cy + r * Math.sin(angles[i])];

    // Minimal architectural drafting ticks & quiet dimension labels
    const ticksAndLabels = DIMS.map((d, i) => {
      const [t1x, t1y] = pt(R - 4, i);
      const [t2x, t2y] = pt(R + 4, i);
      const [lx, ly] = pt(R + 18, i);
      return `
        <line x1="${t1x.toFixed(1)}" y1="${t1y.toFixed(1)}" x2="${t2x.toFixed(1)}" y2="${t2y.toFixed(1)}" stroke="#CBC5B8" stroke-width="1"/>
        <text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="middle"
          font-size="11" font-weight="500" fill="#8D8980" letter-spacing="0.06em">${d}</text>`;
    }).join("");

    // Enlarged luxury optical glass prism (centered, balanced proportions)
    const pTop = `${cx},54`;
    const pLeft = `${cx - 42},116`;
    const pRight = `${cx + 42},116`;
    const pMid = `${cx},104`;
    const pBot = `${cx},132`;

    return `<svg viewBox="0 0 236 210" width="232" height="206">
      <defs>
        <filter id="slGlassShadow" x="-30%" y="-20%" width="160%" height="180%">
          <feDropShadow dx="0" dy="14" stdDeviation="11" flood-color="#1C1B18" flood-opacity="0.11"/>
        </filter>
        <linearGradient id="slDispersion" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#2E6F68" stop-opacity="0.18"/>
          <stop offset="50%" stop-color="#4F46E5" stop-opacity="0.16"/>
          <stop offset="100%" stop-color="#AE7C4F" stop-opacity="0.16"/>
        </linearGradient>
        <linearGradient id="slFacetL" x1="15%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.92"/>
          <stop offset="55%" stop-color="#EEF2FF" stop-opacity="0.72"/>
          <stop offset="100%" stop-color="#C7D2FE" stop-opacity="0.52"/>
        </linearGradient>
        <linearGradient id="slFacetR" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#E0E7FF" stop-opacity="0.78"/>
          <stop offset="60%" stop-color="#DDECE9" stop-opacity="0.62"/>
          <stop offset="100%" stop-color="#B8D4CE" stop-opacity="0.48"/>
        </linearGradient>
        <linearGradient id="slFacetBL" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#C7D2FE" stop-opacity="0.45"/>
          <stop offset="100%" stop-color="#E5E1D8" stop-opacity="0.68"/>
        </linearGradient>
        <linearGradient id="slFacetBR" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#BFDCD7" stop-opacity="0.42"/>
          <stop offset="100%" stop-color="#DFD7C8" stop-opacity="0.64"/>
        </linearGradient>
        <linearGradient id="slSheenGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0"/>
          <stop offset="50%" stop-color="#FFFFFF" stop-opacity="0.75"/>
          <stop offset="100%" stop-color="#FFFFFF" stop-opacity="0"/>
        </linearGradient>
        <clipPath id="slPrismClip">
          <polygon points="${pTop} ${pRight} ${pBot} ${pLeft}"/>
        </clipPath>
      </defs>

      <!-- Single architectural drafting circle -->
      <circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="#E2DED5" stroke-width="1"/>
      ${ticksAndLabels}

      <!-- Single luminous orb gliding cleanly along the drafting ring -->
      <g class="prism-orbit">
        <circle cx="${cx}" cy="${cy - R}" r="3.2" fill="#4F46E5"/>
        <circle cx="${cx}" cy="${cy - R}" r="7.5" fill="#4F46E5" opacity="0.14"/>
      </g>

      <!-- Subtle dispersion light pool on paper -->
      <ellipse cx="${cx}" cy="148" rx="44" ry="8" fill="url(#slDispersion)"/>

      <!-- Floating luxury glass prism -->
      <g class="prism-core" filter="url(#slGlassShadow)">
        <polygon points="${pTop} ${pLeft} ${pMid}" fill="url(#slFacetL)"/>
        <polygon points="${pTop} ${pRight} ${pMid}" fill="url(#slFacetR)"/>
        <polygon points="${pLeft} ${pBot} ${pMid}" fill="url(#slFacetBL)"/>
        <polygon points="${pRight} ${pBot} ${pMid}" fill="url(#slFacetBR)"/>

        <!-- Sweeping diagonal glass sheen -->
        <g clip-path="url(#slPrismClip)">
          <rect class="prism-sheen" x="${cx - 18}" y="30" width="26" height="128" fill="url(#slSheenGrad)"/>
        </g>

        <!-- Crisp bevel highlights -->
        <polygon points="${pTop} ${pRight} ${pBot} ${pLeft}" fill="none" stroke="rgba(255,255,255,0.92)" stroke-width="1.15"/>
        <line x1="${cx}" y1="54" x2="${cx}" y2="104" stroke="rgba(255,255,255,0.95)" stroke-width="1"/>
        <line x1="${cx - 42}" y1="116" x2="${cx}" y2="104" stroke="rgba(255,255,255,0.8)" stroke-width="0.9"/>
        <line x1="${cx + 42}" y1="116" x2="${cx}" y2="104" stroke="rgba(255,255,255,0.7)" stroke-width="0.9"/>
        <line x1="${cx}" y1="104" x2="${cx}" y2="132" stroke="rgba(79,70,229,0.22)" stroke-width="0.9"/>
        <circle cx="${cx}" cy="104" r="1.8" fill="#FFFFFF"/>
      </g>
    </svg>`;
  }

  async function injectLiveScanSamples(bv, prefetchedXml) {
    let xmlText = prefetchedXml;
    if (!xmlText) {
      const resp = await sendMsg({ type: "BILI_FETCH_DM_FAST", bv });
      if (!resp || !resp.ok || !resp.xmlText) return;
      xmlText = resp.xmlText;
    }
    if (getBV() !== bv) return;
    const track = bodyEl.querySelector("#slScanTrack");
    const tag = bodyEl.querySelector("#slScanTag");
    if (!track || !self.SentilensLexicon || !self.SentilensLexicon.pickScanSamples) return;
    const picked = self.SentilensLexicon.pickScanSamples(xmlText, 9);
    if (!picked.length) return;
    track.innerHTML = `<div class="scan-beam"></div>${renderScanPills(picked)}`;
    if (tag) tag.textContent = `实时弹幕 · ${picked.length}条`;
  }

  function renderLoadingStage(bv, statusText) {
    titleEl.textContent = `正在扫描 ${bv} …`;
    const liveDom = grabLiveDomDanmaku();
    const initLabel = liveDom.length >= 2 ? `当前画面 · ${liveDom.length}条` : "捕获实时弹幕中";
    bodyEl.innerHTML = `
      <div class="card sl-card-in">
        <div class="sec-head"><span>弹幕光流 · 实时染色</span><span id="slScanTag" style="font-weight:400;color:var(--accent)">${initLabel}</span></div>
        <div class="scan-stage" id="slScanTrack">
          <div class="scan-beam"></div>
          ${renderScanPills(liveDom)}
        </div>
        <div class="load-legend">
          <span><i style="background:#2E6F68"></i>正向</span>
          <span><i style="background:#B64D4D"></i>真批评</span>
          <span><i style="background:#9CA3AF"></i>自嘲剔除</span>
          <span><i style="background:#A39E93"></i>中性</span>
        </div>
      </div>
      <div class="card sl-card-in" style="padding:18px 14px 20px">
        <div class="sec-head"><span>Sentilens 光学棱镜</span><span style="font-weight:400;color:var(--ink-3)">解析中</span></div>
        <div class="prism-wrap">${buildPrismOrbitSVG()}</div>
        <div class="load-status" id="slLoadMsg">${esc(statusText || "正在准备分析…")}</div>
      </div>
    `;
  }

  function updateLoadingMsg(msg) {
    const el = bodyEl.querySelector("#slLoadMsg");
    if (el) el.textContent = msg;
  }

  function stopHotUpgrade() {
    if (hotUpgradeTimer) {
      clearInterval(hotUpgradeTimer);
      hotUpgradeTimer = null;
    }
    hotUpgrading = false;
  }

  function startHotUpgradeWatcher(bv) {
    stopHotUpgrade();
    hotUpgradeTimer = setInterval(async () => {
      if (!drawer.classList.contains("open")) return;
      if (getBV() !== bv || !lastData || lastData.model_backend !== "browser-lexicon") {
        stopHotUpgrade();
        return;
      }
      if (hotUpgrading) return;
      const ping = await sendMsg({ type: "LOCAL_PING" });
      if (ping && ping.ok) {
        hotUpgrading = true;
        modeEl.textContent = "接管中…";
        runAnalysis(bv, true, true);
      }
    }, 4000);
  }

  function renderData(res) {
    lastData = res;
    titleEl.textContent = `${res.title || res.bvid} · ${res.owner || ""}`;

    let modeLabel = "BERT v3";
    let modeTip = "已连接本地 <b>BERT v3</b> 引擎（体验口径 F1 88.5%）· 含高赞热评融合。";
    if (res.model_backend === "preview") {
      modeLabel = "秒出预览";
      modeTip = "⚡ <b>词表秒出预览</b> · 本地 BERT v3 正在后台精算并融合热评，即将自动刷新…";
    } else if (res.model_backend === "browser-lexicon") {
      modeLabel = "免后端词表";
      modeTip = "当前为<b>浏览器免后端模式（词表）</b>，无需 Python 即可体验；启动本地 <code>app_lite.py</code> 可自动解锁 BERT v3。";
    } else if (res.model_backend === "lexicon") {
      modeLabel = "词表降级";
      modeTip = "本地服务未加载模型权重，当前使用词表降级模式。";
    }
    modeEl.textContent = modeLabel;

    const scores = res.scores || {};
    const dimRows = DIMS.map((d) => {
      const s = scores[d] || {};
      const vol = Number(s.volume || 0);
      const gated = d === "节奏" || s.score == null || vol < GATE_MIN;
      const ci = (!gated && s.pos != null) ? wilson(Number(s.pos || 0), Number(s.neg || 0)) : null;
      const selCls = filterDim === d ? " selected" : "";
      return `
        <div class="dim-row${selCls}" data-dim="${d}" title="点击筛选「${d}」相关例句与热评">
          <span>${d}</span>
          <div class="bar-bg"><div class="bar-fg" style="width:${gated ? 0 : s.score}%;background:${gated ? "#D1CCC2" : barColor(s.score)}"></div></div>
          <span class="dim-score" style="color:${gated ? "var(--ink-3)" : "var(--ink)"}">${gated ? "—" : s.score.toFixed(0)}</span>
          <span class="dim-vol" title="${ci ? `Wilson 95% 区间 [${ci[0]}%, ${ci[1]}%]` : "样本不足 GATE_MIN=5 或节奏只报量"}">${vol}条</span>
        </div>`;
    }).join("");

    const counts = (res.heatmap && res.heatmap.counts) || [];
    const mx = Math.max(1, ...counts);
    const totalNeg = counts.reduce((a, b) => a + b, 0);
    const ratePct = Math.min(100, Math.max(4, Math.round((res.complaint_rate || 0) * 800)));
    const heatHtml = counts.length <= 1
      ? `<div class="heat-short">
          <div class="heat-short-top">
            <span class="heat-short-range">00:00 — 05:00</span>
            <span>共 <b style="color:var(--bad);font-weight:600">${totalNeg}</b> 条负面信号</span>
          </div>
          <div class="heat-short-track"><div class="heat-short-fill" style="width:${ratePct}%"></div></div>
          <div class="heat-short-note">短视频单段汇总 · 点击下方例句时间戳精确定位</div>
        </div>`
      : `<div class="heat">${counts.map((c, i) => `
          <div class="heat-col" data-seek="${i * 300}" data-range="${String(i * 5).padStart(2, "0")}:00–${String((i + 1) * 5).padStart(2, "0")}:00" data-cnt="${c}">
            <div class="heat-bar${c === mx && c > 0 ? " peak" : ""}"
              style="height:${Math.max(12, Math.round((c / mx) * 100))}%"></div>
          </div>`).join("")}</div>
        <div class="heat-axis">${counts.map((_, i) => `<span>${i * 5}m</span>`).join("")}</div>`;

    // Collect evidence quotes (filtered by filterDim when set)
    const allQuotes = [];
    for (const d of DIMS) {
      if (filterDim && d !== filterDim) continue;
      const q = (res.quotes && res.quotes[d]) || {};
      for (const x of (q.neg || []).slice(0, 3)) allQuotes.push({ dim: d, pol: "neg", ...x });
      for (const x of (q.pos || []).slice(0, 3)) allQuotes.push({ dim: d, pol: "pos", ...x });
    }
    const rawComments = res.comments || [];
    const comments = filterDim
      ? rawComments.filter((c) => (c.dims || []).includes(filterDim))
      : rawComments;

    const evHtml = activeTab === "quotes"
      ? (allQuotes.length
        ? allQuotes.slice(0, 15).map((q) => `
            <div class="quote">
              <div class="q-meta">
                <span class="q-left"><i class="q-dot ${q.pol}"></i>${esc(q.dim)} · ${q.pol === "neg" ? "批评" : "正向"}</span>
                <button class="seek-btn" data-seek="${parseSec(q)}">${esc(q.t || "00:00")} ↗</button>
              </div>
              <div>${esc(q.text)}</div>
            </div>`).join("")
        : `<div class="empty">${filterDim ? `「${esc(filterDim)}」暂无高置信度例句` : "暂无高置信度弹幕例句"}</div>`)
      : (comments.length
        ? comments.slice(0, 20).map((c) => `
            <div class="quote">
              <div class="q-meta">
                <span class="q-left"><i class="q-dot ${c.pol === "neg" ? "neg" : (c.pol === "pos" ? "pos" : "")}"></i>${(c.dims || []).length ? esc(c.dims.join(" / ")) : "热评"}</span>
                <span>👍 ${fmtNum(c.like)}</span>
              </div>
              <div>${esc(c.text)}</div>
            </div>`).join("")
        : `<div class="empty">${filterDim ? `「${esc(filterDim)}」暂无相关热评` : "未抓到热评（登录 B 站或配置 SESSDATA 可获取更多）"}</div>`);

    bodyEl.innerHTML = `
      <div class="badge-bar sl-card-in">${modeTip}</div>
      <div class="card sl-card-in">
        <div class="metrics">
          <div><div class="m-val">${fmtNum(res.n_danmaku)}</div><div class="m-lab">弹幕样本</div></div>
          <div><div class="m-val">${res.complaint_rate != null ? (res.complaint_rate * 100).toFixed(1) + "%" : "—"}</div><div class="m-lab">负面信号</div></div>
          <div><div class="m-val">${fmtNum((res.comment_stats && res.comment_stats.n) || 0)}</div><div class="m-lab">热评条数</div></div>
        </div>
      </div>
      <div class="card sl-card-in">
        <div class="sec-head"><span>五维体验雷达</span><span style="font-weight:400;color:var(--ink-3)">点维度可筛选例句</span></div>
        <div class="radar-wrap" id="slRadarWrap">${buildRadarSVG(scores, filterDim)}</div>
        <div>${dimRows}</div>
      </div>
      ${counts.length ? `
      <div class="card sl-card-in">
        <div class="sec-head"><span>5 分钟负面时间轴</span><span id="slHeatInfo" style="font-weight:400;color:var(--ink-3)">${counts.length <= 1 ? "短视频总览" : "悬停查看 · 点击秒跳"}</span></div>
        ${heatHtml}
      </div>` : ""}
      <div class="card sl-card-in">
        <div class="tabs-bar">
          <div class="tabs">
            <button class="tab${activeTab === "quotes" ? " active" : ""}" data-tab="quotes">弹幕例句 · ${allQuotes.length}</button>
            <button class="tab${activeTab === "comments" ? " active" : ""}" data-tab="comments">高赞热评 · ${comments.length}</button>
          </div>
          ${filterDim ? `<button class="filter-pill" id="slClearFilter">筛选：${esc(filterDim)} ✕</button>` : ""}
        </div>
        <div>${evHtml}</div>
      </div>
    `;

    bodyEl.querySelectorAll("[data-seek]").forEach((el) => {
      el.addEventListener("click", () => seekVideo(Number(el.getAttribute("data-seek"))));
    });
    const heatInfo = bodyEl.querySelector("#slHeatInfo");
    if (heatInfo) {
      const defText = heatInfo.textContent;
      bodyEl.querySelectorAll(".heat-col[data-range]").forEach((col) => {
        col.addEventListener("mouseenter", () => {
          heatInfo.textContent = `${col.getAttribute("data-range")} · ${col.getAttribute("data-cnt")} 条负面 · 点击秒跳`;
        });
        col.addEventListener("mouseleave", () => {
          heatInfo.textContent = defText;
        });
      });
    }
    bodyEl.querySelectorAll("[data-tab]").forEach((el) => {
      el.addEventListener("click", () => {
        activeTab = el.getAttribute("data-tab");
        if (lastData) renderData(lastData);
      });
    });
    const clearBtn = bodyEl.querySelector("#slClearFilter");
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        filterDim = null;
        if (lastData) renderData(lastData);
      });
    }
    const radarWrap = bodyEl.querySelector("#slRadarWrap");
    bodyEl.querySelectorAll("[data-dim]").forEach((el) => {
      const dim = el.getAttribute("data-dim");
      el.addEventListener("mouseenter", () => {
        bodyEl.querySelectorAll(".dim-row").forEach((r) => r.classList.toggle("active", r.getAttribute("data-dim") === dim));
        if (radarWrap) radarWrap.innerHTML = buildRadarSVG(scores, dim);
      });
      el.addEventListener("mouseleave", () => {
        bodyEl.querySelectorAll(".dim-row").forEach((r) => r.classList.remove("active"));
        if (radarWrap) radarWrap.innerHTML = buildRadarSVG(scores, filterDim);
      });
      el.addEventListener("click", () => {
        filterDim = filterDim === dim ? null : dim;
        if (lastData) renderData(lastData);
      });
    });
  }

  async function runAnalysis(bv, force = false, silent = false) {
    if (!bv) {
      stopHotUpgrade();
      bodyEl.innerHTML = `<div class="empty">当前页面未检测到 BV 号</div>`;
      return;
    }
    if (!force && bv === lastAnalyzedBV && lastData) return;
    clearInterval(pollTimer);
    if (!silent) {
      stopHotUpgrade();
      lastAnalyzedBV = bv;
      modeEl.textContent = "扫描中";
      renderLoadingStage(bv, "正在探测本地 BERT v3 引擎…");
    }

    // Start fast danmaku fetch in parallel with local probe (deduplicated in background.js)
    const dmPromise = sendMsg({ type: "BILI_FETCH_DM_FAST", bv });
    if (!silent) {
      dmPromise.then((resp) => {
        if (resp && resp.ok && resp.xmlText) injectLiveScanSamples(bv, resp.xmlText);
      });
    }

    const local = await sendMsg({ type: "LOCAL_ANALYZE", bv, pages: 1, forceProbe: Boolean(silent) });
    if (local.ok && local.data && !local.data.error) {
      if (local.data.cached && local.data.result) {
        stopHotUpgrade();
        renderData(local.data.result);
        if (silent) showToast("已无缝接管为本地 BERT v3 引擎");
        return;
      }
      // Poll local progress for preview -> BERT v3 upgrade
      let showedPreview = false;
      const poll = async () => {
        const p = await sendMsg({ type: "LOCAL_PROGRESS", bv, pages: 1 });
        if (!p.ok || !p.data) return;
        const j = p.data;
        if (!silent && !showedPreview && j.stage) {
          updateLoadingMsg(`${j.stage}${j.detail ? " · " + j.detail : ""}`);
        }
        if (!silent && j.preview && !j.done && !showedPreview) {
          showedPreview = true;
          renderData(j.preview);
        }
        if (j.done || j.error) {
          clearInterval(pollTimer);
          hotUpgrading = false;
          if (j.result && !j.result.error) {
            stopHotUpgrade();
            renderData(j.result);
            if (silent) showToast("已无缝接管为本地 BERT v3 引擎");
          } else if (!silent) {
            bodyEl.innerHTML = `<div class="empty">分析失败：${esc(j.error || (j.result && j.result.error) || "未知错误")}</div>`;
          }
        }
      };
      pollTimer = setInterval(poll, 220);
      poll();
      return;
    }

    if (silent) {
      hotUpgrading = false;
      modeEl.textContent = "免后端词表";
      return;
    }

    // Ultra-fast non-blocking zero-backend render: reuse dmPromise, load replies in background!
    modeEl.textContent = "扫描中";
    updateLoadingMsg("本地 BERT v3 未启动 · 浏览器极速解析弹幕中…");
    const dm = await dmPromise;
    if (!dm || !dm.ok) {
      modeEl.textContent = "失败";
      bodyEl.innerHTML = `<div class="empty">${esc((dm && dm.error) || "抓取失败，请稍后重试")}</div>`;
      return;
    }
    const fastRes = self.SentilensLexicon.analyze(dm.view, dm.xmlText, []);
    renderData(fastRes);
    startHotUpgradeWatcher(bv);

    // Fetch hot comments asynchronously without blocking the radar render
    if (dm.view && dm.view.aid) {
      sendMsg({ type: "BILI_FETCH_REPLIES", aid: dm.view.aid }).then((rep) => {
        if (!rep || !rep.ok || !rep.replies || !rep.replies.length) return;
        if (getBV() !== bv || !lastData || lastData.model_backend !== "browser-lexicon") return;
        const merged = self.SentilensLexicon.analyze(dm.view, dm.xmlText, rep.replies);
        renderData(merged);
      });
    }
  }

  function openDrawer() {
    drawer.classList.add("open");
    const bv = getBV();
    currentBV = bv;
    runAnalysis(bv, false);
  }

  pill.addEventListener("click", openDrawer);
  shadow.getElementById("slClose").addEventListener("click", () => {
    drawer.classList.remove("open");
    stopHotUpgrade();
  });
  shadow.getElementById("slRefresh").addEventListener("click", () => runAnalysis(getBV(), true));

  // Watch Bilibili SPA route changes
  setInterval(() => {
    const bv = getBV();
    if (bv && bv !== currentBV) {
      currentBV = bv;
      filterDim = null;
      lastData = null;
      lastAnalyzedBV = null;
      stopHotUpgrade();
      if (drawer.classList.contains("open")) {
        runAnalysis(bv, true);
      }
    }
  }, 700);
})();
