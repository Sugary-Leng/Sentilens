# Sentilens

**Bilibili 5-dimension danmaku & hot-comment experience quality analyzer.**

Sentilens turns raw Bilibili scrolling comments (`danmaku`) and high-like comments into a gated 5-dimension quality radar — **Content / Explanation / Visuals / Audio / Pacing** — with clickable timestamp evidence that jumps straight back to the video.

---

## Highlights

- **Experience-gated 5-dim scoring**: Uses `GATE_MIN = 5` (rare dimensions sit as hollow dots on the radar instead of producing misleading extreme scores) plus live **Wilson 95% confidence intervals**.
- **Pacing kept volume-only online**: Real Bilibili videos average only `1.07` true pacing complaints per video — honest restraint over noisy scores.
- **Fast local inference**:
  - **Cache hit**: `< 1 ms` (in-memory cache, zero network, zero PyTorch import).
  - **Uncached GPU run**: Deduplicated, length-sorted, `bfloat16` batched (`batch=256`) BERT v3 inference — **~0.38s for 3,600 danmaku** on RTX 5070 Ti.
  - **Two-stage live UX**: Instant lexicon preview radar renders right after danmaku fetch, then seamlessly upgrades to full BERT v3 + hot-comment results.
- **Verifiable evidence**: Displays confidence `≥ 0.7` positive & negative quotes side by side; click any timestamp to open that exact second on Bilibili.

---

## Honest Benchmarks (`bert-aspect-5dim-v3`)

| Evaluation | Metric | Score | Notes |
|---|---|---|---|
| Clean Gold Set (`n=87`, 33 self-blame removed from 120) | Overall Negative F1 | **88.5%** | Precision **100.0%** · Recall **79.4%** (`argmax == Negative`) |
| Blind Hard Set (`n=115`, slang & irony) | Overall Negative F1 | **36.1%** | Floor metric only · Human/LLM κ = `0.767` |
| 5-Fold CV (`n=1,303`, per-aspect neg-class F1) | Visuals / Pacing / Audio / Content / Explanation | `81.6% / 78.4% / 77.9% / 73.2% / 62.2%` | Explanation recall (`48.3%`) is top future priority |

> **Core labeling rule**: Viewer self-blame (*"I don't get it"*, *"my brain is fried"*) is **not** counted as a negative video review. Only explicit criticism of the creator or video counts.

---

## Quickstart

### 1. Install dependencies

```bash
git clone https://github.com/Sugary-Leng/Sentilens.git
cd Sentilens
pip install -r requirements.txt
```

### 2. Download model weights (optional, recommended)

Download `bert-aspect-5dim-v3` from **ModelScope**: [S1rene/sentilens-bert-aspect-5dim-v3](https://modelscope.cn/models/S1rene/sentilens-bert-aspect-5dim-v3) (see [docs/MODEL_CARD_v3.md](docs/MODEL_CARD_v3.md)):

```bash
pip install modelscope
modelscope download --model S1rene/sentilens-bert-aspect-5dim-v3 --local_dir models/bert-aspect-5dim-v3
```

You can also download all files manually from the ModelScope **Files** tab into `models/bert-aspect-5dim-v3/`.

*(If omitted, Sentilens still starts and automatically falls back to lightweight lexicon mode.)*

### 3. Run the dashboard

```bash
python src/app_lite.py
```

Open `http://127.0.0.1:5000/v2` in your browser.

---

## Browser Extension (Edge / Chrome · v0.2 Dual-Engine)

Watch Bilibili videos with the **Sentilens** 5-dimension radar docked on the right side of the page — click any timestamp or timeline bar to seek the current player directly:

1. Open `edge://extensions` (or `chrome://extensions`) and enable **Developer mode**.
2. Click **Load unpacked** and select `extension/`.
3. Open any Bilibili video and click the floating **Sentilens** pill on the bottom-right.

- **With local backend running (`python src/app_lite.py`)**: Automatically connects to `127.0.0.1:5000` for full **BERT v3** scoring (`F1 88.5%`) + hot-comment fusion.
- **Zero-backend mode**: If no local server is detected, automatically switches to the built-in browser lexicon engine — no Python or weights required.

---

## Optional: Full Hot-Comment Pagination

Without login cookies, Bilibili's reply API only returns the top 3 hot comments. To fetch full `like >= 100` hot comments:

- Set the environment variable `BILI_SESSDATA`, **or**
- Copy `data/bilibili/cookie.example.txt` to `data/bilibili/.cookie.txt` and paste your own `SESSDATA`.

`data/bilibili/.cookie.txt` is strictly git-ignored — **never commit your cookie**.

---

## Project Structure

```text
sentilens/
├── src/
│   ├── app_lite.py           # Flask server + async model warmup
│   ├── video_quality.py      # Bilibili API fetch, scoring formula & memory cache
│   ├── progress_pipeline.py  # Concurrent fetch + two-stage preview pipeline
│   ├── model_classify.py     # Dedup + length-sorted + BF16 BERT v3 inference
│   └── llm_purify.py         # Optional LLM review helper
├── templates/
│   └── dashboard_v2.html     # Editorial single-file dashboard UI
├── docs/
│   └── MODEL_CARD_v3.md      # Model card for Hugging Face / ModelScope
├── data/bilibili/
│   └── cookie.example.txt    # Template for optional SESSDATA cookie
├── requirements.txt
└── LICENSE                   # MIT
```

---

## Disclaimer

This repository contains **source code and documentation only** — raw scraped datasets, user cookies, and large model weights are excluded. Intended strictly for academic research and personal learning.
