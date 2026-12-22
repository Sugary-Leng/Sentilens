# -*- coding: utf-8 -*-
"""视频质量五维雷达 —— 基于时间戳弹幕的方面级质量画像。

管线: BV号 → 元数据+弹幕(匿名XML) → 弹幕/评论逐条分类(方面×极性) → 五维得分 + 时间热力图
五维: 内容 / 讲解 / 画面 / 音频 / 节奏(剪辑已下线: 观众几乎不评价制作工艺)

打分模型 v1:
  每条弹幕 → 命中的方面(multi-label) × 极性(正/负/弃权)
  维度得分 = 50 + 45 * (pos-neg)/(pos+neg) * conf,  conf = min(1, v/4)
  v=0 → None(雷达上不画)
弃权规则(实测教训):
  - 玩梗/玩笑弹幕: 有强正面词同时有负面词 → 弃权("这个广告牛逼")
  - 否定式夸奖: 前置 不/没/无/别、后接 变得/不再/成 ("不难看","无聊变有趣")
  - 纯玩梗词(哈哈哈哈/2333)无其他信号 → 中性弃权
"""
import json
import math
import os
import re
import time
import urllib.request
import zlib
from collections import Counter
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "data" / "bilibili"
CACHE = OUT / "quality_cache"
CACHE.mkdir(parents=True, exist_ok=True)
# 缓存版本号: 换模型/换口径时改这里, progress_pipeline 也读它, 避免两处写死不一致
# v8: 切换 bert-aspect-5dim-v3(旧缓存不混用)
CACHE_VER = "v8"
_MEM_CACHE = {}
_V3_CKPT = OUT.parent.parent / "models" / "bert-aspect-5dim-v3" / "pytorch_model.bin"


def _sessdata():
    """SESSDATA 只放本地私有文件或环境变量, 不进代码库。

    有登录态 → 评论区可翻页(每页20条); 无 → 只回 top-3 热评。
    """
    v = os.environ.get("BILI_SESSDATA", "").strip()
    if v:
        return v
    f = OUT / ".cookie.txt"
    return f.read_text(encoding="utf-8").strip() if f.exists() else ""


def _headers():
    """动态读取 SESSDATA, 更新 .cookie.txt 后无需重启服务即可生效。"""
    sd = _sessdata()
    return {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36",
        "Referer": "https://www.bilibili.com/",
        "Cookie": ("SESSDATA=" + sd + "; buvid3=9AB10B5-4E3C-2F1A-9D2B-7C6E5A4B3C2D") if sd else "buvid3=infoc",
    }


UA = _headers()

DIMS = ["内容", "讲解", "画面", "音频", "节奏"]

ASPECT_KW = {
    "内容": ["剧情", "编剧", "剧本", "故事", "结局", "反转", "逻辑", "人设", "洗白",
             "烂尾", "主角", "女主", "男主", "反派", "套路", "原著", "设定", "cp", "BE",
             "干货", "知识点", "信息量", "内容", "硬核", "考据", "细节", "知识点"],
    "讲解": ["口误", "念稿", "口才", "普通话", "发音", "吐字", "口齿", "油腻", "做作",
             "文案", "配音", "解说", "语速", "尬", "尴尬", "主持", "口播",
             "听懂", "看懂", "跟不上", "讲解", "讲得", "深入浅出",
             "听不懂", "没听懂", "没懂", "看不懂", "没看懂", "不懂", "没明白", "听明白"],
    "画面": ["画质", "运镜", "镜头", "特效", "调色", "滤镜", "画面", "像素", "清晰度",
             "分辨率", "构图", "取景", "打光", "服化", "卡顿", "糊", "马赛克",
             "高清", "4k", "1080", "屏摄", "竖屏", "横屏", "亮度", "曝光"],
    "音频": ["bgm", "配乐", "音效", "音质", "音量", "口音", "耳机", "音乐", "唱功",
             "歌喉", "伴奏", "人声", "调音", "声线", "混音",
             "收音", "杂音", "电流声", "爆音", "破音", "回音", "底噪", "麦克", "听不见"],
    "节奏": ["节奏", "注水", "拖沓", "水时长", "快进", "倍速", "进度", "铺垫", "节奏感", "信息密度",
             "太慢", "好慢", "磨叽", "墨迹", "拖更"],
}

