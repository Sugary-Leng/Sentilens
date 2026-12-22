# -*- coding: utf-8 -*-
"""llm_purify.py —— 主管线的云端 LLM 调用封装 (幂等 + 磁盘缓存).

原理: 任意 (system_prompt, text) 对做 sha1 哈希, 已调用过的直接读缓存,
     未调用过的批量经 node llm_stdin.mjs (并发5) 调云端 LLM.
公开凭据仅 publishableKey (无权限, 服务端校验 Origin), 符合云服务安全规则.
"""
import hashlib
import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

SRC = Path(__file__).resolve().parent
CACHE_F = SRC.parent / "data/bilibili/llm_cache.json"
MJS = SRC / "llm_stdin.mjs"


def _resolve_node() -> str:
    """找到 node 可执行文件。

    系统 PATH 里没有 node 时(如计划任务/pythonw 启动的服务),
    兜底找 WorkBuddy 自带的 node (~/.workbuddy/binaries/node/...)。
    """
    w = shutil.which("node")
    if w:
        return w
    for pat in ("versions/*/node.exe", "current/node.exe", "*/node.exe"):
        hits = sorted(Path.home().glob(f".workbuddy/binaries/node/{pat}"))
        if hits:
            return str(hits[-1])
    return "node"

CLASSIFY_SYSTEM = """你是弹幕语义标注器。给定一条B站弹幕，判断它是否在批评视频本身的质量问题，分为三类：
- 真抱怨：观众在批评视频本身的质量（内容错误、讲得差、画面糊、太吵等）
- 玩梗：反讽、玩梗、刷屏复读、观众之间互相斗嘴吵架，或与视频质量无关的玩笑
- 无关：寒暄、打卡、自嘲、祝福、与质量评价无关的日常发言
只输出一个词：真抱怨、玩梗 或 无关。不要解释。"""


def _cache_load():
    if CACHE_F.exists():
        return json.loads(CACHE_F.read_text(encoding="utf-8"))
    return {}


def _cache_save(d):
    """原子写 + 重试: Windows 上杀毒/索引服务会短暂锁文件, 直接 write_text 可能
    抛 PermissionError(2026-11-18 实际踩到, 2 分钟精判白跑一轮)。"""
    import os
    import tempfile
    import time
    CACHE_F.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(d, ensure_ascii=False)
    for attempt in range(4):
        try:
            fd, tmp = tempfile.mkstemp(dir=str(CACHE_F.parent), suffix=".tmp")
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                f.write(payload)
            os.replace(tmp, CACHE_F)     # 同盘原子替换, 不会留下半写文件
            return
        except PermissionError:
            Path(tmp).unlink(missing_ok=True)
            if attempt == 3:
                raise
            time.sleep(0.6 * (attempt + 1))


def chat_batch(texts, system_prompt, progress=None):
    """texts: [str] → [str] 与输入等长对齐 (LLM 原始输出). 走磁盘缓存."""
    cache = _cache_load()
    keys = [hashlib.sha1(f"{system_prompt}\x00{t}".encode()).hexdigest() for t in texts]
    todo = [(i, texts[i]) for i, k in enumerate(keys) if k not in cache]
    if todo:
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False,
                                         encoding="utf-8") as pf:
            pf.write(system_prompt)
            prompt_f = pf.name
        payload = "\n".join(json.dumps({"id": str(i), "text": t},
                                       ensure_ascii=False) for i, t in todo)
        r = subprocess.run(
            [_resolve_node(), str(MJS), prompt_f],
            input=payload, capture_output=True, text=True,
            encoding="utf-8", cwd=str(SRC), timeout=1800)
        Path(prompt_f).unlink(missing_ok=True)
        if r.returncode != 0:
            raise RuntimeError(f"LLM 批量调用失败: {r.stderr[-500:]}")
        for line in r.stdout.strip().splitlines():
            o = json.loads(line)
            if o["out"].startswith("ERR:"):
                continue  # 失败不缓存, 下次重试
            cache[keys[int(o["id"])]] = o["out"]
        _cache_save(cache)
    # 未命中的 key(含 ERR 未缓存的) 用 ERR: 占位, 保证与输入等长对齐
    return [cache.get(k, f"ERR:未标注(sha1={k[:8]})") for k in keys]


def classify_texts(texts, progress=None):
    """弹幕三分类: texts → [真抱怨/玩梗/无关/解析失败]."""
    outs = chat_batch(texts, CLASSIFY_SYSTEM, progress=progress)
    labels = []
    for o in outs:
        lab = "解析失败"
        if not o.startswith("ERR:"):
            for l in ("真抱怨", "玩梗", "无关"):
                if l in o:
                    lab = l
                    break
        labels.append(lab)
    return labels


if __name__ == "__main__":
    demo = ["讲得跟天书一样完全听不懂", "哈哈哈哈浩子完蛋了", "梦开始的地方"]
    print(classify_texts(demo))
