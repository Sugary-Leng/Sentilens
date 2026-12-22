"""Sentilens 轻量入口 —— 只服务「弹幕质量仪表盘」与「六维雷达页」。

与 app.py 的区别:
    app.py      启动时加载 BERT 句子级模型(约 2 分钟) + 懒加载方面级模型, 服务 5 个页面
    app_lite.py 只用标准库 + Flask, 不碰 torch/transformers, **2 秒内可用**
                 (video_quality / llm_purify 均无第三方依赖)

用法:
    双击项目根目录的「启动仪表盘.bat」即可(会自动开浏览器)
    或: .venv\\Scripts\\python.exe project\\src\\app_lite.py [--port 5000] [--no-browser]

端口策略:
    从 5000 起找空闲端口; 若该端口已有本服务在跑(/dashboard 返回 200),
    则直接打开浏览器并退出, 不会重复启动。
"""

import argparse
import logging
import socket
import sys
import threading
import time
import urllib.request
import webbrowser
from pathlib import Path

from flask import Flask, jsonify, redirect, render_template, request

PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT = PROJECT_ROOT / "data" / "bilibili"
LOG_DIR = PROJECT_ROOT / "logs"

sys.path.insert(0, str(Path(__file__).resolve().parent))

from video_quality import analyze_bv, score_dim, DIMS  # noqa: E402
from llm_purify import classify_texts  # noqa: E402
import progress_pipeline as pp  # noqa: E402

app = Flask(__name__, template_folder=str(PROJECT_ROOT / "templates"),
            static_folder=str(PROJECT_ROOT / "static"))
app.config["TEMPLATES_AUTO_RELOAD"] = True
app.config["JSON_AS_ASCII"] = False


@app.after_request
def _cors(resp):
    # 页面若经代理/预览面板打开(origin 非 5000), API 跨域请求也能工作
    resp.headers["Access-Control-Allow-Origin"] = "*"
    return resp


@app.route("/")
def index():
    return redirect("/v2")


@app.route("/v2")
def dashboard_v2_page():
    return render_template("dashboard_v2.html")


@app.route("/api/video")
def api_video():
    bv = (request.args.get("bv") or "").strip()
    pages = request.args.get("pages", "1")
    if not bv:
        return jsonify({"error": "缺少 bv 参数"}), 400
    try:
        return jsonify(analyze_bv(bv, pages))
    except Exception as e:
        return jsonify({"error": f"分析失败: {e}"}), 500


@app.route("/api/v2/analyze")
def api_v2_analyze():
    """启动(或复用)一个带真实进度上报的分析任务。"""
    bv = (request.args.get("bv") or "").strip()
    if not pp.BV_RE.match(bv):
        return jsonify({"error": "BV号格式不对, 例如 BV1GJ411x7h7"}), 400
    try:
        pages = int(request.args.get("pages", 1))
    except ValueError:
        pages = 1
    return jsonify(pp.start_job(bv, pages))


@app.route("/api/v2/progress")
def api_v2_progress():
    """轮询分析进度(动效数据源)。"""
    bv = (request.args.get("bv") or "").strip()
    try:
        pages = int(request.args.get("pages", 1))
    except ValueError:
        pages = 1
    return jsonify(pp.get_progress(bv, pages))


@app.route("/api/llm_review", methods=["POST"])
def api_llm_review():
    """LLM 复核: 判负弹幕四分类, 返回提纯版五维分数 + 逐条标签。"""
    bv = (request.args.get("bv") or "").strip()
    pages = request.args.get("pages", "1")
    if not bv:
        return jsonify({"error": "缺少 bv 参数"}), 400
    try:
        from danmaku_rules import hit_aspects
        res = analyze_bv(bv, pages)
        if res.get("error"):
            return jsonify({"error": res["error"]}), 400
        flagged = res.get("flagged") or []
        if not flagged:
            return jsonify({"labels": [], "scores_pure": {}, "note": "无判负弹幕"})
        labels = classify_texts([f["text"] for f in flagged])
        neg_pure = {d: 0 for d in DIMS}
        for f, lab in zip(flagged, labels):
            if lab == "真抱怨":
                for d in (hit_aspects(f["text"]) or ["其他"]):
                    if d in neg_pure:
                        neg_pure[d] += 1
        scores_pure = {}
        for d in DIMS:
            s = res["scores"][d]
            scores_pure[d] = {"score": score_dim(s["pos"], neg_pure[d]),
                              "pos": s["pos"], "neg": neg_pure[d]}
        return jsonify({"labels": [{"t": f["t"], "text": f["text"], "label": lab}
                                   for f, lab in zip(flagged, labels)],
                        "scores_pure": scores_pure})
    except Exception as e:
        return jsonify({"error": f"LLM 复核失败: {e}"}), 500


def port_free(port: int) -> bool:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        return s.connect_ex(("127.0.0.1", port)) != 0


def already_running(port: int) -> bool:
    """该端口上是否已是本服务(表盘可访问)。"""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/v2", timeout=1.5) as r:
            return r.status == 200
    except Exception:
        return False


def run(port: int, open_browser: bool, path: str = "/v2") -> None:
    path = path if path.startswith("/") else "/" + path
    for p in range(port, port + 11):
        if port_free(p):
            port = p
            break
        if already_running(p):
            url = f"http://127.0.0.1:{p}{path}"
            print(f"服务已在 {url} 运行, 直接打开浏览器")
            if open_browser:
                webbrowser.open(url)
            return
    else:
        print("5000-5010 端口均被占用, 请先关闭其他服务")
        return

    url = f"http://127.0.0.1:{port}{path}"
    print(f"Sentilens 仪表盘: {url}  (Ctrl+C 停止)")
    threading.Thread(target=lambda: __import__("model_classify").warmup_async(),
                     daemon=True).start()
    if open_browser:
        threading.Thread(target=lambda: (time.sleep(1.2), webbrowser.open(url)),
                         daemon=True).start()
    app.run(host="127.0.0.1", port=port, debug=False, threaded=True)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=5000)
    ap.add_argument("--no-browser", action="store_true")
    ap.add_argument("--path", default="/v2")
    args = ap.parse_args()

    LOG_DIR.mkdir(parents=True, exist_ok=True)
    # pythonw 下 sys.stdout/stderr 为 None, 任何 print 都会抛 AttributeError 静默崩溃
    if sys.stdout is None or sys.stderr is None:
        _fh = open(LOG_DIR / "app_lite.log", "a", encoding="utf-8", buffering=1)
        sys.stdout = sys.stdout or _fh
        sys.stderr = sys.stderr or _fh
    logging.basicConfig(filename=str(LOG_DIR / "app_lite.log"), level=logging.INFO,
                        format="%(asctime)s %(levelname)s %(message)s")
    logging.getLogger("werkzeug").setLevel(logging.WARNING)
    run(args.port, not args.no_browser, args.path)