# 分区 → 大类 + 该区「该看哪些维度」+ 解读提示。分区决定维度语义(如影视区骂的剧情是作品的)
ZONE_GROUPS = [
    ("知识", ["知识", "科技", "教育", "校园", "科普", "职场", "技能", "学习", "历史",
              "财经", "软件", "数码", "设计", "社科", "科学", "人文", "电脑", "装机", "摄影"]),
    ("影视", ["影视", "电影", "剧集", "纪录片", "小剧场", "短片"]),
    ("娱乐", ["娱乐", "综艺", "明星", "搞笑", "粉丝"]),
    ("动画", ["动画", "鬼畜", "动漫", "番剧", "手书", "mmd", "mad", "amv", "特摄", "手办", "模玩"]),
    ("音乐", ["音乐", "演奏", "翻唱", "vocaloid", "唱见", "mv"]),
    ("游戏", ["游戏", "电竞", "手游", "单机", "桌游", "棋牌"]),
    ("生活", ["生活", "美食", "三农", "出行", "汽车", "家居", "健身", "vlog", "旅行",
              "日常", "动物", "汪星人", "喵星人", "运动", "手工", "绘画", "时尚", "美妆", "穿搭"]),
]
ZONE_FOCUS = {
    "知识": (["讲解", "内容", "节奏"], "知识区: 观众主要评判讲得清不清楚、内容有没有货, 画面/音频少有人提"),
    "影视": (["内容", "讲解", "节奏"], "影视区: 「内容」多指所评作品本身(剧情/人设), 不等于 UP 的选题水平"),
    "娱乐": (["内容", "讲解"], "娱乐区: 弹幕以玩梗为主, 有效评价稀疏, 分数参考价值有限"),
    "音乐": (["音频", "画面", "节奏"], "音乐区: 「音频」是核心(音质/唱功/混音), 内容维基本不适用"),
    "游戏": (["画面", "内容", "节奏"], "游戏区: 观众对画面(掉帧/糊)和节奏(拖更/水时长)敏感"),
    "动画": (["内容", "画面"], "动画区: 「内容」指向剧情与作画, 与 UP 的解说水平需分开看"),
    "生活": (["节奏", "画面", "内容"], "生活区: 观众多评价节奏与画面观感, 很少有系统性批评"),
    "其他": (DIMS, "未识别分区: 五个维度等权展示, 解读时注意区分「评价作品」与「评价 UP 制作」"),
}


_TID_MAP = None


def tid_map():
    """tid → 分区名 对照表(由 build_tid_map.py 从各分区排行榜反查生成)。"""
    global _TID_MAP
    if _TID_MAP is None:
        f = OUT / "tid_zone.json"
        _TID_MAP = json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}
    return _TID_MAP


def zone_name(tname="", tid=None):
    """view 接口的 tname 常年为空 → 退回 tid 查表。"""
    name = (tname or "").strip()
    if name:
        return name
    return tid_map().get(str(tid), "") if tid else ""


def classify_zone(tname="", tid=None):
    """分区判定: 原始分区名 → 大类 + 该区重点关注维度 + 解读提示。"""
    name = zone_name(tname, tid) or "未知"
    t = name.lower()
    for g, kws in ZONE_GROUPS:
        if any(k in t for k in kws):
            focus, note = ZONE_FOCUS[g]
            return {"name": name, "group": g, "focus": focus, "note": note}
    focus, note = ZONE_FOCUS["其他"]
    return {"name": name, "group": "其他", "focus": focus, "note": note}


def heat_of(views, danmaku_total=0, reply_total=0):
    """播放量定热度: 对数归一到 0-100, 并给档位。热度只描述「有多少人看」, 不进质量分。"""
    tiers = [(1_000_000, "爆款", "#dc2626"), (100_000, "热门", "#d97706"),
             (10_000, "中腰", "#0284c7"), (0, "长尾", "#6b7280")]
    v = max(0, int(views or 0))
    score = 0.0 if v <= 0 else round(min(100.0, 100 * math.log10(v) / 7), 1)  # 千万播放=100
    label, color = next((l, c) for th, l, c in tiers if v >= th)
    return {"views": v, "score": score, "tier": label, "color": color,
            "danmaku_total": int(danmaku_total or 0), "reply_total": int(reply_total or 0)}

