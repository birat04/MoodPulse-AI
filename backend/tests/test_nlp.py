from app.nlp.keywords import extract_keywords_with_sentiment
from app.nlp.preprocessor import preprocess_text
from app.nlp.scoring import calculate_sentiment_score, compute_distribution_metrics
from app.nlp.sentiment import analyze_text_full, analyze_vader


def test_preprocessing_strips_urls_html_normalizes_whitespace_and_keeps_negation():
    raw = "  <p>I don't   like this product!</p> Check https://example.com/item :)  "
    cleaned = preprocess_text(raw)
    assert "https://" not in cleaned
    assert "<p>" not in cleaned
    assert "don't" in cleaned
    assert "😊" in cleaned
    assert "  " not in cleaned


def test_sentiment_classification_vader():
    pos = analyze_vader("This phone is absolutely amazing and wonderful!")
    neg = analyze_vader("Terrible experience, completely broken and awful.")
    neu = analyze_vader("The package arrived on Tuesday.")

    assert pos["label"] == "Positive"
    assert neg["label"] == "Negative"
    assert neu["label"] == "Neutral"


def test_negation_handling():
    res = analyze_vader("I don't like this at all")
    assert res["label"] == "Negative"
    assert res["scores"]["compound"] <= -0.05


def test_mixed_sentiment_and_aspects():
    text = "The camera is amazing, but the battery life is terrible."
    res = analyze_text_full(text, use_transformer=False)
    assert res["label"] == "Mixed"
    aspects = {a["aspect"].lower(): a["label"] for a in res["aspects"]}
    assert any("camera" in k and v == "Positive" for k, v in aspects.items())
    assert any("battery" in k and v == "Negative" for k, v in aspects.items())


def test_keyword_extraction_unigrams_bigrams_and_counts():
    posts = [
        ("The battery life is terrible and battery drains fast", "Negative"),
        ("Amazing camera quality and great battery life", "Positive"),
        ("Camera quality is decent for the price", "Neutral"),
    ]
    kws = extract_keywords_with_sentiment(posts, max_keywords=10)
    kw_map = {k["keyword"]: k for k in kws}
    assert "battery" in kw_map or "battery life" in kw_map
    assert "camera" in kw_map or "camera quality" in kw_map
    if "battery life" in kw_map:
        assert kw_map["battery life"]["positive_count"] == 1
        assert kw_map["battery life"]["negative_count"] == 1


def test_score_calculation():
    assert calculate_sentiment_score(100.0, 0.0) == 100.0
    assert calculate_sentiment_score(0.0, 100.0) == 0.0
    assert calculate_sentiment_score(50.0, 50.0) == 50.0
    metrics = compute_distribution_metrics(["Positive", "Positive", "Negative", "Neutral"])
    assert metrics["positive_pct"] == 50.0
    assert metrics["negative_pct"] == 25.0
    assert metrics["overall_score"] == 62.5
