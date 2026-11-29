import csv
import io
from collections import defaultdict
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import asc, desc
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.database import get_db
from app.db.models import Analysis, Keyword, Post, SentimentResult, User
from app.nlp.insights import generate_insights
from app.nlp.scoring import calculate_sentiment_score, compute_distribution_metrics
from app.services.seed_demo import create_demo_analysis_for_user

router = APIRouter(prefix="/analyses", tags=["Analyses"])


def _sanitize_csv_cell(value: object) -> str:
    """Prevent CSV formula injection by prefixing cells starting with =, +, -, @, tab, or CR."""
    if value is None:
        return ""
    s = str(value)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + s
    return s


def _get_user_analysis(db: Session, analysis_id: int, user_id: int) -> Analysis:
    analysis = (
        db.query(Analysis)
        .filter(Analysis.id == analysis_id, Analysis.user_id == user_id)
        .first()
    )
    if not analysis:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Analysis not found.",
        )
    return analysis


@router.get("")
def list_analyses(
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(Analysis).filter(Analysis.user_id == current_user.id)
    if search and search.strip():
        query = query.filter(Analysis.title.ilike(f"%{search.strip()}%"))

    analyses = query.order_by(Analysis.created_at.desc()).all()
    results = []
    for a in analyses:
        labels = [
            sr.label
            for (sr,) in db.query(SentimentResult)
            .join(Post, SentimentResult.post_id == Post.id)
            .filter(Post.analysis_id == a.id)
            .all()
        ]
        metrics = compute_distribution_metrics(labels)
        results.append(
            {
                "id": a.id,
                "title": a.title,
                "status": a.status,
                "is_demo": a.is_demo,
                "total_posts": a.total_posts,
                "processed_posts": a.processed_posts,
                "error_message": a.error_message,
                "created_at": a.created_at,
                "overall_score": metrics["overall_score"],
                "positive_pct": metrics["positive_pct"],
                "negative_pct": metrics["negative_pct"],
                "neutral_pct": metrics["neutral_pct"],
                "mixed_pct": metrics["mixed_pct"],
            }
        )
    return {"items": results}


@router.post("/demo", status_code=status.HTTP_201_CREATED)
def load_demo_data(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    analysis = create_demo_analysis_for_user(db, current_user.id)
    return {
        "id": analysis.id,
        "title": analysis.title,
        "status": analysis.status,
        "is_demo": analysis.is_demo,
        "total_posts": analysis.total_posts,
        "processed_posts": analysis.processed_posts,
        "created_at": analysis.created_at,
    }


@router.get("/{analysis_id}")
def get_analysis_detail(
    analysis_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    analysis = _get_user_analysis(db, analysis_id, current_user.id)

    rows = (
        db.query(Post, SentimentResult)
        .join(SentimentResult, SentimentResult.post_id == Post.id)
        .filter(Post.analysis_id == analysis.id)
        .all()
    )

    labels = [sr.label for _, sr in rows]
    metrics = compute_distribution_metrics(labels)

    # Trend over time (only if published_at dates exist)
    daily: dict[str, list[str]] = defaultdict(list)
    all_aspects: list[dict] = []
    brands_set: set[str] = set()

    for post, sr in rows:
        if post.brand:
            brands_set.add(post.brand)
        if post.published_at:
            day_key = post.published_at.strftime("%Y-%m-%d")
            daily[day_key].append(sr.label)
        if sr.aspects:
            all_aspects.extend(sr.aspects)

    has_dates = len(daily) > 0
    trends = []
    if has_dates:
        for day in sorted(daily.keys()):
            m = compute_distribution_metrics(daily[day])
            trends.append(
                {
                    "date": day,
                    "positive": m["positive_count"],
                    "negative": m["negative_count"],
                    "neutral": m["neutral_count"],
                    "mixed": m["mixed_count"],
                    "total": m["total"],
                    "score": m["overall_score"],
                }
            )

    keywords_rows = (
        db.query(Keyword)
        .filter(Keyword.analysis_id == analysis.id)
        .order_by(Keyword.total_count.desc())
        .all()
    )
    keywords = [
        {
            "keyword": k.keyword,
            "total_count": k.total_count,
            "positive_count": k.positive_count,
            "negative_count": k.negative_count,
            "neutral_count": k.neutral_count,
            "mixed_count": k.mixed_count,
            "tfidf_score": k.tfidf_score,
        }
        for k in keywords_rows
    ]

    insights = generate_insights(metrics, keywords, all_aspects)

    return {
        "analysis": {
            "id": analysis.id,
            "title": analysis.title,
            "status": analysis.status,
            "is_demo": analysis.is_demo,
            "total_posts": analysis.total_posts,
            "processed_posts": analysis.processed_posts,
            "error_message": analysis.error_message,
            "created_at": analysis.created_at,
        },
        "metrics": metrics,
        "has_dates": has_dates,
        "trends": trends,
        "keywords": keywords,
        "insights": insights,
        "brands": sorted(brands_set),
    }


@router.get("/{analysis_id}/posts")
def list_analysis_posts(
    analysis_id: int,
    sentiment: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    brand: Optional[str] = Query(default=None),
    sort_by: str = Query(default="created_at"),
    sort_dir: str = Query(default="desc"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    analysis = _get_user_analysis(db, analysis_id, current_user.id)

    query = (
        db.query(Post, SentimentResult)
        .join(SentimentResult, SentimentResult.post_id == Post.id)
        .filter(Post.analysis_id == analysis.id)
    )

    if sentiment and sentiment in ("Positive", "Negative", "Neutral", "Mixed"):
        query = query.filter(SentimentResult.label == sentiment)
    if brand and brand.strip():
        query = query.filter(Post.brand == brand.strip())
    if search and search.strip():
        query = query.filter(Post.text.ilike(f"%{search.strip()}%"))

    sort_col = {
        "published_at": Post.published_at,
        "confidence": SentimentResult.confidence,
        "label": SentimentResult.label,
        "created_at": Post.id,
    }.get(sort_by, Post.id)

    order_fn = asc if sort_dir.lower() == "asc" else desc
    total = query.count()
    items = (
        query.order_by(order_fn(sort_col))
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [
            {
                "id": post.id,
                "text": post.text,
                "source": post.source,
                "author": post.author,
                "brand": post.brand,
                "published_at": post.published_at,
                "label": sr.label,
                "confidence": sr.confidence,
                "model_name": sr.model_name,
                "scores": sr.scores,
                "aspects": sr.aspects or [],
            }
            for post, sr in items
        ],
    }


@router.get("/{analysis_id}/export")
def export_analysis_csv(
    analysis_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    analysis = _get_user_analysis(db, analysis_id, current_user.id)
    rows = (
        db.query(Post, SentimentResult)
        .join(SentimentResult, SentimentResult.post_id == Post.id)
        .filter(Post.analysis_id == analysis.id)
        .order_by(Post.id.asc())
        .all()
    )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        ["id", "text", "brand", "source", "author", "published_at", "label", "confidence", "model_name"]
    )
    for post, sr in rows:
        writer.writerow(
            [
                post.id,
                _sanitize_csv_cell(post.text),
                _sanitize_csv_cell(post.brand),
                _sanitize_csv_cell(post.source),
                _sanitize_csv_cell(post.author),
                post.published_at.isoformat() if post.published_at else "",
                _sanitize_csv_cell(sr.label),
                sr.confidence,
                _sanitize_csv_cell(sr.model_name),
            ]
        )

    output.seek(0)
    filename = f"moodpulse_analysis_{analysis.id}.csv"
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.delete("/{analysis_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_analysis(
    analysis_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    analysis = _get_user_analysis(db, analysis_id, current_user.id)
    db.delete(analysis)
    db.commit()
    return None
