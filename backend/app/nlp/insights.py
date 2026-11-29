from collections import Counter
from typing import Iterable


def generate_insights(
    metrics: dict,
    keywords: list[dict],
    aspects: Iterable[dict] = (),
) -> dict:
    """
    Deterministic, template-based insight engine.
    Only states facts directly derivable from the analyzed dataset.
    """
    total = metrics.get("total", 0)
    if total == 0:
        return {
            "executive_summary": "No posts have been analyzed yet. Upload a CSV or load demo data to generate insights.",
            "top_praised_aspects": [],
            "top_complaints": [],
            "trending_topics": [],
        }

    pos_pct = metrics.get("positive_pct", 0.0)
    neg_pct = metrics.get("negative_pct", 0.0)
    neu_pct = metrics.get("neutral_pct", 0.0)
    mix_pct = metrics.get("mixed_pct", 0.0)
    score = metrics.get("overall_score", 50.0)

    if score >= 65:
        tone = "predominantly positive"
    elif score <= 40:
        tone = "predominantly negative"
    else:
        tone = "balanced or mixed"

    executive_summary = (
        f"Across {total} analyzed posts, overall audience sentiment is {tone} with a MoodPulse score of "
        f"{score}/100 ({pos_pct}% Positive, {neg_pct}% Negative, {neu_pct}% Neutral, {mix_pct}% Mixed)."
    )

    # Aggregate aspect sentiments if available, otherwise derive from keywords
    praised_counter: Counter[str] = Counter()
    complaint_counter: Counter[str] = Counter()

    for asp in aspects:
        name = asp.get("aspect")
        lbl = asp.get("label")
        if not name:
            continue
        if lbl == "Positive":
            praised_counter[name] += 1
        elif lbl == "Negative":
            complaint_counter[name] += 1

    top_praised: list[str] = [
        f"{name} ({count} positive clause{'s' if count != 1 else ''})"
        for name, count in praised_counter.most_common(4)
    ]
    top_complaints: list[str] = [
        f"{name} ({count} negative clause{'s' if count != 1 else ''})"
        for name, count in complaint_counter.most_common(4)
    ]

    if not top_praised and keywords:
        pos_kws = sorted(
            [k for k in keywords if k.get("positive_count", 0) > 0],
            key=lambda k: k["positive_count"],
            reverse=True,
        )[:4]
        top_praised = [
            f'"{k["keyword"]}" ({k["positive_count"]} positive mentions)'
            for k in pos_kws
        ]

    if not top_complaints and keywords:
        neg_kws = sorted(
            [k for k in keywords if k.get("negative_count", 0) > 0],
            key=lambda k: k["negative_count"],
            reverse=True,
        )[:4]
        top_complaints = [
            f'"{k["keyword"]}" ({k["negative_count"]} negative mentions)'
            for k in neg_kws
        ]

    trending_topics = [
        f'"{k["keyword"]}" ({k["total_count"]} mentions, TF-IDF {k["tfidf_score"]})'
        for k in sorted(keywords, key=lambda x: x["total_count"], reverse=True)[:5]
    ]

    return {
        "executive_summary": executive_summary,
        "top_praised_aspects": top_praised,
        "top_complaints": top_complaints,
        "trending_topics": trending_topics,
    }