NEG = ["难看", "难听", "无聊", "没意思", "太烂", "真烂", "烂尾", "烂片", "尬住", "看不下去",
       "弃了", "弃剧", "劝退", "注水", "水时长", "拖沓", "太拖", "标题党", "恰饭", "广告",
       "软广", "失望", "变味", "下头", "败好感", "恶心", "反感", "没内味", "夹带私货",
       "人设崩", "剧情崩", "翻车", "闪瞎", "刺眼", "画质差", "听不清", "音量小", "太小声",
       "太吵", "吵死", "讲错", "说错", "口误", "语速太快", "讲太快", "念经", "催眠",
       "照本宣科", "念课文", "赶进度", "跳步", "含糊", "听不懂", "没听懂", "看不懂", "跟不上"]
POS = ["好看", "好听", "牛逼", "nb", "NB", "666", "神作", "绝了", "绝绝子", "爱了", "上头",
       "太美", "好美", "喜欢", "名场面", "泪目", "泪崩", "哭死", "治愈", "舒服", "享受",
       "丝滑", "专业", "良心", "宝藏", "封神", "好活", "梦幻联动", "有内味", "对味", "洗脑",
       "魔性", "顶", "太绝", "绝美", "震撼", "神仙", "卷", "好评", "点赞", "催更", "三连",
       "太强", "牛批", "牛哇", "厉害", "牛蛙", "精彩", "完美", "满分", "五星", "安利", "种草",
       "秒懂", "易懂", "通俗", "清楚", "详细", "到位", "挺好", "有用",
       "不错", "太好", "太棒", "很棒", "好听极了", "配乐绝", "bgm绝", "音效好", "选得好"]
# 纯玩梗(无方面×极性信号时弃权; 有负面词仍算负面)
MEME = ["哈哈哈哈", "hhhh", "2333", "233", "awsl", "xswl", "草", "笑死", "乐死", "hhh"]
PRE_NEG = ["不", "没", "无", "别", "非"]
POST_NEG = ["变得", "变", "成", "不再", "全无", "也没", "都没", "化"]
# 影视/娱乐类分区 → 剧情维度的抱怨指向被评作品而非UP主
REVIEW_ZONES = ["影视", "娱乐", "动漫", "综艺", "电影", "剧集"]


def engagement_profile(stat, zone_group=""):
    """互动画像: 先按播放量定基调档位, 再在同档位内比较赞/币/藏/转四率。

    播放量越大互动率天然越低——直接看绝对比率会误导(90万播放收藏率0.52%其实正常,
    不能叫"高收藏")。所以 ratio = 实际率 / 同档位典型率, 取相对最突出的一维作画像。
    四率测的心理不同: 赞=泛认可, 币=对UP主限量认可, 转=社交分享价值;
    收藏分两种动机: 知识/技能区=复用价值; 其余分区=好看/好听想再看。
    只输出「类型画像」, 不做跨类型比较、不打分。
    """
    v = max(1, int(stat.get("view") or 0))
    like = int(stat.get("like") or 0)
    coin = int(stat.get("coin") or 0)
    fav = int(stat.get("favorite") or 0)
    share = int(stat.get("share") or 0)
    rates = {
        "like": round(like / v, 4),
        "coin": round(coin / v, 4),
        "favorite": round(fav / v, 4),
        "share": round(share / v, 4),
    }
    # 播放量基调(档位与 heat_of 一致): 档位越高, 典型互动率越低
    if v >= 1_000_000:
        base = {"like": 0.045, "coin": 0.005, "favorite": 0.014, "share": 0.0030}
    elif v >= 100_000:
        base = {"like": 0.040, "coin": 0.005, "favorite": 0.012, "share": 0.0025}
    elif v >= 10_000:
        base = {"like": 0.050, "coin": 0.008, "favorite": 0.015, "share": 0.0030}
    else:
        base = {"like": 0.060, "coin": 0.010, "favorite": 0.020, "share": 0.0040}
    ratios = {k: round(rates[k] / base[k], 2) if base[k] else 0.0 for k in rates}
    mx_key = max(ratios, key=lambda k: ratios[k])
    mx = ratios[mx_key]
    STUDY_ZONES = {"知识", "科技", "教育", "校园"}
    if mx >= 1.5:
        if mx_key == "like":
            label = "高赞型（点赞明显高于同热度档：泛认可度高）"
        elif mx_key == "coin":
            label = "高投币型（投币明显高于同热度档：观众对 UP 主认可度高）"
        elif mx_key == "favorite":
            if zone_group in STUDY_ZONES:
                label = "实用收藏型（收藏明显高于同热度档：观众为复用/学习而来）"
            else:
                label = "回味收藏型（收藏明显高于同热度档：好看/好听，想再看）"
        else:
            label = "传播型（转发明显高于同热度档：社交分享价值高）"
    elif mx >= 0.8:
        label = "均衡型（四率与同热度档常见水平相当）"
    else:
        label = "互动偏淡（四率均低于同热度档常见水平：看完即走）"
    return {
        "like": like, "coin": coin, "favorite": fav, "share": share,
        "rates": rates, "ratios": ratios, "label": label,
    }


