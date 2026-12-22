"""Sentilens 分析进度管线 —— 供 app_lite.py(正式) 与 app_v2.py(演示) 共用。

把 video_quality.analyze_bv 的同步管线拆成 5 个阶段上报真实进度:
    解析视频信息(0-8) → 弹幕分页(8-22) → 评论分页(22-30)
    → 模型批量分类(30-92, classify_hybrid 运行时包装为 256条/块)
    → 五维聚合+写缓存(92-100)
动效数据全部真实: 前端每 400ms 轮询 get_progress()。
"""
import concurrent.futures
import json
import re
import threading
import time

import video_quality as vq

BV_RE = re.compile(r"^BV\w{10}$")

JOBS = {}                      # key: f"{bv}_p{pages}" -> 任务状态 dict
LOCK = threading.Lock()
PIPE_LOCK = threading.Lock()   # 同一时刻只跑一条管线(分类器进度包装不可重入)

STAGE_IDX = {"解析视频信息": 0, "拉取弹幕": 1, "拉取评论区": 2,
             "模型分类 · 弹幕": 3, "模型分类 · 评论": 3,
             "聚合五维得分": 4, "分析完成": 5, "缓存命中": 5}


def _set(job, pct=None, stage=None, detail=None):
    with LOCK:
        if pct is not None:
            job["pct"] = round(float(pct), 1)
        if stage:
            job["stage"] = stage
            job["sidx"] = STAGE_IDX.get(stage, job.get("sidx", 0))
        if detail is not None:
            job["detail"] = str(detail)


def _log(job, msg):
    with LOCK:
        job.setdefault("logs", []).append(msg)
        job["logs"] = job["logs"][-8:]


def _cls_wrapper(job, base, span, label, orig):
    """把一次性 classify_hybrid 拆成 256 条/块, 真实上报分类进度。"""
    def wrapper(texts):
        if not texts:
            return []
        CH = 256
        out = []
        for i in range(0, len(texts), CH):
            out.extend(orig(texts[i:i + CH]))
            done = min(i + CH, len(texts))
            _set(job, base + span * done / len(texts), label,
                 f"已分类 {done}/{len(texts)} 条 · batch {CH}")
        return out
    return wrapper


