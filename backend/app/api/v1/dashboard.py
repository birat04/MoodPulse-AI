from collections import defaultdict
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.database import get_db
from app.db.models import Analysis, Keyword, Post, SentimentResult, User
from app.nlp.scoring import compute_distribution_metrics

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/overview")
def get_dashboard_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    analyses = (
        db.query(Analysis)
        .filter(Analysis.user_id == current_user.id)
        .order_by(Analysis.created_at.desc())
        .all()
    )

    rows = (
        db.query(Post, SentimentResult)
        .join(Analysis, Post.analysis_id == Analysis.id)
        .join(SentimentResult, SentimentResult.post_id == Post.id)
        .filter(Analysis.user_id == current_user.id)
        .all()
    )

    labels = [sr.label for _, sr in rows]
    metrics = compute_distribution_metrics(labels)
    has_dates = any(post.published_at is not None for post, _ in rows)

    recent_analyses = []
    for a in analyses[:5]:
        a_labels = [sr.label for p, sr in rows if p.analysis_id == a.id]
        a_metrics = compute_distribution_metrics(a_labels)
        recent_analyses.append(
            {
                "id": a.id,
                "title": a.title,
                "status": a.status,
                "is_demo": a.is_demo,
                "total_posts": a.total_posts,
                "overall_score": a_metrics["overall_score"],
                "created_at": a.created_at,
            }
        )

    return {
        "total_analyses": len(analyses),
        "metrics": metrics,
        "has_dates": has_dates,
        "distribution": [
            {"name": "Positive", "value": metrics["positive_count"], "pct": metrics["positive_pct"]},
            {"name": "Negative", "value": metrics["negative_count"], "pct": metrics["negative_pct"]},
            {"name": "Neutral", "value": metrics["neutral_count"], "pct": metrics["neutral_pct"]},
            {"name": "Mixed", "value": metrics["mixed_count"], "pct": metrics["mixed_pct"]},
        ],
        "recent_analyses": recent_analyses,
    }


@router.get("/trends")
def get_dashboard_trends(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(Post, SentimentResult)
        .join(Analysis, Post.analysis_id == Analysis.id)
        .join(SentimentResult, SentimentResult.post_id == Post.id)
        .filter(Analysis.user_id == current_user.id, Post.published_at.isnot(None))
        .all()
    )

    if not rows:
        return {"has_dates": False, "points": []}

    daily: dict[str, list[str]] = defaultdict(list)
    for post, sr in rows:
        if post.published_at:
            daily[post.published_at.strftime("%Y-%m-%d")].append(sr.label)

    points = []
    for day in sorted(daily.keys()):
        m = compute_distribution_metrics(daily[day])
        points.append(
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

    return {"has_dates": True, "points": points}


@router.get("/keywords")
def get_dashboard_keywords(
    limit: int = Query(default=15, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    kw_rows = (
        db.query(Keyword)
        .join(Analysis, Keyword.analysis_id == Analysis.id)
        .filter(Analysis.user_id == current_user.id)
        .all()
    )

    agg: dict[str, dict] = {}
    for k in kw_rows:
        entry = agg.setdefault(
            k.keyword,
            {
                "keyword": k.keyword,
                "total_count": 0,
                "positive_count": 0,
                "negative_count": 0,
                "neutral_count": 0,
                "mixed_count": 0,
                "tfidf_score": 0.0,
            },
        )
        entry["total_count"] += k.total_count
        entry["positive_count"] += k.positive_count
        entry["negative_count"] += k.negative_count
        entry["neutral_count"] += k.neutral_count
        entry["mixed_count"] += k.mixed_count
        entry["tfidf_score"] = max(entry["tfidf_score"], k.tfidf_score)

    items = sorted(agg.values(), key=lambda x: x["total_count"], reverse=True)[:limit]
    return {"items": items}
