from collections import defaultdict
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.database import get_db
from app.db.models import Analysis, Post, SentimentResult, User
from app.nlp.keywords import extract_keywords_with_sentiment
from app.nlp.scoring import compute_distribution_metrics

router = APIRouter(prefix="/comparison", tags=["Comparison"])


@router.get("")
def compare_brands(
    analysis_id: Optional[int] = Query(default=None),
    brands: Optional[str] = Query(default=None, description="Comma-separated list of 2+ brand names"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = (
        db.query(Post, SentimentResult)
        .join(Analysis, Post.analysis_id == Analysis.id)
        .join(SentimentResult, SentimentResult.post_id == Post.id)
        .filter(Analysis.user_id == current_user.id, Post.brand.isnot(None), Post.brand != "")
    )
    if analysis_id is not None:
        query = query.filter(Analysis.id == analysis_id)

    rows = query.all()
    by_brand: dict[str, list[tuple[Post, SentimentResult]]] = defaultdict(list)
    for post, sr in rows:
        if post.brand:
            by_brand[post.brand.strip()].append((post, sr))

    available_brands = sorted(by_brand.keys())

    if not brands:
        selected = available_brands[:3] if len(available_brands) >= 2 else available_brands
    else:
        selected = [b.strip() for b in brands.split(",") if b.strip()]
        if len(selected) < 2:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Please select at least 2 brands to compare.",
            )

    comparison = []
    for brand in selected:
        brand_rows = by_brand.get(brand, [])
        labels = [sr.label for _, sr in brand_rows]
        metrics = compute_distribution_metrics(labels)
        top_kws = extract_keywords_with_sentiment(
            [(p.normalized_text, sr.label) for p, sr in brand_rows],
            max_keywords=6,
        )
        comparison.append(
            {
                "brand": brand,
                "mentions": metrics["total"],
                "overall_score": metrics["overall_score"],
                "positive_pct": metrics["positive_pct"],
                "negative_pct": metrics["negative_pct"],
                "neutral_pct": metrics["neutral_pct"],
                "mixed_pct": metrics["mixed_pct"],
                "top_keywords": top_kws,
            }
        )

    return {
        "available_brands": available_brands,
        "selected_brands": selected,
        "comparison": comparison,
    }
