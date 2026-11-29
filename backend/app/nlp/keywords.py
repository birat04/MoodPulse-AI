import re
from typing import Iterable
from sklearn.feature_extraction.text import TfidfVectorizer

from app.nlp.preprocessor import preprocess_text


def extract_keywords_with_sentiment(
    posts: Iterable[tuple[str, str]],
    max_keywords: int = 20,
) -> list[dict]:
    """
    Extract top unigram + bigram keywords using TF-IDF (with English stopword removal)
    and compute per-keyword Positive/Negative/Neutral/Mixed counts.

    posts: iterable of (text, label)
    """
    items = [(preprocess_text(t), lbl) for t, lbl in posts if t and t.strip()]
    if not items:
        return []

    texts = [t for t, _ in items]
    vectorizer = TfidfVectorizer(
        stop_words="english",
        ngram_range=(1, 2),
        max_features=max(max_keywords * 4, 40),
        token_pattern=r"(?u)\b[a-zA-Z][a-zA-Z]{2,}\b",
    )

    try:
        tfidf_matrix = vectorizer.fit_transform(texts)
    except ValueError:
        return []

    feature_names = vectorizer.get_feature_names_out()
    if len(feature_names) == 0:
        return []

    mean_scores = tfidf_matrix.mean(axis=0).A1
    ranked_indices = mean_scores.argsort()[::-1][:max_keywords]

    results = []
    for idx in ranked_indices:
        kw = str(feature_names[idx])
        score = round(float(mean_scores[idx]), 4)
        pattern = re.compile(rf"\b{re.escape(kw)}\b", re.IGNORECASE)

        pos = neg = neu = mix = total = 0
        for text, lbl in items:
            if pattern.search(text):
                total += 1
                if lbl == "Positive":
                    pos += 1
                elif lbl == "Negative":
                    neg += 1
                elif lbl == "Mixed":
                    mix += 1
                else:
                    neu += 1

        if total == 0:
            continue

        results.append(
            {
                "keyword": kw,
                "total_count": total,
                "positive_count": pos,
                "negative_count": neg,
                "neutral_count": neu,
                "mixed_count": mix,
                "tfidf_score": score,
            }
        )

    results.sort(key=lambda x: (x["total_count"], x["tfidf_score"]), reverse=True)
    return results[:max_keywords]
