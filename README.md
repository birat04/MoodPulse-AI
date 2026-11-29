# MoodPulse AI

**Understand the voice of your audience** — an end-to-end sentiment analytics web application built with Next.js, FastAPI, SQLite, VADER, DistilBERT, and scikit-learn.

## Features

- **Three Ways to Analyze**:
  1. **Manual Text Analysis**: Real-time single-post sentiment scoring with VADER vs. DistilBERT comparison, Mixed sentiment detection, and clause-level aspect breakdown.
  2. **Batch CSV Import**: Drag-and-drop CSV upload (up to 5 MB) with preview, custom column mapping, background processing (`BackgroundTasks`), progress tracking, and a downloadable template.
  3. **Built-in Demo Dataset**: One-click **Load demo data** button generating 320 realistic posts across smartphones, food delivery, and e-commerce (clearly labeled `Demo data`).
- **Interactive Dashboard & Insights**: Real DB-backed KPIs, sentiment distribution chart, time-series trend chart (when date columns exist), TF-IDF unigram/bigram keywords, and a deterministic template-based Insight Engine.
- **Brand Comparison**: Compare 2+ brands side-by-side on mentions, sentiment split, overall score (0–100), and top keywords.
- **Security**: `bcrypt` password hashing, `httpOnly` JWT cookies, per-user data isolation, CSV size/type validation, and CSV formula injection prevention (`=`, `+`, `-`, `@`, `\t`, `\r` prefixed with `'`).

## Architecture Overview

```text
frontend/ (Next.js App Router, TypeScript, Tailwind CSS, Recharts, Lucide)
   │  httpOnly JWT cookie + fetch (/api/v1/*)
   ▼
backend/ (FastAPI, Pydantic, SQLAlchemy, BackgroundTasks)
   ├── app/nlp/      → Preprocessor, VADER, Lazy DistilBERT (fallback VADER), TF-IDF, Insights
   ├── app/api/v1/   → auth, sentiment, analyses, uploads, dashboard, comparison
   └── moodpulse.db  → SQLite (User, Analysis, Post, SentimentResult, Keyword)
```

## Sentiment Score Formula

MoodPulse AI computes an overall 0–100 score using:

$$\text{score} = \frac{\text{Positive\%} - \text{Negative\%} + 100}{2}$$

- `100` = 100% Positive, 0% Negative
- `50` = Equal Positive% and Negative% (or 100% Neutral)
- `0` = 0% Positive, 100% Negative

## ML & NLP Model Details

- **Preprocessing**: Strips HTML tags and URLs, normalizes whitespace, converts common ASCII emoticons to Unicode emojis, and **preserves negation words** (`not`, `don't`, `never`, etc.).
- **VADER Baseline**: `compound >= 0.05` → Positive, `<= -0.05` → Negative, else Neutral.
- **Transformer**: Lazily loads `distilbert-base-uncased-finetuned-sst-2-english` once. Since SST-2 is binary, predictions with confidence `< 0.65` (configurable via `TRANSFORMER_NEUTRAL_THRESHOLD`) are labeled **Neutral**. If the model fails to load (e.g., offline), it gracefully falls back to VADER.
- **Mixed Sentiment & Aspects**: Splits text into clauses around contrast conjunctions (`but`, `however`, `although`, etc.) and punctuation. If both clearly Positive and clearly Negative clauses are present, the post is labeled **Mixed**, and each clause's noun-phrase aspect is scored individually.
- **Keywords**: `scikit-learn` `TfidfVectorizer` with English stopword removal, unigrams + bigrams, and per-keyword sentiment counts.

## Environment Variables

Copy `.env.example` to `.env` and adjust values as needed:

| Variable | Default | Description |
| --- | --- | --- |
| `SECRET_KEY` | dev key | JWT signing secret |
| `DATABASE_URL` | `sqlite:///./moodpulse.db` | SQLAlchemy database URL |
| `CORS_ORIGINS` | `http://localhost:3000` | Allowed frontend origins |
| `TRANSFORMER_MODEL` | `distilbert-base-uncased-finetuned-sst-2-english` | Hugging Face model ID |
| `TRANSFORMER_NEUTRAL_THRESHOLD` | `0.65` | Confidence threshold below which Transformer outputs Neutral |
| `ENABLE_TRANSFORMER` | `true` | Enable lazy Transformer loading |
| `NEXT_PUBLIC_API_URL` | `http://localhost:8000/api/v1` | Backend API base URL for frontend |

## Setup & Run Locally

### 1. Backend (Python 3.11+)

```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Swagger API documentation is available at `http://localhost:8000/docs`.

### 2. Frontend (Node.js 18+)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

## CSV Format

- **Required**: One text column (e.g., `text`, `review`, `comment`).
- **Optional**: `date` (ISO `YYYY-MM-DD` or `MM/DD/YYYY`), `source`, `brand`, `author`.
- Max file size: **5 MB**. Download a sample template directly from `/dashboard/import`.

## Running Tests

```bash
# Backend tests (Pytest)
cd backend
.venv/bin/pytest -v

# Frontend tests (Vitest)
cd frontend
npm test
```

## Screenshots (Placeholders)

- `[Placeholder: Landing Page]`
- `[Placeholder: Dashboard Overview & Charts]`
- `[Placeholder: Single Text Analyzer (VADER vs Transformer & Aspects)]`
- `[Placeholder: Brand Comparison]`

## Known Limitations & Future Improvements

- **Aspect Extraction**: Uses a lightweight regex/copula noun-phrase heuristic rather than a full dependency parser (e.g., spaCy), so complex implicit aspects may be missed.
- **Sarcasm**: Lexicon and SST-2 models may misclassify subtle sarcasm.
- **Future Improvements**: Fine-tuned 3-class aspect-based sentiment model (ABSA), scheduled CSV/webhook ingestion, and PostgreSQL support for multi-worker deployments.
# MoodPulse-AI