def _get(url):
    req = urllib.request.Request(url, headers=_headers())
    r = urllib.request.urlopen(req, timeout=20)
    raw = r.read()
    if raw[:2] == b"\x1f\x8b":
        import gzip
        raw = gzip.decompress(raw)
    else:
        for args in [(-zlib.MAX_WBITS,), ()]:
            try:
                raw = zlib.decompress(raw, *args)
                break
            except Exception:
                pass
    return raw


def negated_praise(t, w, i):
    """「不难看」「无聊变得有趣」这类否定式夸奖 → 该负面词不算数。"""
    if w in ("听不懂", "没听懂", "看不懂", "跟不上", "没内味", "无语"):
        return False
    if any(p in t[max(0, i - 6):i] for p in PRE_NEG):
        return True
    if any(p in t[i + len(w):i + len(w) + 10] for p in POST_NEG):
        return True
    if t[i + len(w):i + len(w) + 2].startswith("得"):
        return True  # 太难得了 / 难得
    return False


def hit_aspects(t):
    low = t.lower()
    out = []
    for d, ws in ASPECT_KW.items():
        if any(w.lower() in low for w in ws):
            out.append(d)
    return out


def pos_negated(t, w, i):
    """「不好看」「没干货」这类被否定的正面词不算数。"""
    return any(p in t[max(0, i - 6):i] for p in PRE_NEG + ["缺", "少"])


# 玩梗/建议句式豁免(实测误命中): 对别人说的话不是抱怨
EXEMPT = ["听不懂的", "看不懂的", "管你", "听没听懂", "不困了", "走错场", "弹幕保命"]


def polarity(t):
    """返回 'neg' / 'pos' / None(弃权)。"""
    if any(m in t for m in EXEMPT):
        return None
    neg_hit = False
    for w in NEG:
        i = t.find(w)
        if i >= 0 and not negated_praise(t, w, i):
            neg_hit = True
            break
    pos_hit = False
    for w in POS:
        i = t.find(w)
        if i >= 0 and not pos_negated(t, w, i):
            pos_hit = True
            break
    if neg_hit and pos_hit:
        return None  # 玩笑/复杂 → 弃权
    if neg_hit:
        return "neg"
    if pos_hit:
        return "pos"
    return None


def classify(t):
    """单条弹幕 → [(aspect, polarity)] 列表(可多方面)。"""
    dims = hit_aspects(t)
    if not dims:
        return []
    pol = polarity(t)
    if pol is None:
        # 纯玩梗但带方面词(如「口音哈哈哈」) → 弃权
        if any(m in t.lower() for m in MEME):
            return []
        return []
    return [(d, pol) for d in dims]


# ---- 蒸馏模型混合分类(模型优先, 词表回退) ----
# 模型强的三维: 内容/讲解/音频(试训 macroF1 0.51/0.62/0.83)
# 模型弱的两维: 画面/节奏(neg_rec=0) 继续用词表
_MODEL_DIMS = ["内容", "讲解", "音频"]
_MODEL_READY = None  # None=未检测, True/False=模型可用/不可用


