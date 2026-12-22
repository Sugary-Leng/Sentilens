// Sentilens — MARGIN Fine-Press Editorial × Darkroom 3D Optical Prism
// Shadow DOM floating sidebar for Bilibili video pages (dual-engine: local BERT v3 + zero-backend browser lexicon).
(function () {
  if (document.getElementById("sentilens-ext-root")) return;

  const DIMS = ["内容", "讲解", "画面", "音频", "节奏"];
  const DIM_EN = {
    "内容": "CONTENT",
    "讲解": "CLARITY",
    "画面": "VISUALS",
    "音频": "AUDIO",
    "节奏": "PACING"
  };
  const SPECTRAL = ["#34D399", "#00AEEC", "#818CF8", "#FBBF24", "#F0776F"];
  const GATE_MIN = 5;

  // Inject bundled MARGIN web fonts into document head so Shadow DOM can use them natively.
  if (!document.getElementById("sentilens-margin-fonts")) {
    const fStyle = document.createElement("style");
    fStyle.id = "sentilens-margin-fonts";
    fStyle.textContent = `
      @font-face {
        font-family: "Geist";
        src: url("${chrome.runtime.getURL("fonts/Geist.woff2")}") format("woff2");
        font-weight: 100 900;
        font-display: swap;
      }
      @font-face {
        font-family: "Geist Mono";
        src: url("${chrome.runtime.getURL("fonts/GeistMono.woff2")}") format("woff2");
        font-weight: 100 900;
        font-display: swap;
      }
      @font-face {
        font-family: "Instrument Serif";
        src: url("${chrome.runtime.getURL("fonts/InstrumentSerif.woff2")}") format("woff2");
        font-weight: 400;
        font-display: swap;
      }
      @font-face {
        font-family: "Instrument Serif";
        src: url("${chrome.runtime.getURL("fonts/InstrumentSerif-Italic.woff2")}") format("woff2");
        font-weight: 400;
        font-style: italic;
        font-display: swap;
      }
    `;
    (document.head || document.documentElement).appendChild(fStyle);
  }

  const host = document.createElement("div");
  host.id = "sentilens-ext-root";
  document.documentElement.appendChild(host);
  const shadow = host.attachShadow({ mode: "open" });

  const STYLE = `
    :host {
      all: initial;
      --mk-canvas: #F5F4F1;
      --mk-surface: #FFFFFF;
      --mk-dark: #111112;
      --mk-dark-2: #1A1A1C;
      --mk-ink: #17181A;
      --mk-muted: #5F6167;
      --mk-faint: #84868C;
      --mk-line: rgba(23, 24, 26, 0.085);
      --mk-chip: rgba(23, 24, 26, 0.045);
      --mk-hair: 0.5px;
      --mk-ring: 0 0 0 0.5px rgba(0, 0, 0, 0.07);
      --mk-sh-sm:
        0 2px 4px rgba(24, 22, 20, 0.05),
        0 7px 10px rgba(24, 22, 20, 0.04),
        0 18px 20px rgba(24, 22, 20, 0.025);
      --mk-sh-md:
        0 4px 10px rgba(0, 0, 0, 0.14),
        0 18px 28px rgba(0, 0, 0, 0.12);
      --mk-accent: #00AEEC;
      --mk-accent-deep: #0077A8;
      --mk-indigo: #4F46E5;
      --mk-pos: #0F7A4A;
      --mk-neg: #C8352F;
      --mk-warn: #B45309;
      --mk-sans: "Geist", "PingFang SC", "Microsoft YaHei UI", "Microsoft YaHei", system-ui, sans-serif;
      --mk-mono: "Geist Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
      --mk-display: "Instrument Serif", Georgia, "Songti SC", serif;
      --mk-ease: cubic-bezier(0.23, 1, 0.32, 1);
      font-family: var(--mk-sans);
      -webkit-font-smoothing: antialiased;
    }
    *, *::before, *::after { box-sizing: border-box; }

    /* ---- Floating launch pill ---- */
    .pill {
      position: fixed;
      right: 18px;
      bottom: 84px;
      z-index: 2147483000;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 9px 15px;
      border-radius: 999px;
      border: 0.5px solid rgba(255, 255, 255, 0.14);
      background: #141517;
      color: #F5F4F1;
      font-family: var(--mk-sans);
      font-size: 13px;
      font-weight: 500;
      letter-spacing: 0.01em;
      cursor: pointer;
      box-shadow: 0 10px 26px rgba(17, 17, 18, 0.28);
      transition: transform 0.18s var(--mk-ease), box-shadow 0.18s var(--mk-ease);
    }
    .pill:hover {
      transform: translateY(-2px);
      box-shadow: 0 14px 32px rgba(0, 174, 236, 0.24), 0 6px 14px rgba(17, 17, 18, 0.3);
    }
    .pill-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: linear-gradient(135deg, #00AEEC, #818CF8);
      box-shadow: 0 0 8px rgba(0, 174, 236, 0.75);
    }

    /* ---- Drawer shell ---- */
    .drawer {
      position: fixed;
      top: 0;
      right: 0;
      width: 432px;
      max-width: 95vw;
      height: 100vh;
      z-index: 2147483001;
      background: var(--mk-canvas);
      color: var(--mk-ink);
      border-left: 1px solid var(--mk-line);
      box-shadow: -16px 0 48px rgba(17, 17, 18, 0.16);
      display: flex;
      flex-direction: column;
      transform: translateX(100%);
      transition: transform 0.28s var(--mk-ease);
    }
    .drawer.open { transform: translateX(0); }

    /* ---- Header ---- */
    .hdr {
      padding: 16px 18px 14px;
      background: var(--mk-surface);
      border-bottom: 1px solid var(--mk-line);
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      flex-shrink: 0;
    }
    .brand-row {
      display: flex;
      align-items: baseline;
      gap: 8px;
    }
    .brand {
      font-family: var(--mk-display);
      font-size: 24px;
      font-weight: 400;
      line-height: 1;
      letter-spacing: -0.01em;
      color: var(--mk-ink);
    }
    .brand-mode {
      font-family: var(--mk-mono);
      font-size: 10px;
      font-weight: 500;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--mk-accent-deep);
      background: rgba(0, 174, 236, 0.11);
      padding: 3px 7px;
      border-radius: 999px;
    }
    .brand-mode.dark {
      color: #EDEDEE;
      background: #17181A;
    }
    .sub-title {
      font-size: 12px;
      color: var(--mk-muted);
      margin-top: 6px;
      line-height: 1.4;
      display: -webkit-box;
      -webkit-line-clamp: 1;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .hdr-acts { display: flex; gap: 6px; flex-shrink: 0; padding-top: 2px; }
    .icon-btn {
      width: 28px;
      height: 28px;
      border-radius: 8px;
      border: 1px solid var(--mk-line);
      background: var(--mk-canvas);
      color: var(--mk-muted);
      cursor: pointer;
      font-size: 14px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
    }
    .icon-btn:hover {
      border-color: var(--mk-ink);
      color: var(--mk-ink);
      background: #ECEAE4;
    }

    /* ---- Scroll body ---- */
    .body {
      flex: 1;
      overflow-y: auto;
      padding: 14px 16px 28px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }
    .body::-webkit-scrollbar { width: 5px; }
    .body::-webkit-scrollbar-thumb { background: rgba(23, 24, 26, 0.16); border-radius: 99px; }

    /* ---- Surface & Eyebrow ---- */
    .surface {
      background: var(--mk-surface);
      border-radius: 14px;
      box-shadow: var(--mk-ring), var(--mk-sh-sm);
      overflow: hidden;
    }
    .surface-pad { padding: 14px 16px; }
    .mk-eyebrow {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 10px;
      font-family: var(--mk-mono);
      font-size: 10.5px;
      font-weight: 500;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: var(--mk-faint);
    }
    .mk-eyebrow i {
      font-family: var(--mk-display);
      font-style: italic;
      font-size: 13.5px;
      letter-spacing: 0;
      text-transform: none;
      color: var(--mk-muted);
    }
    .mode-note {
      font-size: 11.5px;
      line-height: 1.5;
      color: var(--mk-muted);
      padding: 0 2px;
    }
    .mode-note b { color: var(--mk-ink); font-weight: 600; }

    @keyframes slReveal {
      from { opacity: 0; transform: translateY(6px); }
      to { opacity: 1; transform: translateY(0); }
    }
    .sl-in { animation: slReveal 0.26s var(--mk-ease) both; }

    /* ---- Darkroom 3D Optical Prism Viewport ---- */
    .darkroom {
      background: var(--mk-dark);
      color: #EDEDEE;
      border-radius: 16px;
      border: 1px solid rgba(255, 255, 255, 0.08);
      box-shadow: var(--mk-sh-md);
      overflow: hidden;
    }
    .dr-head {
      padding: 13px 16px 0;
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      font-family: var(--mk-mono);
      font-size: 10px;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      color: rgba(237, 237, 238, 0.56);
    }
    .dr-live {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: #38BDF8;
    }
    .dr-live::before {
      content: "";
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: #00AEEC;
      box-shadow: 0 0 8px #00AEEC;
    }
    .dr-canvas-wrap {
      position: relative;
      width: 100%;
      height: 224px;
    }
    .dr-canvas-wrap canvas {
      display: block;
      width: 100%;
      height: 224px;
    }
    .dr-divider {
      height: 1px;
      background: linear-gradient(90deg, transparent, rgba(255,255,255,0.10), transparent);
      margin: 0 16px;
    }
    .dr-scan-head {
      padding: 10px 16px 4px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-family: var(--mk-mono);
      font-size: 10px;
      letter-spacing: 0.06em;
      color: rgba(237, 237, 238, 0.5);
    }
    .scan-stage {
      position: relative;
      height: 88px;
      margin: 2px 12px 6px;
      border-radius: 10px;
      background: rgba(255, 255, 255, 0.025);
      overflow: hidden;
      -webkit-mask-image: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent);
      mask-image: linear-gradient(90deg, transparent, #000 10%, #000 90%, transparent);
    }
    .scan-beam {
      position: absolute;
      top: 0;
      bottom: 0;
      left: 50%;
      width: 1.5px;
      transform: translateX(-50%);
      background: linear-gradient(180deg, transparent, #00AEEC 30%, #FFFFFF 50%, #00AEEC 70%, transparent);
      box-shadow: 0 0 14px rgba(0, 174, 236, 0.85), 0 0 30px rgba(0, 174, 236, 0.35);
      z-index: 3;
    }
    @keyframes slDkPos {
      0% { transform: translateX(380px); color: #D1D5DB; background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); opacity: 0; }
      10% { opacity: 1; }
      46% { color: #D1D5DB; background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); }
      52% { color: #4ADE80; background: rgba(74,222,128,0.14); border-color: rgba(74,222,128,0.38); }
      90% { opacity: 1; }
      100% { transform: translateX(-220px); color: #4ADE80; background: rgba(74,222,128,0.14); border-color: rgba(74,222,128,0.38); opacity: 0; }
    }
    @keyframes slDkNeg {
      0% { transform: translateX(380px); color: #D1D5DB; background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); opacity: 0; }
      10% { opacity: 1; }
      46% { color: #D1D5DB; background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); }
      52% { color: #F87171; background: rgba(248,113,113,0.16); border-color: rgba(248,113,113,0.42); }
      90% { opacity: 1; }
      100% { transform: translateX(-220px); color: #F87171; background: rgba(248,113,113,0.16); border-color: rgba(248,113,113,0.42); opacity: 0; }
    }
    @keyframes slDkSelf {
      0% { transform: translateX(380px); color: #D1D5DB; background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); opacity: 0; text-decoration: none; }
      10% { opacity: 1; }
      46% { color: #D1D5DB; background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); text-decoration: none; opacity: 0.9; }
      52% { color: #6B7280; background: rgba(255,255,255,0.02); border-color: rgba(255,255,255,0.05); text-decoration: line-through; opacity: 0.4; }
      90% { opacity: 0.34; }
      100% { transform: translateX(-220px); color: #6B7280; background: rgba(255,255,255,0.02); border-color: rgba(255,255,255,0.05); text-decoration: line-through; opacity: 0; }
    }
    @keyframes slDkNeu {
      0% { transform: translateX(380px); color: #D1D5DB; background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.1); opacity: 0; }
      10% { opacity: 0.86; }
      52% { color: #9CA3AF; background: rgba(255,255,255,0.04); border-color: rgba(255,255,255,0.08); }
      90% { opacity: 0.65; }
      100% { transform: translateX(-220px); color: #9CA3AF; background: rgba(255,255,255,0.04); border-color: rgba(255,255,255,0.08); opacity: 0; }
    }
    .scan-pill {
      position: absolute;
      left: 0;
      white-space: nowrap;
      font-size: 11px;
      padding: 2.5px 9px;
      border-radius: 999px;
      border: 0.5px solid rgba(255, 255, 255, 0.1);
      font-family: var(--mk-sans);
      z-index: 2;
    }
    .scan-pill.pos { animation: slDkPos 4.5s linear infinite; }
    .scan-pill.neg { animation: slDkNeg 4.8s linear infinite; }
    .scan-pill.self { animation: slDkSelf 4.6s linear infinite; }
    .scan-pill.neu { animation: slDkNeu 4.9s linear infinite; }
    .dr-status {
      padding: 6px 16px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-family: var(--mk-mono);
      font-size: 11px;
      color: rgba(237, 237, 238, 0.72);
    }
    .dr-legend {
      display: flex;
      gap: 10px;
      font-size: 10px;
      color: rgba(237, 237, 238, 0.45);
    }
    .dr-legend i {
      display: inline-block;
      width: 5px;
      height: 5px;
      border-radius: 50%;
      margin-right: 4px;
      vertical-align: middle;
    }

    /* ---- Metrics ribbon ---- */
    .metrics-grid {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
    }
    .m-cell {
      padding: 12px 10px;
      text-align: center;
      position: relative;
    }
    .m-cell + .m-cell::before {
      content: "";
      position: absolute;
      left: 0;
      top: 14px;
      bottom: 14px;
      width: 1px;
      background: var(--mk-line);
    }
    .m-val {
      font-family: var(--mk-mono);
      font-size: 19px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      letter-spacing: -0.02em;
      color: var(--mk-ink);
    }
    .m-lab {
      font-family: var(--mk-mono);
      font-size: 10px;
      letter-spacing: 0.06em;
      text-transform: uppercase;
      color: var(--mk-faint);
      margin-top: 3px;
    }

    /* ---- Radar & dimension list ---- */
    .radar-wrap { display: flex; justify-content: center; padding: 2px 0 4px; }
    .radar-wrap svg { width: 236px; height: 214px; overflow: visible; }
    .radar-node { cursor: pointer; }
    .dim-list {
      margin-top: 6px;
      border-top: 1px solid var(--mk-line);
      padding-top: 6px;
    }
    .dim-row {
      display: grid;
      grid-template-columns: 42px 1fr 44px 48px;
      align-items: center;
      gap: 10px;
      padding: 6px 8px;
      border-radius: 8px;
      font-size: 12.5px;
      cursor: pointer;
      transition: background 0.15s ease;
    }
    .dim-row:hover, .dim-row.active { background: rgba(0, 174, 236, 0.08); }
    .dim-row.selected { background: rgba(79, 70, 229, 0.09); }
    .bar-bg { height: 6px; border-radius: 99px; background: rgba(23, 24, 26, 0.06); overflow: hidden; }
    .bar-fg { height: 100%; border-radius: 99px; transition: width 0.35s var(--mk-ease); }
    .dim-score {
      text-align: right;
      font-family: var(--mk-mono);
      font-size: 12.5px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .dim-vol {
      text-align: right;
      font-family: var(--mk-mono);
      font-size: 10.5px;
      color: var(--mk-faint);
      font-variant-numeric: tabular-nums;
    }

    /* ---- High-contrast accent timeline ---- */
    .heat {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 6px;
      height: 60px;
      padding: 10px 4px 0;
      border-bottom: 1px solid rgba(23, 24, 26, 0.14);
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
      max-width: 18px;
      min-width: 6px;
      border-radius: 5px 5px 1px 1px;
      background: linear-gradient(180deg, #00AEEC, #4F46E5);
      box-shadow: 0 2px 8px rgba(0, 174, 236, 0.22);
      transition: transform 0.16s var(--mk-ease), filter 0.16s ease;
    }
    .heat-col:hover .heat-bar {
      transform: scaleY(1.08);
      transform-origin: bottom;
      filter: brightness(1.08);
    }
    .heat-bar.peak {
      background: linear-gradient(180deg, #C8352F, #E56B66);
      box-shadow: 0 2px 10px rgba(200, 53, 47, 0.34);
    }
    .heat-bar.peak::after {
      content: "";
      position: absolute;
      top: -6px;
      left: 50%;
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: #C8352F;
      box-shadow: 0 0 8px rgba(200, 53, 47, 0.8);
      transform: translateX(-50%);
    }
    .heat-axis {
      display: flex;
      justify-content: space-between;
      gap: 6px;
      margin-top: 6px;
      font-family: var(--mk-mono);
      font-size: 10px;
      color: var(--mk-faint);
      font-variant-numeric: tabular-nums;
    }
    .heat-axis span { flex: 1; text-align: center; }
    .heat-short {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .heat-short-top {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      font-size: 12px;
      color: var(--mk-muted);
    }
    .heat-short-top .mono {
      font-family: var(--mk-mono);
      font-size: 11px;
      color: var(--mk-faint);
    }
    .heat-short-track {
      height: 6px;
      border-radius: 99px;
      background: rgba(23, 24, 26, 0.06);
      overflow: hidden;
    }
    .heat-short-fill {
      height: 100%;
      border-radius: 99px;
      background: linear-gradient(90deg, #00AEEC, #4F46E5 55%, #C8352F);
      box-shadow: 0 0 10px rgba(0, 174, 236, 0.3);
    }
    .heat-short-note { font-size: 11px; color: var(--mk-faint); }

    /* ---- True MARGIN Evidence Stream (zero nested boxes!) ---- */
    .ev-head {
      padding: 12px 16px 0;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid var(--mk-line);
    }
    .tabs { display: flex; gap: 18px; }
    .tab {
      background: none;
      border: none;
      padding: 2px 0 10px;
      font-family: var(--mk-sans);
      font-size: 12.5px;
      font-weight: 500;
      color: var(--mk-faint);
      cursor: pointer;
      border-bottom: 2px solid transparent;
      transition: color 0.15s ease;
    }
    .tab.active {
      color: var(--mk-ink);
      font-weight: 600;
      border-bottom-color: var(--mk-accent);
    }
    .tab span {
      font-family: var(--mk-mono);
      font-size: 11px;
      margin-left: 4px;
      color: var(--mk-faint);
    }
    .filter-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      font-family: var(--mk-mono);
      font-size: 10.5px;
      color: var(--mk-indigo);
      background: rgba(79, 70, 229, 0.09);
      border: none;
      border-radius: 999px;
      padding: 2px 8px;
      margin-bottom: 8px;
      cursor: pointer;
    }
    .ev-stream { display: flex; flex-direction: column; }
    .ev-row {
      display: grid;
      grid-template-columns: 62px 1fr;
      gap: 12px;
      padding: 13px 16px;
      border-bottom: 1px solid var(--mk-line);
      transition: background 0.15s ease;
    }
    .ev-row:last-child { border-bottom: none; }
    .ev-row:hover { background: rgba(23, 24, 26, 0.022); }
    .ev-gutter {
      padding-top: 2px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
    }
    .seek-link {
      background: none;
      border: none;
      padding: 0;
      font-family: var(--mk-mono);
      font-size: 11.5px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
      color: var(--mk-accent-deep);
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 2px;
      transition: color 0.15s ease;
    }
    .seek-link:hover { color: var(--mk-indigo); text-decoration: underline; }
    .ev-static {
      font-family: var(--mk-mono);
      font-size: 11px;
      font-variant-numeric: tabular-nums;
      color: var(--mk-faint);
    }
    .ev-content { min-width: 0; }
    .ev-text {
      font-size: 13.5px;
      line-height: 1.7;
      color: var(--mk-ink);
      word-break: break-word;
    }
    .ev-meta {
      margin-top: 4px;
      display: flex;
      align-items: center;
      gap: 6px;
      font-family: var(--mk-mono);
      font-size: 10.5px;
      letter-spacing: 0.03em;
      color: var(--mk-faint);
    }
    .ev-dot {
      width: 5.5px;
      height: 5.5px;
      border-radius: 50%;
      background: #A3A5AA;
    }
    .ev-dot.neg { background: var(--mk-neg); }
    .ev-dot.pos { background: var(--mk-pos); }

    .empty {
      text-align: center;
      color: var(--mk-faint);
      font-size: 12.5px;
      padding: 26px 12px;
    }
    .toast {
      position: fixed;
      right: 450px;
      bottom: 84px;
      z-index: 2147483002;
      background: #17181A;
      color: #F5F4F1;
      font-family: var(--mk-mono);
      font-size: 11.5px;
      padding: 7px 12px;
      border-radius: 8px;
      opacity: 0;
      pointer-events: none;
      transition: opacity 0.2s ease;
    }
    .toast.show { opacity: 0.95; }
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
          <div class="brand-row">
            <div class="brand">Sentilens</div>
            <span class="brand-mode" id="slMode">STANDBY</span>
          </div>
          <div class="sub-title" id="slTitle">打开 B 站视频后点击刷新</div>
        </div>
        <div class="hdr-acts">
          <button class="icon-btn" id="slRefresh" title="重新分析">↻</button>
          <button class="icon-btn" id="slClose" title="收起">✕</button>
        </div>
      </div>
      <div class="body" id="slBody">
        <div class="empty">准备就绪…</div>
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
  let prismRaf = null;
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
    toastTimer = setTimeout(() => toastEl.classList.remove("show"), 1700);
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
    showToast(`SEEK ${mm}:${ss}`);
  }

  function isRealTimestamp(t) {
    return /^\d{1,3}:\d{2}$/.test(String(t || "").trim());
  }

  function parseSec(q) {
    if (typeof q.sec === "number") return q.sec;
    const m = String(q.t || "").match(/^(\d{1,3}):(\d{2})$/);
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
    if (score >= 80) return "linear-gradient(90deg,#0F7A4A,#10B981)";
    if (score >= 65) return "linear-gradient(90deg,#00AEEC,#4F46E5)";
    return "linear-gradient(90deg,#C8352F,#E56B66)";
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

  /* ---------- 3D Canvas Optical Prism inside Obsidian Darkroom ---------- */
  function stopPrismCanvas() {
    if (prismRaf) {
      cancelAnimationFrame(prismRaf);
      prismRaf = null;
    }
  }

  function startPrismCanvas(canvas) {
    stopPrismCanvas();
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = canvas.clientWidth || 396;
    const H = 224;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    // Triangular prism vertices (local 3D space)
    const s = 46;
    const h = 68;
    const baseVerts = [
      [0, -h * 0.56, -s * 0.8],
      [-s * 0.78, h * 0.44, -s * 0.35],
      [s * 0.78, h * 0.44, -s * 0.35],
      [0, -h * 0.56, s * 0.8],
      [-s * 0.78, h * 0.44, s * 0.35],
      [s * 0.78, h * 0.44, s * 0.35]
    ];
    const faces = [
      [0, 1, 2], // back
      [3, 4, 5], // front
      [0, 3, 4, 1], // left
      [0, 2, 5, 3], // right
      [1, 4, 5, 2]  // bottom
    ];

    const photons = Array.from({ length: 18 }, () => ({
      t: Math.random(),
      ray: Math.floor(Math.random() * 5),
      speed: 0.008 + Math.random() * 0.009,
      size: 1.0 + Math.random() * 1.4
    }));

    function project(v, ry, rx) {
      const cy = Math.cos(ry), sy = Math.sin(ry);
      const x1 = v[0] * cy - v[2] * sy;
      const z1 = v[0] * sy + v[2] * cy;
      const cx = Math.cos(rx), sx = Math.sin(rx);
      const y2 = v[1] * cx - z1 * sx;
      const z2 = v[1] * sx + z1 * cx;
      const fov = 320 / (320 + z2 + 40);
      return [W * 0.44 + x1 * fov, H * 0.52 + y2 * fov, z2];
    }

    let t0 = performance.now();
    function frame(now) {
      const dt = (now - t0) * 0.001;
      ctx.clearRect(0, 0, W, H);

      // Subtle darkroom ambient radial glow
      const bg = ctx.createRadialGradient(W * 0.44, H * 0.5, 10, W * 0.44, H * 0.5, 150);
      bg.addColorStop(0, "rgba(0, 174, 236, 0.14)");
      bg.addColorStop(0.55, "rgba(79, 70, 229, 0.06)");
      bg.addColorStop(1, "rgba(17, 17, 18, 0)");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      const ry = dt * 0.55;
      const rx = 0.22 + Math.sin(dt * 0.65) * 0.14;
      const pts = baseVerts.map((v) => project(v, ry, rx));

      const entryX = W * 0.37;
      const entryY = H * 0.52;
      const exitX = W * 0.51;
      const exitY = H * 0.51;

      // 1. Incident collimated white beam (left -> prism)
      ctx.save();
      const beamGrad = ctx.createLinearGradient(0, entryY - 22, entryX, entryY);
      beamGrad.addColorStop(0, "rgba(255,255,255,0)");
      beamGrad.addColorStop(0.45, "rgba(255,255,255,0.45)");
      beamGrad.addColorStop(1, "rgba(255,255,255,0.95)");
      ctx.strokeStyle = beamGrad;
      ctx.lineWidth = 5;
      ctx.shadowColor = "rgba(255,255,255,0.6)";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(0, entryY - 18);
      ctx.lineTo(entryX, entryY);
      ctx.stroke();

      ctx.shadowBlur = 0;
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = "rgba(255,255,255,0.95)";
      ctx.beginPath();
      ctx.moveTo(0, entryY - 18);
      ctx.lineTo(entryX, entryY);
      ctx.stroke();
      ctx.restore();

      // 2. Five-ray spectral dispersion fan (prism -> right aspect labels)
      const rightX = W - 54;
      DIMS.forEach((d, i) => {
        const ty = 42 + i * 35;
        const col = SPECTRAL[i];
        ctx.save();
        const sg = ctx.createLinearGradient(exitX, exitY, rightX, ty);
        sg.addColorStop(0, col);
        sg.addColorStop(0.7, col + "66");
        sg.addColorStop(1, col + "18");
        ctx.strokeStyle = sg;
        ctx.lineWidth = 2.6 + Math.sin(dt * 2 + i) * 0.6;
        ctx.shadowColor = col;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.moveTo(exitX, exitY);
        ctx.lineTo(rightX - 10, ty);
        ctx.stroke();
        ctx.restore();

        // Aspect endpoint node & label
        ctx.fillStyle = col;
        ctx.beginPath();
        ctx.arc(rightX - 8, ty, 2.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '500 11px "Geist", "PingFang SC", "Microsoft YaHei", sans-serif';
        ctx.fillStyle = "rgba(237,237,238,0.82)";
        ctx.fillText(d, rightX + 2, ty + 4);
      });

      // Flowing photon particles along the 5 dispersed rays
      photons.forEach((p) => {
        p.t = (p.t + p.speed) % 1;
        const ty = 42 + p.ray * 35;
        const px = exitX + (rightX - 10 - exitX) * p.t;
        const py = exitY + (ty - exitY) * p.t;
        ctx.fillStyle = SPECTRAL[p.ray];
        ctx.globalAlpha = Math.sin(p.t * Math.PI) * 0.9;
        ctx.beginPath();
        ctx.arc(px, py, p.size, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.globalAlpha = 1;

      // 3. Draw 3D translucent glass prism faces sorted back-to-front
      const sorted = faces
        .map((f, idx) => ({
          f,
          idx,
          z: f.reduce((sum, vi) => sum + pts[vi][2], 0) / f.length
        }))
        .sort((a, b) => b.z - a.z);

      sorted.forEach(({ f, idx }) => {
        ctx.beginPath();
        f.forEach((vi, k) => {
          if (k === 0) ctx.moveTo(pts[vi][0], pts[vi][1]);
          else ctx.lineTo(pts[vi][0], pts[vi][1]);
        });
        ctx.closePath();

        const fg = ctx.createLinearGradient(
          pts[f[0]][0], pts[f[0]][1],
          pts[f[f.length - 1]][0], pts[f[f.length - 1]][1]
        );
        if (idx % 2 === 0) {
          fg.addColorStop(0, "rgba(255,255,255,0.16)");
          fg.addColorStop(1, "rgba(0,174,236,0.08)");
        } else {
          fg.addColorStop(0, "rgba(129,140,248,0.14)");
          fg.addColorStop(1, "rgba(255,255,255,0.05)");
        }
        ctx.fillStyle = fg;
        ctx.fill();
        ctx.strokeStyle = "rgba(255,255,255,0.42)";
        ctx.lineWidth = 0.9;
        ctx.stroke();
      });

      // Internal bright refraction core line
      ctx.save();
      ctx.strokeStyle = "rgba(255,255,255,0.75)";
      ctx.lineWidth = 1.6;
      ctx.shadowColor = "#00AEEC";
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(entryX, entryY);
      ctx.lineTo(exitX, exitY);
      ctx.stroke();
      ctx.restore();

      prismRaf = requestAnimationFrame(frame);
    }
    prismRaf = requestAnimationFrame(frame);
  }

  /* ---------- Live Danmaku Capture for Darkroom Strip ---------- */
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
      { text: "捕获当前视频实时弹幕…", kind: "neu" },
      { text: "光线穿透棱镜色散中…", kind: "neu" },
      { text: "自嘲语义自动剔除…", kind: "self" }
    ];
    const lanes = [10, 34, 58];
    return list.slice(0, 9).map((item, i) => {
      const top = lanes[i % 3];
      const slot = Math.floor(i / 3);
      const delay = -(0.5 + slot * 1.6 + (i % 3) * 0.5);
      const cls = ["pos", "neg", "self", "neu"].includes(item.kind) ? item.kind : "neu";
      return `<span class="scan-pill ${cls}" style="top:${top}px;animation-delay:${delay.toFixed(2)}s">${esc(item.text)}</span>`;
    }).join("");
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
    if (tag) tag.textContent = `LIVE · ${picked.length} LINES`;
  }

  function renderLoadingStage(bv, statusText) {
    titleEl.textContent = `Scanning ${bv} …`;
    const liveDom = grabLiveDomDanmaku();
    bodyEl.innerHTML = `
      <div class="darkroom sl-in">
        <div class="dr-head">
          <span>01 · OPTICAL SPECTRUM</span>
          <span class="dr-live">DISPERSION</span>
        </div>
        <div class="dr-canvas-wrap">
          <canvas id="slPrismCanvas"></canvas>
        </div>
        <div class="dr-divider"></div>
        <div class="dr-scan-head">
          <span>02 · DANMAKU BEAM</span>
          <span id="slScanTag">${liveDom.length >= 2 ? `DOM · ${liveDom.length} LINES` : "CAPTURING…"}</span>
        </div>
        <div class="scan-stage" id="slScanTrack">
          <div class="scan-beam"></div>
          ${renderScanPills(liveDom)}
        </div>
        <div class="dr-status">
          <span id="slLoadMsg">${esc(statusText || "Initializing…")}</span>
          <span class="dr-legend">
            <span><i style="background:#4ADE80"></i>正</span>
            <span><i style="background:#F87171"></i>负</span>
            <span><i style="background:#6B7280"></i>自嘲</span>
          </span>
        </div>
      </div>
    `;
    startPrismCanvas(bodyEl.querySelector("#slPrismCanvas"));
  }

  function updateLoadingMsg(msg) {
    const el = bodyEl.querySelector("#slLoadMsg");
    if (el) el.textContent = msg;
  }

  /* ---------- Radar SVG ---------- */
  function buildRadarSVG(scores, activeDim) {
    const cx = 118, cy = 107, R = 74;
    const angles = DIMS.map((_, i) => -Math.PI / 2 + (i * 2 * Math.PI) / 5);
    const pt = (r, i) => [cx + r * Math.cos(angles[i]), cy + r * Math.sin(angles[i])];
    const polyStr = (r) => angles.map((_, i) => pt(r, i).join(",")).join(" ");

    const defs = `<defs>
      <linearGradient id="slRadarGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#00AEEC" stop-opacity="0.24"/>
        <stop offset="100%" stop-color="#4F46E5" stop-opacity="0.14"/>
      </linearGradient>
    </defs>`;

    let rings = [0.25, 0.5, 0.75, 1].map((f) =>
      `<polygon points="${polyStr(R * f)}" fill="none" stroke="rgba(23,24,26,0.08)" stroke-width="1"/>`
    ).join("");
    rings += `<circle cx="${cx}" cy="${cy}" r="${R * 0.16}" fill="none" stroke="rgba(23,24,26,0.22)" stroke-dasharray="3 3" stroke-width="1"/>`;
    const axes = angles.map((_, i) => {
      const [x, y] = pt(R, i);
      return `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(23,24,26,0.07)" stroke-width="1"/>`;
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
            fill="${gated ? "#FFFFFF" : "#00AEEC"}"
            stroke="${isAct ? "#4F46E5" : (gated ? "#A3A5AA" : "#FFFFFF")}"
            stroke-width="${isAct ? 2.2 : (gated ? 1.5 : 1.5)}"/>
          <text x="${lx}" y="${ly + 4}" text-anchor="middle"
            font-size="${isAct ? 12 : 11}" font-weight="${isAct ? 700 : 500}"
            font-family="Geist, PingFang SC, Microsoft YaHei, sans-serif"
            fill="${isAct ? "#0077A8" : (gated ? "#84868C" : "#17181A")}">${d}</text>
        </g>`;
    }).join("");

    const area = validCount >= 1
      ? `<polygon points="${allPts.join(" ")}" fill="url(#slRadarGrad)" stroke="#00AEEC" stroke-width="1.8" stroke-linejoin="round"/>`
      : "";

    return `<svg viewBox="0 0 236 214">${defs}${rings}${axes}${area}${nodes}</svg>`;
  }

  /* ---------- Hot Upgrade Watcher ---------- */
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
        modeEl.textContent = "SYNCING…";
        runAnalysis(bv, true, true);
      }
    }, 4000);
  }

  /* ---------- Main MARGIN Result Renderer ---------- */
  function renderData(res) {
    stopPrismCanvas();
    lastData = res;
    titleEl.textContent = `${res.title || res.bvid} · ${res.owner || ""}`;

    let modeLabel = "BERT V3";
    let modeDark = true;
    let modeTip = "";
    if (res.model_backend === "preview") {
      modeLabel = "PREVIEW";
      modeDark = false;
      modeTip = "⚡ <b>词表秒出预览</b> · 本地 BERT v3 正在后台精算并融合热评，即将无感刷新…";
    } else if (res.model_backend === "browser-lexicon") {
      modeLabel = "LEXICON";
      modeDark = false;
      modeTip = "<b>浏览器免后端模式</b> · 无需本地环境即可体验；启动 <code>app_lite.py</code> 自动升级为 BERT v3。";
    } else if (res.model_backend === "lexicon") {
      modeLabel = "LEXICON";
      modeDark = false;
      modeTip = "本地服务未加载模型权重，当前为词表降级模式。";
    }
    modeEl.textContent = modeLabel;
    modeEl.className = "brand-mode" + (modeDark ? " dark" : "");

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
          <div class="bar-bg"><div class="bar-fg" style="width:${gated ? 0 : s.score}%;background:${gated ? "rgba(23,24,26,0.12)" : barColor(s.score)}"></div></div>
          <span class="dim-score" style="color:${gated ? "var(--mk-faint)" : "var(--mk-ink)"}">${gated ? "—" : s.score.toFixed(0)}</span>
          <span class="dim-vol" title="${ci ? `Wilson 95% CI [${ci[0]}%, ${ci[1]}%]` : "样本不足 GATE_MIN=5 或节奏只报量"}">${vol}</span>
        </div>`;
    }).join("");

    const counts = (res.heatmap && res.heatmap.counts) || [];
    const mx = Math.max(1, ...counts);
    const totalNeg = counts.reduce((a, b) => a + b, 0);
    const ratePct = Math.min(100, Math.max(6, Math.round((res.complaint_rate || 0) * 900)));
    const heatHtml = counts.length <= 1
      ? `<div class="heat-short">
          <div class="heat-short-top">
            <span class="mono">00:00 — 05:00</span>
            <span>共 <b style="color:var(--mk-neg);font-family:var(--mk-mono)">${totalNeg}</b> 条负面信号</span>
          </div>
          <div class="heat-short-track"><div class="heat-short-fill" style="width:${ratePct}%"></div></div>
          <div class="heat-short-note">单段汇总 · 点击下方行首时间戳秒跳播放器</div>
        </div>`
      : `<div class="heat">${counts.map((c, i) => `
          <div class="heat-col" data-seek="${i * 300}"
            data-range="${String(i * 5).padStart(2, "0")}:00–${String((i + 1) * 5).padStart(2, "0")}:00"
            data-cnt="${c}">
            <div class="heat-bar${c === mx && c > 0 ? " peak" : ""}"
              style="height:${Math.max(14, Math.round((c / mx) * 100))}%"></div>
          </div>`).join("")}</div>
        <div class="heat-axis">${counts.map((_, i) => `<span>${i * 5}m</span>`).join("")}</div>`;

    // Build MARGIN evidence stream rows (zero nested boxes, fix non-timestamp bug)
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
        ? allQuotes.slice(0, 15).map((q) => {
            const hasTs = isRealTimestamp(q.t);
            const gutter = hasTs
              ? `<button class="seek-link" data-seek="${parseSec(q)}">${esc(q.t)} ↗</button>`
              : `<span class="ev-static">${esc(q.t || "COMMENT")}</span>`;
            return `
              <div class="ev-row">
                <div class="ev-gutter">${gutter}</div>
                <div class="ev-content">
                  <div class="ev-text">${esc(q.text)}</div>
                  <div class="ev-meta">
                    <i class="ev-dot ${q.pol}"></i>
                    <span>${esc(q.dim)} · ${DIM_EN[q.dim] || ""} · ${q.pol === "neg" ? "批评" : "正向"}</span>
                  </div>
                </div>
              </div>`;
          }).join("")
        : `<div class="empty">${filterDim ? `「${esc(filterDim)}」暂无高置信度例句` : "暂无高置信度弹幕例句"}</div>`)
      : (comments.length
        ? comments.slice(0, 20).map((c) => `
            <div class="ev-row">
              <div class="ev-gutter">
                <span class="ev-static">▲ ${fmtNum(c.like)}</span>
              </div>
              <div class="ev-content">
                <div class="ev-text">${esc(c.text)}</div>
                <div class="ev-meta">
                  <i class="ev-dot ${c.pol === "neg" ? "neg" : (c.pol === "pos" ? "pos" : "")}"></i>
                  <span>${(c.dims || []).length ? esc(c.dims.join(" / ")) : "HOT COMMENT"}</span>
                </div>
              </div>
            </div>`).join("")
        : `<div class="empty">${filterDim ? `「${esc(filterDim)}」暂无相关热评` : "未抓到热评（登录 B 站或配置 SESSDATA 可获取更多）"}</div>`);

    bodyEl.innerHTML = `
      ${modeTip ? `<div class="mode-note sl-in">${modeTip}</div>` : ""}
      <div class="surface sl-in">
        <div class="metrics-grid">
          <div class="m-cell"><div class="m-val">${fmtNum(res.n_danmaku)}</div><div class="m-lab">DANMAKU</div></div>
          <div class="m-cell"><div class="m-val" style="color:${(res.complaint_rate || 0) >= 0.08 ? "var(--mk-neg)" : "var(--mk-ink)"}">${res.complaint_rate != null ? (res.complaint_rate * 100).toFixed(1) + "%" : "—"}</div><div class="m-lab">NEG RATE</div></div>
          <div class="m-cell"><div class="m-val">${fmtNum((res.comment_stats && res.comment_stats.n) || 0)}</div><div class="m-lab">COMMENTS</div></div>
        </div>
      </div>

      <div class="surface surface-pad sl-in">
        <div class="mk-eyebrow"><span>01 · QUALITY RADAR</span><i>Click aspect to filter</i></div>
        <div class="radar-wrap" id="slRadarWrap">${buildRadarSVG(scores, filterDim)}</div>
        <div class="dim-list">${dimRows}</div>
      </div>

      ${counts.length ? `
      <div class="surface surface-pad sl-in">
        <div class="mk-eyebrow">
          <span>02 · NEGATIVE TIMELINE</span>
          <i id="slHeatInfo">${counts.length <= 1 ? "Single bucket" : "Hover · Click to seek"}</i>
        </div>
        ${heatHtml}
      </div>` : ""}

      <div class="surface sl-in">
        <div class="ev-head">
          <div class="tabs">
            <button class="tab${activeTab === "quotes" ? " active" : ""}" data-tab="quotes">弹幕例句<span>${allQuotes.length}</span></button>
            <button class="tab${activeTab === "comments" ? " active" : ""}" data-tab="comments">高赞热评<span>${comments.length}</span></button>
          </div>
          ${filterDim ? `<button class="filter-pill" id="slClearFilter">${esc(filterDim)} ✕</button>` : ""}
        </div>
        <div class="ev-stream">${evHtml}</div>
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
          heatInfo.textContent = `${col.getAttribute("data-range")} · ${col.getAttribute("data-cnt")} hits`;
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

  /* ---------- Dual-Engine Analysis Controller ---------- */
  async function runAnalysis(bv, force = false, silent = false) {
    if (!bv) {
      stopHotUpgrade();
      stopPrismCanvas();
      bodyEl.innerHTML = `<div class="empty">当前页面未检测到 BV 号</div>`;
      return;
    }
    if (!force && bv === lastAnalyzedBV && lastData) return;
    clearInterval(pollTimer);
    if (!silent) {
      stopHotUpgrade();
      lastAnalyzedBV = bv;
      modeEl.textContent = "SCANNING";
      modeEl.className = "brand-mode";
      renderLoadingStage(bv, "Probing local BERT v3…");
    }

    // Parallel fast danmaku fetch (deduplicated in background.js)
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
        if (silent) showToast("UPGRADED · BERT V3");
        return;
      }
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
            if (silent) showToast("UPGRADED · BERT V3");
          } else if (!silent) {
            stopPrismCanvas();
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
      modeEl.textContent = "LEXICON";
      return;
    }

    // Ultra-fast non-blocking zero-backend render
    updateLoadingMsg("Browser lexicon fallback…");
    const dm = await dmPromise;
    if (!dm || !dm.ok) {
      stopPrismCanvas();
      modeEl.textContent = "ERROR";
      bodyEl.innerHTML = `<div class="empty">${esc((dm && dm.error) || "抓取失败，请稍后重试")}</div>`;
      return;
    }
    const fastRes = self.SentilensLexicon.analyze(dm.view, dm.xmlText, []);
    renderData(fastRes);
    startHotUpgradeWatcher(bv);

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
    stopPrismCanvas();
  });
  shadow.getElementById("slRefresh").addEventListener("click", () => runAnalysis(getBV(), true));

  setInterval(() => {
    const bv = getBV();
    if (bv && bv !== currentBV) {
      currentBV = bv;
      filterDim = null;
      lastData = null;
      lastAnalyzedBV = null;
      stopHotUpgrade();
      stopPrismCanvas();
      if (drawer.classList.contains("open")) {
        runAnalysis(bv, true);
      }
    }
  }, 700);
})();
