# bert-aspect-5dim-v3

Aspect-based 5-dimension Chinese Bilibili danmaku experience quality classifier used by **Sentilens**.

## Architecture

- **Backbone**: Shared BERT encoder (`bert-base-chinese` -> MOOC DAPT -> fine-tuned on labeled Bilibili danmaku)
- **Heads**: 5 independent 3-class linear heads (`Unmentioned` / `Positive-or-Neutral` / `Negative`)
  1. `内容` (Content)
  2. `讲解` (Explanation)
  3. `画面` (Visuals)
  4. `音频` (Audio)
  5. `节奏` (Pacing)
- **Experience Rule**: Viewer self-blame (e.g., *"I don't get it"*) is **not** labeled as a negative video review; only explicit criticism of the creator or video counts as negative.

## Evaluation Summary

| Benchmark | Metric | Score | Notes |
|---|---|---|---|
| Clean Gold Set (`n=87`, self-blame removed from 120) | Binary Negative F1 | **88.5%** | Precision **100.0%** · Recall **79.4%** (`TP=27, FP=0, FN=7`) |
| Blind Hard Set (`n=115`, slang & irony) | Binary Negative F1 | **36.1%** | Floor metric only — P 30.6% · R 44.0% (LLM κ = 0.767) |
| 5-Fold Stratified CV (`n=1,303`, negative-class F1) | Visuals / Pacing / Audio / Content / Explanation | `81.6% / 78.4% / 77.9% / 73.2% / 62.2%` | Pacing is kept volume-only online due to low real-world frequency (`1.07` true negatives/video vs. `GATE_MIN = 5`) |

## Limitations

- Slang, fragments, and heavy irony remain challenging (see the 36.1% hard-set floor).
- Explanation recall (`48.3%` in 5-fold CV) is the #1 priority for future data expansion.
- Intended for **academic research and personal learning only**; do not use for automated creator penalties or harassment.

## Usage with Sentilens

Place the downloaded weights (`config.json`, `pytorch_model.bin`, `tokenizer*`, `vocab.txt`) in:

```text
models/bert-aspect-5dim-v3/
```

Sentilens loads the model lazily on first uncached analysis (or warms it up asynchronously on startup) and gracefully falls back to lexicon mode if weights are missing.