def _model_available():
    """懒检测模型是否可加载(只测一次, 进程级缓存)。"""
    global _MODEL_READY
    if _MODEL_READY is None:
        try:
            from model_classify import classify_batch
            r = classify_batch(["测试"])
            _MODEL_READY = r is not None
        except Exception:
            _MODEL_READY = False
    return _MODEL_READY


def classify_lexicon_only(texts):
    """纯词表极速分类: 供无缓存分析时的秒出预览雷达使用。"""
    return [(t, [(d, pol, 1.0) for d, pol in classify(t)]) for t in texts]


def classify_hybrid(texts):
    """批量混合分类: 模型判内容/讲解/音频三维 + 词表判画面/节奏二维。

    返回 [(text, [(dim, pol, prob), ...])], prob 为判负置信度(0-1):
      - 模型三维: 真实 softmax 置信度, 供例句过滤(低置信度多为疑问/玩梗误判);
      - 词表二维: 命中即 1.0(词表是确定性的)。
    模型不可用时全走词表(等价旧 classify)。
    """
    out = []
    if _model_available():
        from model_classify import classify_batch_prob
        model_results = classify_batch_prob(texts)
        for t, mr in zip(texts, model_results or []):
            hits = []
            # 词表极性纠偏: 模型在"音频"维系统性误判("bgm不错/音效太好"等正面被当负面),
            # 若词表明确判 pos(含正面词且无负面词), 则推翻模型的"负面"判断。
            lex_pol = polarity(t)
            # 模型三维: mr[d] = (label, prob)
            for d in _MODEL_DIMS:
                lab, prob = mr.get(d, ("未提及", 0.0))
                if lab == "负面" and lex_pol == "pos":
                    lab, prob = "正面", prob  # 词表正面兜底: 模型负面被词表纠正
                if lab == "负面":
                    hits.append((d, "neg", prob))
                elif lab == "正面":
                    hits.append((d, "pos", prob))
            # 词表二维(画面/节奏) + 兜底(模型未提及但词表命中)
            for d, pol in classify(t):
                if d not in _MODEL_DIMS:  # 画面/节奏走词表
                    hits.append((d, pol, 1.0))
            out.append((t, hits))
        return out
    # 回退: 全走词表
    for t in texts:
        out.append((t, [(d, pol, 1.0) for d, pol in classify(t)]))
    return out


def score_dim(pos, neg, sat=12):
    """置信度饱和门槛 sat: v>=sat 才算"够多人说", 否则按比例缩向 50 分。

    弹幕单维命中通常 20-150 票, 评论(含点赞加权)约 10-100 票, sat=12
    让"只有三五条弹幕"的维度不会被拉到 2 或 98 的极端。
    """
    v = pos + neg
    if v == 0:
        return None
    raw = (pos - neg) / v
    conf = min(1.0, v / sat)
    return round(max(2, min(98, 50 + 45 * raw * conf)), 1)


