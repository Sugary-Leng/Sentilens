// Sentilens browser-side lightweight lexicon engine (zero-backend fallback)
// Mirrors video_quality.py keyword rules, experience self-blame exclusion, scoreDim & Wilson CI.
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.SentilensLexicon = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  const DIMS = ["内容", "讲解", "画面", "音频", "节奏"];
  const GATE_MIN = 5;

  const ASPECT_KW = {
    "内容": ["剧情", "编剧", "剧本", "故事", "结局", "反转", "逻辑", "人设", "洗白",
      "烂尾", "主角", "女主", "男主", "反派", "套路", "原著", "设定", "cp", "BE",
      "干货", "知识点", "信息量", "内容", "硬核", "考据", "细节"],
    "讲解": ["口误", "念稿", "口才", "普通话", "发音", "吐字", "口齿", "油腻", "做作",
      "文案", "配音", "解说", "语速", "尬", "尴尬", "主持", "口播",
      "听懂", "看懂", "跟不上", "讲解", "讲得", "深入浅出", "讲错", "跳步",
      "听不懂", "没听懂", "没懂", "看不懂", "没看懂", "不懂", "没明白", "听明白"],
    "画面": ["画质", "运镜", "镜头", "特效", "调色", "滤镜", "画面", "像素", "清晰度",
      "分辨率", "构图", "取景", "打光", "服化", "卡顿", "糊", "马赛克",
      "高清", "4k", "1080", "屏摄", "竖屏", "横屏", "亮度", "曝光"],
    "音频": ["bgm", "配乐", "音效", "音质", "音量", "口音", "耳机", "音乐", "唱功",
      "歌喉", "伴奏", "人声", "调音", "声线", "混音",
      "收音", "杂音", "电流声", "爆音", "破音", "回音", "底噪", "麦克", "听不见"],
    "节奏": ["节奏", "注水", "拖沓", "水时长", "快进", "倍速", "进度", "铺垫", "节奏感", "信息密度",
      "太慢", "好慢", "磨叽", "墨迹", "拖更"]
  };

  const NEG = ["难看", "难听", "无聊", "没意思", "太烂", "真烂", "烂尾", "烂片", "尬住", "看不下去",
    "弃了", "弃剧", "劝退", "注水", "水时长", "拖沓", "太拖", "标题党", "恰饭", "广告",
    "软广", "失望", "变味", "下头", "败好感", "恶心", "反感", "没内味", "夹带私货",
    "人设崩", "剧情崩", "翻车", "闪瞎", "刺眼", "画质差", "听不清", "音量小", "太小声",
    "太吵", "吵死", "讲错", "说错", "口误", "语速太快", "讲太快", "念经", "催眠",
    "照本宣科", "念课文", "赶进度", "跳步", "含糊", "听不懂", "没听懂", "看不懂", "跟不上"];

  const POS = ["好看", "好听", "牛逼", "nb", "666", "神作", "绝了", "绝绝子", "爱了", "上头",
    "太美", "好美", "喜欢", "名场面", "泪目", "泪崩", "哭死", "治愈", "舒服", "享受",
    "丝滑", "专业", "良心", "宝藏", "封神", "好活", "梦幻联动", "有内味", "对味", "洗脑",
    "魔性", "顶", "太绝", "绝美", "震撼", "神仙", "卷", "好评", "点赞", "催更", "三连",
    "太强", "牛批", "牛哇", "厉害", "牛蛙", "精彩", "完美", "满分", "五星", "安利", "种草",
    "秒懂", "易懂", "通俗", "清楚", "详细", "到位", "挺好", "有用",
    "不错", "太好", "太棒", "很棒", "真棒", "好听极了", "配乐绝", "bgm绝", "音效好", "选得好", "超清", "清晰"];

  const MEME = ["哈哈哈哈", "hhhh", "2333", "233", "awsl", "xswl", "草", "笑死", "乐死", "hhh"];
  const PRE_NEG = ["不", "没", "无", "别", "非"];
  const POST_NEG = ["变得", "变", "成", "不再", "全无", "也没", "都没", "化"];

  const SELF_ONLY = ["我咋", "我基础", "文科生", "脑子", "我是", "我有点", "我自己",
    "同听不懂", "听不懂加一", "完了听不懂"];

  function isSelfBlame(text) {
    if (SELF_ONLY.some((w) => text.includes(w))) return true;
    if (text.includes("老师") && text.includes("听不懂")) return false;
    if (text.includes("听不懂") || text.includes("看不懂") || text.includes("没听懂")) {
      return true;
    }
    return false;
  }

  function decodeXml(str) {
    return str
      .replace(/&amp;/g, "&")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, "0") + ":" + String(r).padStart(2, "0");
  }

  function polarity(text) {
    const low = text.toLowerCase();
    const negHits = NEG.filter((w) => low.includes(w.toLowerCase()));
    const posHits = POS.filter((w) => low.includes(w.toLowerCase()));
    if (!negHits.length && !posHits.length) return null;

    let hasNeg = negHits.length > 0;
    let hasPos = posHits.length > 0;

    if (hasNeg && !hasPos) {
      for (const w of negHits) {
        const idx = low.indexOf(w.toLowerCase());
        const pre = low.slice(Math.max(0, idx - 2), idx);
        const post = low.slice(idx + w.length, idx + w.length + 2);
        if (PRE_NEG.some((p) => pre.endsWith(p)) && !POST_NEG.some((p) => post.startsWith(p))) {
          hasNeg = false;
          hasPos = true;
          break;
        }
      }
    }

    if (hasNeg && hasPos) {
      if (MEME.some((m) => low.includes(m))) return null;
      return negHits.length > posHits.length ? "neg" : (posHits.length > negHits.length ? "pos" : null);
    }
    if (hasNeg) return "neg";
    if (hasPos) return "pos";
    return null;
  }

  function classifyText(text) {
    const t = (text || "").trim();
    if (!t) return [];
    const pol = polarity(t);
    if (!pol) return [];
    if (pol === "neg" && isSelfBlame(t)) return [];
    const low = t.toLowerCase();
    const hits = [];
    for (const d of DIMS) {
      if (ASPECT_KW[d].some((kw) => low.includes(kw.toLowerCase()))) {
        hits.push([d, pol]);
      }
    }
    return hits;
  }

  function scoreDim(pos, neg, sat = 12) {
    const v = pos + neg;
    if (v === 0) return null;
    const raw = (pos - neg) / v;
    const conf = Math.min(1, v / sat);
    return Math.round(Math.max(2, Math.min(98, 50 + 45 * raw * conf)) * 10) / 10;
  }

  function wilsonCI(pos, neg, z = 1.96) {
    const n = pos + neg;
    if (!n) return null;
    const p = pos / n;
    const d = 1 + (z * z) / n;
    const c = (p + (z * z) / (2 * n)) / d;
    const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
    return [Math.max(0, c - h), Math.min(1, c + h)];
  }

  function parseDanmakuXml(xmlText) {
    const dms = [];
    if (!xmlText) return dms;
    const re = /<d p="([^"]+)"[^>]*>([^<]+)<\/d>/g;
    let m;
    while ((m = re.exec(xmlText)) !== null) {
      const sec = parseFloat((m[1] || "0").split(",")[0]) || 0;
      const text = decodeXml((m[2] || "").trim());
      if (text) dms.push({ sec, text });
    }
    return dms;
  }

  function analyze(viewData, xmlText, replies = []) {
    const dms = parseDanmakuXml(xmlText);
    const firstPage = (viewData.pages || [])[0] || {};
    const dur = Math.max(1, Number(firstPage.duration || viewData.duration || 1));

    const posC = {};
    const negC = {};
    const quotes = {};
    for (const d of DIMS) {
      posC[d] = 0;
      negC[d] = 0;
      quotes[d] = { neg: [], pos: [] };
    }
    const allNegTimes = [];

    for (const dm of dms) {
      const hits = classifyText(dm.text);
      if (!hits.length) continue;
      if (hits.some(([, pol]) => pol === "neg")) {
        allNegTimes.push(dm.sec);
      }
      for (const [d, pol] of hits) {
        if (pol === "neg") {
          negC[d] += 1;
          if (quotes[d].neg.length < 3) {
            quotes[d].neg.push({ t: fmtTime(dm.sec), sec: dm.sec, text: dm.text, prob: 1.0 });
          }
        } else {
          posC[d] += 1;
          if (quotes[d].pos.length < 3) {
            quotes[d].pos.push({ t: fmtTime(dm.sec), sec: dm.sec, text: dm.text, prob: 1.0 });
          }
        }
      }
    }

    const scores = {};
    for (const d of DIMS) {
      const pos = posC[d];
      const neg = negC[d];
      const vol = pos + neg;
      scores[d] = {
        score: scoreDim(pos, neg),
        pos,
        neg,
        volume: vol,
        gated: d === "节奏" || vol < GATE_MIN
      };
    }

    const nWin = Math.max(1, Math.ceil(dur / 300));
    const winCounts = new Array(nWin).fill(0);
    for (const sec of allNegTimes) {
      const wi = Math.min(nWin - 1, Math.max(0, Math.floor(sec / 300)));
      winCounts[wi] += 1;
    }

    // Comments (hot like >= 100 or fallback all returned)
    const hot = replies.filter((r) => Number(r.like || 0) >= 100);
    const chosen = hot.length ? hot : replies;
    const cmItems = [];
    let cmNeg = 0;
    let cmPos = 0;
    let cmHit = 0;
    let maxLike = 0;
    for (const r of chosen) {
      const like = Number(r.like || 0);
      if (like > maxLike) maxLike = like;
      const hits = classifyText(r.text);
      const dims = Array.from(new Set(hits.map(([d]) => d)));
      const pol = hits.some(([, p]) => p === "neg") ? "neg" : (hits.some(([, p]) => p === "pos") ? "pos" : "neu");
      if (dims.length) cmHit += 1;
      if (pol === "neg") cmNeg += 1;
      else if (pol === "pos") cmPos += 1;
      cmItems.push({ text: r.text, like, dims, pol });
    }
    cmItems.sort((a, b) => b.like - a.like);

    const stat = viewData.stat || {};
    return {
      bvid: viewData.bvid,
      title: (viewData.title || "").replace(/<[^>]+>/g, ""),
      owner: (viewData.owner && viewData.owner.name) || "",
      views: Number(stat.view || 0),
      danmaku_total: Number(stat.danmaku || 0),
      reply_total: Number(stat.reply || 0),
      n_danmaku: dms.length,
      duration_sec: dur,
      pages_analyzed: 1,
      n_complaint: allNegTimes.length,
      n_negative: allNegTimes.length,
      complaint_rate: Math.round((allNegTimes.length / Math.max(1, dms.length)) * 10000) / 10000,
      scores,
      quotes,
      heatmap: { window_min: 5, counts: winCounts },
      comments: cmItems.slice(0, 60),
      comment_stats: {
        n: chosen.length,
        neg: cmNeg,
        pos: cmPos,
        hit: cmHit,
        max_like: maxLike,
        neg_rate: chosen.length ? Math.round((cmNeg / chosen.length) * 10000) / 10000 : 0,
        pos_rate: chosen.length ? Math.round((cmPos / chosen.length) * 10000) / 10000 : 0
      },
      model_backend: "browser-lexicon"
    };
  }

  function classifyForScan(text) {
    const t = (text || "").trim();
    if (!t) return "neu";
    if (isSelfBlame(t)) return "self";
    const pol = polarity(t);
    if (pol === "pos") return "pos";
    if (pol === "neg") return "neg";
    return "neu";
  }

  function truncateSnippet(text, maxLen = 15) {
    const s = (text || "").replace(/\s+/g, " ").trim();
    if (s.length <= maxLen) return s;
    return s.slice(0, maxLen) + "…";
  }

  function pickScanSamples(xmlText, limit = 12) {
    const dms = parseDanmakuXml(xmlText);
    const seen = new Set();
    const buckets = { pos: [], neg: [], self: [], neu: [] };
    const caps = { pos: 4, neg: 4, self: 4, neu: 6 };

    for (const dm of dms) {
      const raw = (dm.text || "").trim();
      if (raw.length < 2) continue;
      const snip = truncateSnippet(raw, 15);
      if (seen.has(snip)) continue;
      const kind = classifyForScan(raw);
      if (buckets[kind].length >= caps[kind]) continue;
      seen.add(snip);
      buckets[kind].push({ text: snip, kind });
      if (
        buckets.pos.length >= caps.pos &&
        buckets.neg.length >= caps.neg &&
        buckets.self.length >= caps.self &&
        buckets.neu.length >= caps.neu
      ) {
        break;
      }
    }

    const out = [];
    const order = ["pos", "self", "neg", "neu"];
    let idx = 0;
    while (out.length < limit && idx < 6) {
      let added = false;
      for (const k of order) {
        if (buckets[k][idx] && out.length < limit) {
          out.push(buckets[k][idx]);
          added = true;
        }
      }
      if (!added) break;
      idx += 1;
    }
    return out;
  }

  return {
    DIMS,
    GATE_MIN,
    classifyText,
    classifyForScan,
    pickScanSamples,
    scoreDim,
    wilsonCI,
    parseDanmakuXml,
    analyze
  };
});
