// Sentilens MV3 background service worker
// Proxies requests to local Flask BERT v3 backend (127.0.0.1:5000) and Bilibili APIs.
// Optimized for ultra-fast zero-backend fallback: offline TTL cache + request dedup + non-blocking replies.

const LOCAL_BASE = "http://127.0.0.1:5000";
const OFFLINE_TTL_MS = 15000;
const DM_CACHE_TTL_MS = 30000;

let localOfflineUntil = 0;
const dmCache = new Map();     // bv -> { ts, view, xmlText }
const dmInFlight = new Map();  // bv -> Promise<{ ok, view?, xmlText?, error? }>

async function fetchWithTimeout(url, options = {}, timeoutMs = 2000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function handleLocalAnalyze(bv, pages = 1, forceProbe = false) {
  if (!forceProbe && Date.now() < localOfflineUntil) {
    return { ok: false, offline: true, fastSkipped: true, error: "local offline cached" };
  }
  try {
    const res = await fetchWithTimeout(
      `${LOCAL_BASE}/api/v2/analyze?bv=${encodeURIComponent(bv)}&pages=${pages}`,
      {},
      250
    );
    if (!res.ok) {
      return { ok: false, offline: false, error: `HTTP ${res.status}` };
    }
    localOfflineUntil = 0;
    const data = await res.json();
    return { ok: true, data };
  } catch (err) {
    localOfflineUntil = Date.now() + OFFLINE_TTL_MS;
    return { ok: false, offline: true, error: String((err && err.message) || err) };
  }
}

async function handleLocalProgress(bv, pages = 1) {
  try {
    const res = await fetchWithTimeout(
      `${LOCAL_BASE}/api/v2/progress?bv=${encodeURIComponent(bv)}&pages=${pages}`,
      {},
      2500
    );
    if (!res.ok) {
      return { ok: false, offline: false, error: `HTTP ${res.status}` };
    }
    const data = await res.json();
    return { ok: true, data };
  } catch (err) {
    return { ok: false, offline: true, error: String((err && err.message) || err) };
  }
}

async function handleLocalPing() {
  try {
    const res = await fetchWithTimeout(`${LOCAL_BASE}/v2`, { method: "HEAD" }, 350);
    if (res && res.ok) {
      localOfflineUntil = 0;
      return { ok: true };
    }
    return { ok: false };
  } catch (_err) {
    return { ok: false };
  }
}

async function handleBiliFetchDmFast(bv) {
  const cached = dmCache.get(bv);
  if (cached && Date.now() - cached.ts < DM_CACHE_TTL_MS) {
    return { ok: true, view: cached.view, xmlText: cached.xmlText, fromCache: true };
  }
  if (dmInFlight.has(bv)) {
    return dmInFlight.get(bv);
  }
  const job = (async () => {
    try {
      const viewRes = await fetchWithTimeout(
        `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bv)}`,
        { credentials: "include" },
        5000
      );
      const viewJson = await viewRes.json();
      if (viewJson.code !== 0 || !viewJson.data) {
        return { ok: false, error: `B站接口返回: ${viewJson.message || viewJson.code}` };
      }
      const view = viewJson.data;
      const cid = view.pages && view.pages[0] && view.pages[0].cid;
      if (!cid) return { ok: false, error: "未找到视频分P信息" };
      const xmlText = await fetchWithTimeout(
        `https://comment.bilibili.com/${cid}.xml`,
        {},
        6000
      ).then((r) => r.text());
      dmCache.set(bv, { ts: Date.now(), view, xmlText });
      return { ok: true, view, xmlText };
    } catch (err) {
      return { ok: false, error: `抓取失败: ${String((err && err.message) || err)}` };
    } finally {
      dmInFlight.delete(bv);
    }
  })();
  dmInFlight.set(bv, job);
  return job;
}

async function handleBiliFetchReplies(aid) {
  try {
    const j = await fetchWithTimeout(
      `https://api.bilibili.com/x/v2/reply/main?type=1&oid=${encodeURIComponent(aid)}&mode=3&next=0`,
      { credentials: "include" },
      4500
    ).then((r) => r.json());
    if (!j || j.code !== 0) return { ok: true, replies: [] };
    const reps = (j.data && j.data.replies) || [];
    const out = [];
    const seen = new Set();
    for (const x of reps) {
      const msg = ((x.content && x.content.message) || "").replace(/\s+/g, " ").trim();
      if (msg && !seen.has(msg)) {
        seen.add(msg);
        out.push({ text: msg, like: Number(x.like || 0) });
      }
      const sub = (x.replies || []).slice(0, 1);
      for (const sr of sub) {
        const sm = ((sr.content && sr.content.message) || "").replace(/\s+/g, " ").trim();
        if (sm && !seen.has(sm)) {
          seen.add(sm);
          out.push({ text: sm, like: Number(sr.like || 0) });
        }
      }
    }
    return { ok: true, replies: out };
  } catch (_err) {
    return { ok: true, replies: [] };
  }
}

async function handleBiliFetchBrowser(bv) {
  const dm = await handleBiliFetchDmFast(bv);
  if (!dm.ok) return dm;
  const rep = await handleBiliFetchReplies(dm.view.aid);
  return { ok: true, view: dm.view, xmlText: dm.xmlText, replies: rep.replies || [] };
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return false;
  if (msg.type === "LOCAL_ANALYZE") {
    handleLocalAnalyze(msg.bv, msg.pages || 1, Boolean(msg.forceProbe)).then(sendResponse);
    return true;
  }
  if (msg.type === "LOCAL_PROGRESS") {
    handleLocalProgress(msg.bv, msg.pages || 1).then(sendResponse);
    return true;
  }
  if (msg.type === "LOCAL_PING") {
    handleLocalPing().then(sendResponse);
    return true;
  }
  if (msg.type === "BILI_FETCH_DM_FAST") {
    handleBiliFetchDmFast(msg.bv).then(sendResponse);
    return true;
  }
  if (msg.type === "BILI_FETCH_REPLIES") {
    handleBiliFetchReplies(msg.aid).then(sendResponse);
    return true;
  }
  if (msg.type === "BILI_FETCH_BROWSER") {
    handleBiliFetchBrowser(msg.bv).then(sendResponse);
    return true;
  }
  return false;
});