def analyze_danmaku(dms, dur, tname="", cls_fn=None):
    """dms: [(second, text)] → 五维得分 + 热力图 + 例句 + 判负弹幕全量(v7)。

    quotes 结构(v7): 每维 {"neg": [...], "pos": [...]}, 正负例句各最多 3 条,
    都要求高置信度(prob>=0.7)。只列判负会误导用户以为负面是全部信号,
    正负对照才能看出模型在该维度到底判了什么。
    """
    pos_c, neg_c = Counter(), Counter()
    quotes = {d: {"neg": [], "pos": []} for d in DIMS + ["其他"]}
    all_neg_times = []  # 所有负面弹幕的时间(热力图口径, 每条只记一次)
    flagged = []        # 判负弹幕全量(v6: 供 LLM 复核, 数量仅百级)

    # 批量混合分类(模型优先): 一次性拿到所有文本的 [dim, pol] 命中
    texts = [t.strip() for _, t in dms if t.strip()]
    fn = cls_fn or classify_hybrid
    hybrid = fn(texts) if texts else []

    for (sec, t), (_, hits) in zip(dms, hybrid):
        if not t.strip():
            continue
        # 负面判断: 混合命中里有任一负面 → 判负(热力图/flagged)
        has_neg = any(pol == "neg" for _, pol, _ in hits)
        if has_neg:
            all_neg_times.append(sec)
            flagged.append({"t": _fmt(sec), "text": t})
            if len(quotes["其他"]["neg"]) < 5:
                quotes["其他"]["neg"].append({"t": _fmt(sec), "text": t[:60]})
        for d, pol, prob in hits:
            if pol == "neg":
                neg_c[d] += 1
                # 例句只收高置信度(prob>=0.7), 滤掉疑问句/玩梗/中性误判
                if prob >= 0.7 and len(quotes[d]["neg"]) < 3:
                    quotes[d]["neg"].append({"t": _fmt(sec), "text": t[:60]})
            else:
                pos_c[d] += 1
                if prob >= 0.7 and len(quotes[d]["pos"]) < 3:
                    quotes[d]["pos"].append({"t": _fmt(sec), "text": t[:60]})

    scores = {}
    for d in DIMS:
        v = pos_c[d] + neg_c[d]
        scores[d] = {
            "score": score_dim(pos_c[d], neg_c[d]),
            "pos": pos_c[d], "neg": neg_c[d], "volume": v,
        }

    # 5 分钟抱怨热力图(所有负面弹幕, 含无方面归属的)
    n_win = max(1, round(dur / 300))
    win = [0] * n_win
    for sec in all_neg_times:
        wi = min(int(sec // 300), n_win - 1)
        win[wi] += 1

    top = max(range(n_win), key=lambda i: win[i]) if n_win else 0
    note = classify_zone(tname)["note"] if tname else None

    return {
        "n_danmaku": len(dms),
        "duration_sec": dur,
        "scores": scores,
        "heatmap": {"window_min": 5, "counts": win},
        "top_window": f"{top * 5}-{(top + 1) * 5}min",
        "n_complaint": len(all_neg_times),
        "n_negative": len(all_neg_times),
        "complaint_rate": round(len(all_neg_times) / max(1, len(dms)), 4),
        "quotes": quotes,
        "flagged": flagged,
        "note": note,
    }


def _fmt(sec):
    return f"{int(sec // 60):02d}:{int(sec % 60):02d}"


def fetch_comments(aid, max_pages=15, min_like=100, delay=0.12):
    """抓视频评论区(按热度排序的根评论 + 一条热门楼中楼)。评论无时间轴, 不进热力图。

    x/v2/reply/main 实测:
      - 登录态(SESSDATA): 每页 20 条根评论, 使用 cursor.next 稳定翻页
      - 匿名或 cookie 失效: 只回 top-3 热评, is_end=True
    默认抓取点赞 >= min_like(100) 的热评(最多 max_pages 页防风控);
    若小视频首页没有任何点赞 >= min_like 的评论, 则回退保留首页评论。
    """
    out, seen, fallback_p0 = [], set(), []
    next_cursor = 0
    for page_idx in range(max_pages):
        try:
            if page_idx > 0 and delay > 0:
                time.sleep(delay)
            r = json.loads(_get(
                f"https://api.bilibili.com/x/v2/reply/main?type=1&oid={aid}&mode=3&next={next_cursor}"))
            if r.get("code") != 0:
                break
            data = r.get("data") or {}
            reps = data.get("replies") or []
            if not reps:
                break
            page_hot = 0
            for x in reps:
                rp = x.get("replies") or []
                like = int(x.get("like") or 0)
                msg = re.sub(r"\s+", " ", (x.get("content") or {}).get("message", "")).strip()
                if msg and msg not in seen:
                    seen.add(msg)
                    item = {"text": msg, "like": like}
                    if page_idx == 0:
                        fallback_p0.append(item)
                    if min_like <= 0 or like >= min_like:
                        out.append(item)
                        page_hot += 1
                # 楼中楼只取第一条(通常是楼主回复, 信息量高)
                for sr in rp[:1]:
                    slike = int(sr.get("like") or 0)
                    sm = re.sub(r"\s+", " ", (sr.get("content") or {}).get("message", "")).strip()
                    if sm and sm not in seen:
                        seen.add(sm)
                        sitem = {"text": sm, "like": slike}
                        if page_idx == 0:
                            fallback_p0.append(sitem)
                        if min_like <= 0 or slike >= min_like:
                            out.append(sitem)
            cur = data.get("cursor") or {}
            if cur.get("is_end"):
                break
            if page_idx > 0 and min_like > 0 and page_hot == 0:
                break
            nxt_val = cur.get("next")
            if nxt_val is None or nxt_val == next_cursor:
                break
            next_cursor = nxt_val
        except Exception:
            break
    if not out and fallback_p0:
        return fallback_p0
    return out


def analyze_comments(comments):
    """评论区 → 五维正/负计数 + 例句(正负各3条) + 高赞列表。高赞评论权重略高(社区共识), 封顶 3 票。"""
    pos_c, neg_c = Counter(), Counter()
    quotes = {d: {"neg": [], "pos": []} for d in DIMS}
    n_neg = 0
    n_pos = 0
    n_hit = 0
    items = []

    # 批量混合分类(模型优先)
    ctexts = [c["text"] for c in comments]
    hybrid = classify_hybrid(ctexts) if ctexts else []

    for c, (_, hits) in zip(comments, hybrid):
        t = c["text"]
        w = 1 + (1 if c["like"] >= 100 else 0) + (1 if c["like"] >= 1000 else 0)
        # 极性: 混合命中里任一负面 → neg; 有正面无负面 → pos
        has_neg = any(p == "neg" for _, p, _ in hits)
        has_pos = any(p == "pos" for _, p, _ in hits)
        pol = "neg" if has_neg else ("pos" if has_pos else None)
        if pol == "neg":
            n_neg += 1
        elif pol == "pos":
            n_pos += 1
        if hits:
            n_hit += 1
        dims = sorted({d for d, _, _ in hits}, key=DIMS.index)
        items.append({"text": t[:140], "like": c["like"], "dims": dims,
                      "pol": pol or "", "weight": w})
        for d, p, prob in hits:
            if p == "neg":
                neg_c[d] += w
                if prob >= 0.7 and len(quotes[d]["neg"]) < 3:
                    quotes[d]["neg"].append({"t": f"👍{c['like']}", "text": t[:60]})
            else:
                pos_c[d] += w
                if prob >= 0.7 and len(quotes[d]["pos"]) < 3:
                    quotes[d]["pos"].append({"t": f"👍{c['like']}", "text": t[:60]})
    return {
        "n_comments": len(comments),
        "n_neg_comments": n_neg,
        "n_pos_comments": n_pos,
        "n_hit_comments": n_hit,
        "max_like": max((c["like"] for c in comments), default=0),
        "pos": pos_c, "neg": neg_c, "quotes": quotes,
        # 按赞排序取前 100 条给前端展示(评论文本长, 截 140 字)
        "items": sorted(items, key=lambda x: -x["like"])[:100],
    }


def load_cached(bvid, pages=1):
    """缓存快路径: 零外网、零 torch、进程内存缓存(按文件 mtime 失效)。"""
    bvid = (bvid or "").strip()
    if not re.match(r"^BV\w{10}$", bvid):
        return None
    pages = max(1, min(10, int(pages or 1)))
    cache_f = CACHE / f"{bvid}_p{pages}_{CACHE_VER}.json"
    if not cache_f.exists():
        return None
    key = str(cache_f)
    mtime = cache_f.stat().st_mtime_ns
    hit = _MEM_CACHE.get(key)
    if hit and hit[0] == mtime:
        return hit[1]
    cached = json.loads(cache_f.read_text(encoding="utf-8"))
    cached.setdefault("engagement", None)
    if not cached.get("model_backend"):
        cached["model_backend"] = "bert-v3" if _V3_CKPT.exists() else "lexicon"
    _MEM_CACHE[key] = (mtime, cached)
    return cached


def analyze_bv(bvid, pages=1):
    """完整入口: BV号 (+前 N 个分P聚合) → 结果(带磁盘缓存)。

    多分P聚合能显著提升维度覆盖: 单P弹幕约 3000-8000 条且多集中在少数维度,
    聚合 3-5 个 P 后各方面样本量翻数倍, 雷达才立得住。
    """
    bvid = bvid.strip()
    if not re.match(r"^BV\w{10}$", bvid):
        return {"error": "BV号格式不对, 例如 BV1GJ411x7h7"}
    pages = max(1, min(10, int(pages or 1)))
    cached = load_cached(bvid, pages)
    if cached is not None:
        return cached
    cache_f = CACHE / f"{bvid}_p{pages}_{CACHE_VER}.json"

    v = json.loads(_get(f"https://api.bilibili.com/x/web-interface/view?bvid={bvid}"))
    if v.get("code") != 0:
        return {"error": f"B站接口返回: {v.get('message', v.get('code'))}"}
    data = v["data"]
    plist = data["pages"][:pages]

    dms, offset, used = [], 0.0, []
    for pg in plist:
        try:
            time.sleep(0.5)
            raw = _get(f"https://comment.bilibili.com/{pg['cid']}.xml")
            cnt = 0
            for pd, txt in re.findall(r'<d p="([^"]+)"[^>]*>([^<]+)</d>', raw.decode("utf-8", "ignore")):
                dms.append((offset + float(pd.split(",")[0]), txt.strip()))
                cnt += 1
            used.append({"page": pg["page"], "part": pg["part"], "danmaku": cnt})
            offset += pg["duration"]
        except Exception:
            break

    # 第一步定分区: view 接口的 tname 已常年为空, 退到 tid 查表
    tname = zone_name(data.get("tname"), data.get("tid"))
    zone = classify_zone(data.get("tname"), data.get("tid"))

    res = {
        "bvid": bvid,
        "title": re.sub(r"<[^>]+>", "", data["title"]),
        "tname": tname,
        "owner": data["owner"]["name"],
        "page": plist[0]["part"],
        "pages_analyzed": len(used),
        "pages_detail": used,
        "views": data["stat"]["view"],
        "danmaku_total": data["stat"]["danmaku"],
        "reply_total": data["stat"]["reply"],
        # 分区决定维度语义与关注点; 热度按播放量分档, 只描述规模, 不进质量分
        "zone": zone,
        "heat": heat_of(data["stat"]["view"], data["stat"]["danmaku"], data["stat"]["reply"]),
        # 如实暴露分类后端: bert-v3=模型推理 / lexicon=模型不可用时的词表降级(能力大幅下降)
        "model_backend": "bert-v3" if _model_available() else "lexicon",
        "engagement": engagement_profile(data["stat"], zone["group"]),
        **analyze_danmaku(dms, offset, tname),
    }

    # 评论区融合: 与弹幕同一套方面×极性规则, 结果按维度合并(高赞评论 2-3 票)
    comments = fetch_comments(data["aid"], max_pages=15, min_like=100)
    if comments:
        ca = analyze_comments(comments)
        for d in DIMS:
            s = res["scores"][d]
            pos = s["pos"] + ca["pos"][d]
            neg = s["neg"] + ca["neg"][d]
            s.update({
                "score": score_dim(pos, neg),
                "pos": pos, "neg": neg, "volume": pos + neg,
                "dm_pos": s["pos"], "dm_neg": s["neg"],
                "cm_pos": ca["pos"][d], "cm_neg": ca["neg"][d],
            })
            res["quotes"][d]["neg"].extend(ca["quotes"][d]["neg"])
            res["quotes"][d]["pos"].extend(ca["quotes"][d]["pos"])
            res["quotes"][d]["neg"] = res["quotes"][d]["neg"][:3]
            res["quotes"][d]["pos"] = res["quotes"][d]["pos"][:3]
        res["n_comments"] = ca["n_comments"]
        res["n_neg_comments"] = ca["n_neg_comments"]
        res["comment_stats"] = {
            "n": ca["n_comments"], "neg": ca["n_neg_comments"],
            "pos": ca["n_pos_comments"],
            "hit": ca["n_hit_comments"], "max_like": ca["max_like"],
            "neg_rate": round(ca["n_neg_comments"] / max(1, ca["n_comments"]), 4),
            "pos_rate": round(ca["n_pos_comments"] / max(1, ca["n_comments"]), 4),
        }
        res["comments"] = ca["items"]
    else:
        res["n_comments"] = 0
        res["n_neg_comments"] = 0
        res["comment_stats"] = {"n": 0, "neg": 0, "pos": 0, "hit": 0, "max_like": 0, "neg_rate": 0, "pos_rate": 0}
        res["comments"] = []

    cache_f.write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8")
    return res


if __name__ == "__main__":
    import sys
    for bv in sys.argv[1:]:
        r = analyze_bv(bv)
        print(json.dumps(r, ensure_ascii=False, indent=2)[:1500])