def run_pipeline(job, bv, pages):
    orig_cls = vq.classify_hybrid
    if PIPE_LOCK.locked():
        _set(job, 0, "排队中", "上一个分析还没跑完，自动等待…")
    got = PIPE_LOCK.acquire(timeout=180)   # 最长排队 3 分钟
    if not got:
        job["error"] = "排队超时（180s），请稍后重试"
        job["done"] = True
        return
    try:
        cache_f = vq.CACHE / f"{bv}_p{pages}_{vq.CACHE_VER}.json"

        # ---------- 缓存命中: 秒出 ----------
        if cache_f.exists():
            _set(job, 100, "缓存命中", "该视频已有分析缓存，直接载入")
            _log(job, f"cache hit · {cache_f.name}")
            job["result"] = vq.load_cached(bv, pages)
            return

        # ---------- 1. 视频信息 ----------
        _set(job, 4, "解析视频信息", "GET api.bilibili.com/x/web-interface/view")
        v = json.loads(vq._get(f"https://api.bilibili.com/x/web-interface/view?bvid={bv}"))
        if v.get("code") != 0:
            job["error"] = f"B站接口返回: {v.get('message', v.get('code'))}"
            return
        data = v["data"]
        plist = data["pages"][:pages]
        _set(job, 8, "解析视频信息",
             f"《{data['title'][:26]}》 · {data['stat']['view']} 播放 · {len(plist)} 个P")
        _log(job, f"view 200 · UP主 {data['owner']['name']} · aid={data['aid']}")

        # ---------- 2. 弹幕与热评并发拉取 ----------
        dms, offset, used = [], 0.0, []
        with concurrent.futures.ThreadPoolExecutor(max_workers=1) as pool:
            comments_future = pool.submit(
                vq.fetch_comments, data["aid"], 15, 100, 0.12
            )
            for i, pg in enumerate(plist):
                _set(job, 8 + 14 * i / len(plist), "拉取弹幕",
                     f"第 {i + 1}/{len(plist)} P · {pg['part'][:20]}")
                try:
                    if i > 0:
                        time.sleep(0.1)
                    raw = vq._get(f"https://comment.bilibili.com/{pg['cid']}.xml")
                    cnt = 0
                    for pd, txt in re.findall(r'<d p="([^"]+)"[^>]*>([^<]+)</d>',
                                              raw.decode("utf-8", "ignore")):
                        dms.append((offset + float(pd.split(",")[0]), txt.strip()))
                        cnt += 1
                    used.append({"page": pg["page"], "part": pg["part"], "danmaku": cnt})
                    offset += pg["duration"]
                    _log(job, f"弹幕 P{pg['page']} +{cnt} 条 (累计 {len(dms)})")
                except Exception:
                    break
            _set(job, 22, "拉取弹幕", f"共 {len(dms)} 条弹幕入池（热评并发抓取中）")

            tname = vq.zone_name(data.get("tname"), data.get("tid"))
            zone = vq.classify_zone(data.get("tname"), data.get("tid"))
            res = {
                "bvid": bv,
                "title": re.sub(r"<[^>]+>", "", data["title"]),
                "tname": tname,
                "owner": data["owner"]["name"],
                "page": plist[0]["part"],
                "pages_analyzed": len(used),
                "pages_detail": used,
                "views": data["stat"]["view"],
                "danmaku_total": data["stat"]["danmaku"],
                "reply_total": data["stat"]["reply"],
                "zone": zone,
                "heat": vq.heat_of(data["stat"]["view"], data["stat"]["danmaku"], data["stat"]["reply"]),
                "engagement": vq.engagement_profile(data["stat"], zone["group"]),
            }

            # ---------- 3. 秒出词表预览 (先画雷达, 后台继续跑 BERT v3 + 等热评) ----------
            try:
                prev_dm = vq.analyze_danmaku(dms, offset, tname, cls_fn=vq.classify_lexicon_only)
                preview = dict(res)
                preview.update(prev_dm)
                preview["model_backend"] = "preview"
                preview["n_comments"] = 0
                preview["n_neg_comments"] = 0
                preview["comment_stats"] = {
                    "n": 0, "neg": 0, "pos": 0, "hit": 0, "max_like": 0,
                    "neg_rate": 0, "pos_rate": 0,
                }
                preview["comments"] = []
                with LOCK:
                    job["preview"] = preview
                _log(job, "词表预览已秒出，BERT v3 正在精算…")
            except Exception:
                pass

            # ---------- 4. 模型分类: 弹幕 (真实分块进度 30→80) ----------
            cls_dm = _cls_wrapper(job, 30, 50, "模型分类 · 弹幕", orig_cls)
            res.update(vq.analyze_danmaku(dms, offset, tname, cls_fn=cls_dm))

            # ---------- 5. 等待并发热评结果 ----------
            try:
                comments = comments_future.result(timeout=20)
            except Exception:
                comments = []
        _set(job, 80, "拉取评论区", f"共 {len(comments)} 条热评")
        if comments:
            _log(job, f"热评并发抓取完成 · {len(comments)} 条")
        else:
            _log(job, "评论区为空或不可访问 (匿名态仅返回热评)")

        # ---------- 6. 模型分类: 评论 + 聚合 (80→92) ----------
        vq.classify_hybrid = _cls_wrapper(job, 80, 12, "模型分类 · 评论", orig_cls)
        if comments:
            ca = vq.analyze_comments(comments)
            for d in vq.DIMS:
                s = res["scores"][d]
                pos = s["pos"] + ca["pos"][d]
                neg = s["neg"] + ca["neg"][d]
                s.update({
                    "score": vq.score_dim(pos, neg),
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
                "pos": ca["n_pos_comments"], "hit": ca["n_hit_comments"],
                "max_like": ca["max_like"],
                "neg_rate": round(ca["n_neg_comments"] / max(1, ca["n_comments"]), 4),
                "pos_rate": round(ca["n_pos_comments"] / max(1, ca["n_comments"]), 4),
            }
            res["comments"] = ca["items"]
        else:
            res["n_comments"] = 0
            res["n_neg_comments"] = 0
            res["comment_stats"] = {"n": 0, "neg": 0, "pos": 0, "hit": 0, "max_like": 0,
                                    "neg_rate": 0, "pos_rate": 0}
            res["comments"] = []

        _set(job, 94, "聚合五维得分", "融合弹幕与评论 · 热力图分桶")
        _log(job, "五维聚合完成")
        res["model_backend"] = "bert-v3" if vq._model_available() else "lexicon"
        cache_f.write_text(json.dumps(res, ensure_ascii=False, indent=2), encoding="utf-8")
        _set(job, 100, "分析完成", "雷达图渲染就绪")
        _log(job, "缓存写入完成 · 结果已就绪")
        job["result"] = res
    except Exception as e:
        job["error"] = f"{type(e).__name__}: {e}"
    finally:
        vq.classify_hybrid = orig_cls
        PIPE_LOCK.release()
        job["done"] = True


def start_job(bv, pages):
    """启动(或复用)一个分析任务。返回 {"ok": True} 或 {"error": ...}。"""
    pages = max(1, min(10, int(pages)))
    key = f"{bv}_p{pages}"
    cached = vq.load_cached(bv, pages)
    if cached is not None:
        with LOCK:
            JOBS[key] = {
                "pct": 100.0, "stage": "缓存命中", "detail": "已从本地缓存瞬时载入",
                "logs": [f"cache hit · {bv}_p{pages}_{vq.CACHE_VER}.json"],
                "done": True, "error": None, "result": cached, "preview": None, "sidx": 5,
            }
        return {"ok": True, "cached": True, "result": cached}
    with LOCK:
        job = JOBS.get(key)
        if job and not job.get("done") and not job.get("error"):
            return {"ok": True, "reused": True}
        JOBS[key] = {"pct": 0, "stage": "排队中", "detail": "", "logs": [],
                     "done": False, "error": None, "result": None, "preview": None, "sidx": 0}
        job = JOBS[key]
    threading.Thread(target=run_pipeline, args=(job, bv, pages), daemon=True).start()
    return {"ok": True}


def get_progress(bv, pages):
    pages = max(1, min(10, int(pages)))
    job = JOBS.get(f"{bv}_p{pages}") or {}
    return {k: job.get(k) for k in
            ["pct", "stage", "detail", "logs", "done", "error", "result", "preview", "sidx"]}
