from datetime import datetime
from typing import Optional
from sqlalchemy.orm import Session

from app.db.database import SessionLocal
from app.db.models import Analysis, Keyword, Post, SentimentResult
from app.nlp.keywords import extract_keywords_with_sentiment
from app.nlp.sentiment import analyze_text_full


def process_analysis_rows(
    db: Session,
    analysis: Analysis,
    rows: list[dict],
    use_transformer: bool = False,
) -> None:
    """
    Process a list of normalized row dicts into Post, SentimentResult, and Keyword records.
    Updates analysis.processed_posts incrementally.
    """
    analysis.status = "Processing"
    analysis.total_posts = len(rows)
    analysis.processed_posts = 0
    db.commit()

    analyzed_pairs: list[tuple[str, str]] = []

    for idx, row in enumerate(rows, start=1):
        raw_text = str(row.get("text", "")).strip()
        if not raw_text:
            continue

        result = analyze_text_full(raw_text, use_transformer=use_transformer)
        published_at: Optional[datetime] = row.get("published_at")

        post = Post(
            analysis_id=analysis.id,
            text=raw_text,
            normalized_text=result["normalized_text"],
            source=row.get("source"),
            author=row.get("author"),
            brand=row.get("brand"),
            published_at=published_at,
        )
        db.add(post)
        db.flush()

        sr = SentimentResult(
            post_id=post.id,
            model_name=result["model_name"],
            label=result["label"],
            scores=result["scores"],
            confidence=result["confidence"],
            aspects=result["aspects"],
        )
        db.add(sr)
        analyzed_pairs.append((result["normalized_text"], result["label"]))

        if idx % 25 == 0 or idx == len(rows):
            analysis.processed_posts = idx
            db.commit()

    # Extract and persist TF-IDF keywords for this analysis
    db.query(Keyword).filter(Keyword.analysis_id == analysis.id).delete()
    kw_items = extract_keywords_with_sentiment(analyzed_pairs, max_keywords=25)
    for kw in kw_items:
        db.add(
            Keyword(
                analysis_id=analysis.id,
                keyword=kw["keyword"],
                total_count=kw["total_count"],
                positive_count=kw["positive_count"],
                negative_count=kw["negative_count"],
                neutral_count=kw["neutral_count"],
                mixed_count=kw["mixed_count"],
                tfidf_score=kw["tfidf_score"],
            )
        )

    analysis.status = "Completed"
    analysis.processed_posts = len(analyzed_pairs)
    analysis.total_posts = len(analyzed_pairs)
    db.commit()


def run_csv_background_job(analysis_id: int, rows: list[dict]) -> None:
    """FastAPI BackgroundTasks entrypoint for CSV processing."""
    db = SessionLocal()
    try:
        analysis = db.query(Analysis).filter(Analysis.id == analysis_id).first()
        if not analysis:
            return
        process_analysis_rows(db, analysis, rows, use_transformer=True)
    except Exception as exc:
        db.rollback()
        analysis = db.query(Analysis).filter(Analysis.id == analysis_id).first()
        if analysis:
            analysis.status = "Failed"
            analysis.error_message = "Failed to process CSV rows. Please check your data format."
            db.commit()
    finally:
        db.close()
