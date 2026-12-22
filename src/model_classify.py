# -*- coding: utf-8 -*-
"""model_classify.py —— 蒸馏五维模型的推理封装(懒加载 + 进程级缓存)。

加载 train_5dim.py 训出的 bert-aspect-5dim-v3 模型(五维 × 三极性; v3 为补齐画面维重训版),
对一条弹幕/评论返回 {"内容":"负面","讲解":"未提及",...}。

设计原则:
  - 懒加载: 首次调用才加载(约 400MB), 之后走进程内缓存;
  - 不破坏 app_lite 的"2秒启动": 只有真正调用 model_classify 时才碰 torch;
  - 若模型文件不存在或 torch 不可用, 静默返回 None, 由调用方回退词表。

用法:
    from model_classify import classify_batch
    labels = classify_batch(["太水了", "画质糊"])  # -> [{"讲解":...}, ...] 或 None
"""
import sys
from pathlib import Path

PROJECT = Path(__file__).resolve().parent.parent
MODELS = PROJECT / "models"
MODEL_DIR = MODELS / "bert-aspect-5dim-v3"   # 面板数字(eval_cv_v3_result.json)对应此模型

DIMS = ["内容", "讲解", "画面", "音频", "节奏"]
ID2LAB = {0: "未提及", 1: "正面", 2: "负面"}

_model = None
_tok = None
_WARMUP_STARTED = False


def warmup_async():
    """后台异步预热 BERT v3 到显存/内存，避免首次无缓存请求冷启动等待。"""
    global _WARMUP_STARTED
    if _WARMUP_STARTED:
        return
    _WARMUP_STARTED = True
    import threading

    def _run():
        try:
            classify_batch(["测试"])
        except Exception:
            pass

    threading.Thread(target=_run, daemon=True).start()


def _load():
    global _model, _tok
    if _model is not None:
        return _model, _tok
    ckpt = MODEL_DIR / "pytorch_model.bin"
    if not ckpt.exists():
        print(f"[model_classify] 权重缺失({ckpt})，回退词表（预期内降级）", file=sys.stderr)
        return None, None
    try:
        import torch
        from transformers import AutoTokenizer, AutoModel
        import torch.nn as nn
    except Exception as e:
        print(f"[model_classify] torch/transformers 不可用({e})，回退词表", file=sys.stderr)
        return None, None

    DEVICE = "cuda" if torch.cuda.is_available() else "cpu"

    class _AspectBERT(nn.Module):
        def __init__(self):
            super().__init__()
            self.bert = AutoModel.from_pretrained(str(MODEL_DIR))
            hid = self.bert.config.hidden_size
            self.dropout = nn.Dropout(0.1)
            self.heads = nn.ModuleList([nn.Linear(hid, 3) for _ in range(len(DIMS))])

        def forward(self, input_ids, attention_mask, token_type_ids):
            out = self.bert(input_ids=input_ids, attention_mask=attention_mask,
                            token_type_ids=token_type_ids).last_hidden_state[:, 0]
            return [h(self.dropout(out)) for h in self.heads]

    try:
        model = _AspectBERT()
        model.load_state_dict(torch.load(ckpt, weights_only=True, map_location=DEVICE))
        model.to(DEVICE).eval()
        tok = AutoTokenizer.from_pretrained(str(MODEL_DIR))
        _model, _tok = model, tok
        print(f"[model_classify] {MODEL_DIR.name} 已加载 ({DEVICE})")
        return _model, _tok
    except Exception as e:
        # 权重存在但加载失败 = 异常状态, 必须大声报: 昨天发生过 v3 缺 config.json
        # 导致静默退回词表、页面照常渲染的事故。前端会在页脚显示降级模式。
        print(f"[model_classify] !! 权重存在但加载失败: {e}", file=sys.stderr)
        print(f"[model_classify] !! 常见原因: {MODEL_DIR}/config.json 或 tokenizer 文件缺失"
              f"(训练时只存了权重就会这样)。当前回退词表。", file=sys.stderr)
        return None, None


def model_backend():
    """当前后端: "bert-v3"(模型) | "lexicon"(词表降级)。供 API/前端如实展示。"""
    return "bert-v3" if _load()[0] is not None else "lexicon"


def _infer_probs(texts):
    """内部: 去重 + 按长度排序 + 分批前向(CUDA 自动 BF16) → [n_texts][5 head] 的 (3,) 概率张量。

    相同弹幕只过一次 BERT 再映射回原顺序；短弹幕聚在一起避免 padding 浪费算力。
    """
    if not texts:
        return []
    import torch
    import torch.nn.functional as F

    # 1. 文本去重并记录映射
    unique, seen, idx_map = [], {}, []
    for t in texts:
        ui = seen.get(t)
        if ui is None:
            ui = len(unique)
            seen[t] = ui
            unique.append(t)
        idx_map.append(ui)

    # 2. 按长度升序排列，减少同批 padding 浪费
    order = sorted(range(len(unique)), key=lambda i: len(unique[i]))

    DEVICE = "cuda" if torch.cuda.is_available() else "cpu"
    model, tok = _load()
    B = 256 if DEVICE == "cuda" else 32
    use_bf16 = DEVICE == "cuda"
    unique_probs = [None] * len(unique)

    with torch.no_grad():
        for i in range(0, len(order), B):
            idxs = order[i:i + B]
            chunk = [unique[k] for k in idxs]
            enc = tok(chunk, padding=True, truncation=True,
                      max_length=128, return_tensors="pt").to(DEVICE)
            if use_bf16:
                with torch.amp.autocast("cuda", dtype=torch.bfloat16):
                    logits = model(**enc)
            else:
                logits = model(**enc)
            probs = [F.softmax(l.float(), dim=-1).cpu() for l in logits]
            for j, orig_idx in enumerate(idxs):
                unique_probs[orig_idx] = [probs[h][j] for h in range(len(probs))]

    return [unique_probs[ui] for ui in idx_map]


def classify_batch(texts):
    """texts: [str] → [{五维: 标签}] 或 None(模型不可用)。"""
    model, tok = _load()
    if model is None or tok is None:
        return None
    out = []
    for row in _infer_probs(texts):
        r = {d: ID2LAB[int(p.argmax())] for d, p in zip(DIMS, row)}
        out.append(r)
    return out


def classify_batch_prob(texts):
    """texts: [str] → [{五维: (标签, 置信度0-1)}] 或 None。

    供例句过滤用: 只有高置信度(prob>=阈值)的判负才值得展示,
    低置信度的"负面"多为疑问句/玩梗/中性陈述被误判。
    """
    model, tok = _load()
    if model is None or tok is None:
        return None
    out = []
    for row in _infer_probs(texts):
        r = {}
        for d, p in zip(DIMS, row):
            lab = int(p.argmax())
            r[d] = (ID2LAB[lab], round(float(p[lab]), 4))
        out.append(r)
    return out


def classify_one(text):
    r = classify_batch([text])
    return r[0] if r else None
