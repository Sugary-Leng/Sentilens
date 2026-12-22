// Sentilens MV3 background service worker
// Proxies requests to local Flask BERT v3 backend (127.0.0.1:5000) and Bilibili APIs.

const LOCAL_BASE = "http://127.0.0.1:5000";

async function fetchWithTimeout(url, options = {}, timeoutMs = 2000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function handleLocalAnalyze(bv, pages = 1) {
  try {
    const res = await fetchWithTimeout(
      `${LOCAL_BASE}/api/v2/analyze?bv=${encodeURIComponent(bv)}&pages=${pages}`,
      {},
      450
    );
    if (!res.ok) {
      return { ok: false, offline: false, error: `HTTP ${res.status}` };
    }
    const data = await res.json();
    return { ok: true, data };
  } catch (err) {
    return { ok: false, offline: true, error: String(err && err.message || err) };
  }
}

async function handleLocalPing() {
  try {
    const res = await fetchWithTimeout(`${LOCAL_BASE}/v2`, { method: "HEAD" }, 350);
    return { ok: Boolean(res && res.ok) };
  } catch (_err) {
    return { ok: false };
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
    return { ok: false, offline: true, error: String(err && err.message || err) };
  }
}

async function handleBiliFetchBrowser(bv) {
  try {
    const viewRes = await fetchWithTimeout(
      `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bv)}`,
      { credentials: "include" },
      8000
    );
    const viewJson = await viewRes.json();
    if (viewJson.code !== 0 || !viewJson.data) {
      return { ok: false, error: `B站接口返回: ${viewJson.message || viewJson.code}` };
    }
    const data = viewJson.data;
    const firstPage = (data.pages || [])[0];
    if (!firstPage || !firstPage.cid) {
      return { ok: false, error: "未找到视频分P信息" };
    }

    const xmlPromise = fetchWithTimeout(
      `https://comment.bilibili.com/${firstPage.cid}.xml`,
      {},
      10000
    ).then((r) => r.text());

    const replyPromise = fetchWithTimeout(
      `https://api.bilibili.com/x/v2/reply/main?type=1&oid=${data.aid}&mode=3&next=0`,
      { credentials: "include" },
      6000
    )
      .then((r) => r.json())
      .then((j) => {
        if (!j || j.code !== 0) return [];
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
        return out;
      })
      .catch(() => []);

    const [xmlText, replies] = await Promise.all([xmlPromise, replyPromise]);
    return { ok: true, view: data, xmlText, replies };
  } catch (err) {
    return { ok: false, error: `抓取失败: ${String(err && err.message || err)}` };
  }
}

async function handleBiliFetchDmFast(bv) {
  try {
    const viewRes = await fetchWithTimeout(
      `https://api.bilibili.com/x/web-interface/view?bvid=${encodeURIComponent(bv)}`,
      { credentials: "include" },
      4000
    );
    const viewJson = await viewRes.json();
    const cid = viewJson && viewJson.data && viewJson.data.pages && viewJson.data.pages[0] && viewJson.data.pages[0].cid;
    if (!cid) return { ok: false };
    const xmlText = await fetchWithTimeout(
      `https://comment.bilibili.com/${cid}.xml`,
      {},
      5000
    ).then((r) => r.text());
    return { ok: true, xmlText };
  } catch (_err) {
    return { ok: false };
  }
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) return false;
  if (msg.type === "LOCAL_ANALYZE") {
    handleLocalAnalyze(msg.bv, msg.pages || 1).then(sendResponse);
    return true;
  }
  if (msg.type === "LOCAL_PING") {
    handleLocalPing().then(sendResponse);
    return true;
  }
  if (msg.type === "LOCAL_PROGRESS") {
    handleLocalProgress(msg.bv, msg.pages || 1).then(sendResponse);
    return true;
  }
  if (msg.type === "BILI_FETCH_BROWSER") {
    handleBiliFetchBrowser(msg.bv).then(sendResponse);
    return true;
  }
  if (msg.type === "BILI_FETCH_DM_FAST") {
    handleBiliFetchDmFast(msg.bv).then(sendResponse);
    return true;
  }
  return false;
});
