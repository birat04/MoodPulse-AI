def calculate_sentiment_score(positive_pct: float, negative_pct: float) -> float:
    """
    Compute overall sentiment score on a 0-100 scale.
    Formula: score = (Positive% - Negative% + 100) / 2
    """
    raw = (positive_pct - negative_pct + 100.0) / 2.0
    return round(max(0.0, min(100.0, raw)), 2)


def compute_distribution_metrics(labels: list[str]) -> dict:
    """Compute counts, percentages, and 0-100 sentiment score from a list of labels."""
    total = len(labels)
    if total == 0:
        return {
            "total": 0,
            "positive_count": 0,
            "negative_count": 0,
            "neutral_count": 0,
            "mixed_count": 0,
            "positive_pct": 0.0,
            "negative_pct": 0.0,
            "neutral_pct": 0.0,
            "mixed_pct": 0.0,
            "overall_score": 50.0,
        }

    pos = sum(1 for lbl in labels if lbl == "Positive")
    neg = sum(1 for lbl in labels if lbl == "Negative")
    neu = sum(1 for lbl in labels if lbl == "Neutral")
    mix = sum(1 for lbl in labels if lbl == "Mixed")

    pos_pct = round((pos / total) * 100.0, 2)
    neg_pct = round((neg / total) * 100.0, 2)
    neu_pct = round((neu / total) * 100.0, 2)
    mix_pct = round((mix / total) * 100.0, 2)

    return {
        "total": total,
        "positive_count": pos,
        "negative_count": neg,
        "neutral_count": neu,
        "mixed_count": mix,
        "positive_pct": pos_pct,
        "negative_pct": neg_pct,
        "neutral_pct": neu_pct,
        "mixed_pct": mix_pct,
        "overall_score": calculate_sentiment_score(pos_pct, neg_pct),
    }
