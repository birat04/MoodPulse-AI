import logging
import re
import threading
from typing import Any, Optional

from vaderSentiment.vaderSentiment import SentimentIntensityAnalyzer

from app.core.config import settings
from app.nlp.preprocessor import preprocess_text

logger = logging.getLogger(__name__)

_vader = SentimentIntensityAnalyzer()
_transformer_lock = threading.Lock()
_transformer_pipeline: Optional[Any] = None
_transformer_attempted = False
_transformer_error: Optional[str] = None

CLAUSE_SPLIT_PATTERN = re.compile(
    r"\s*(?:[.;!?]+|\b(?:but|however|although|though|yet|whereas|while)\b|,\s+(?=(?:the|a|an|it|its|they|this|that|my|our|their|battery|camera|screen|delivery|price|service|support|app|food|quality)\b))\s*",
    re.IGNORECASE,
)

ASPECT_COPULA_PATTERN = re.compile(
    r"(?:^|\b)(?:the|a|an|this|that|my|our|its)?\s*([a-zA-Z][a-zA-Z0-9\s\-]{1,28}?)\s+(?:is|are|was|were|feels|looks|works|performs|lasts|seems|tastes|arrived|came)\b",
    re.IGNORECASE,
)

STOP_ASPECT_WORDS = {
    "i", "we", "you", "it", "they", "this", "that", "there", "here", "he", "she",
    "what", "which", "who", "very", "really", "so", "too", "just", "also", "and",
    "but", "or", "the", "a", "an", "my", "our", "your", "their", "its", "everything",
    "nothing", "something", "anything", "overall", "experience", "thing", "stuff",
}


def vader_label_from_compound(compound: float) -> str:
    if compound >= 0.05:
        return "Positive"
    if compound <= -0.05:
        return "Negative"
    return "Neutral"


def analyze_vader(text: str) -> dict:
    """Run VADER sentiment analysis on preprocessed text."""
    cleaned = preprocess_text(text)
    scores = _vader.polarity_scores(cleaned)
    compound = scores["compound"]
    label = vader_label_from_compound(compound)
    # Confidence proxy for VADER: normalized magnitude of compound/polarity
    confidence = round(min(1.0, max(abs(compound), scores["pos"], scores["neg"], scores["neu"])), 4)
    return {
        "model_name": "vader",
        "label": label,
        "scores": {
            "neg": round(scores["neg"], 4),
            "neu": round(scores["neu"], 4),
            "pos": round(scores["pos"], 4),
            "compound": round(compound, 4),
        },
        "confidence": confidence,
    }


def _get_transformer_pipeline():
    """Lazily load Hugging Face sentiment pipeline once; return None on failure."""
    global _transformer_pipeline, _transformer_attempted, _transformer_error
    if not settings.ENABLE_TRANSFORMER:
        return None
    if _transformer_attempted:
        return _transformer_pipeline

    with _transformer_lock:
        if _transformer_attempted:
            return _transformer_pipeline
        _transformer_attempted = True
        try:
            from transformers import pipeline

            _transformer_pipeline = pipeline(
                "sentiment-analysis",
                model=settings.TRANSFORMER_MODEL,
                truncation=True,
                max_length=512,
            )
            logger.info("Loaded Hugging Face model: %s", settings.TRANSFORMER_MODEL)
        except Exception as exc:
            _transformer_error = str(exc)
            logger.warning("Failed to load Transformer model (%s); falling back to VADER.", exc)
            _transformer_pipeline = None
    return _transformer_pipeline


def get_model_status() -> dict:
    """Return availability status of NLP models without forcing download if disabled."""
    return {
        "vader": {"available": True, "name": "vader"},
        "transformer": {
            "enabled": settings.ENABLE_TRANSFORMER,
            "model_name": settings.TRANSFORMER_MODEL,
            "loaded": _transformer_pipeline is not None,
            "attempted": _transformer_attempted,
            "fallback_active": _transformer_attempted and _transformer_pipeline is None,
            "neutral_threshold": settings.TRANSFORMER_NEUTRAL_THRESHOLD,
            "error": _transformer_error,
        },
    }


def analyze_transformer(text: str, allow_load: bool = True) -> dict:
    """
    Run DistilBERT SST-2 sentiment analysis with Neutral confidence threshold
    and graceful fallback to VADER if the model cannot be loaded.
    """
    cleaned = preprocess_text(text)
    pipe = _get_transformer_pipeline() if allow_load else _transformer_pipeline

    if pipe is None:
        vader_res = analyze_vader(cleaned)
        return {
            "model_name": "vader (fallback)",
            "label": vader_res["label"],
            "scores": vader_res["scores"],
            "confidence": vader_res["confidence"],
            "fallback_used": True,
        }

    try:
        result = pipe(cleaned[:1500])[0]
        raw_label = str(result["label"]).upper()
        conf = round(float(result["score"]), 4)
        threshold = settings.TRANSFORMER_NEUTRAL_THRESHOLD

        if conf < threshold:
            label = "Neutral"
        elif "POS" in raw_label:
            label = "Positive"
        else:
            label = "Negative"

        pos_score = conf if "POS" in raw_label else round(1.0 - conf, 4)
        neg_score = conf if "NEG" in raw_label else round(1.0 - conf, 4)

        return {
            "model_name": settings.TRANSFORMER_MODEL,
            "label": label,
            "scores": {
                "pos": pos_score,
                "neg": neg_score,
                "raw_label": raw_label,
                "threshold": threshold,
            },
            "confidence": conf,
            "fallback_used": False,
        }
    except Exception as exc:
        logger.warning("Transformer inference failed (%s); falling back to VADER.", exc)
        vader_res = analyze_vader(cleaned)
        return {
            "model_name": "vader (fallback)",
            "label": vader_res["label"],
            "scores": vader_res["scores"],
            "confidence": vader_res["confidence"],
            "fallback_used": True,
        }


def _extract_aspect_from_clause(clause: str) -> Optional[str]:
    """Extract a concise noun-phrase aspect from a clause using rule-based heuristics."""
    match = ASPECT_COPULA_PATTERN.search(clause)
    if match:
        candidate = re.sub(r"[^a-zA-Z0-9\s\-]", "", match.group(1)).strip()
        words = [w for w in candidate.split() if w.lower() not in STOP_ASPECT_WORDS]
        if words:
            return " ".join(words[-2:]).title()

    # Fallback: take first 1-2 meaningful non-stopword tokens before sentiment words
    tokens = re.findall(r"[a-zA-Z]{3,}", clause)
    meaningful = [t for t in tokens if t.lower() not in STOP_ASPECT_WORDS]
    if meaningful:
        return meaningful[0].title()
    return None


def analyze_clauses_and_aspects(text: str) -> tuple[bool, list[dict]]:
    """
    Split text into clauses, score each clause with VADER, detect Mixed sentiment,
    and extract simple aspect-level sentiment results.
    """
    cleaned = preprocess_text(text)
    raw_clauses = [c.strip() for c in CLAUSE_SPLIT_PATTERN.split(cleaned) if c and c.strip()]
    if len(raw_clauses) <= 1:
        return False, []

    aspects = []
    has_pos = False
    has_neg = False

    for clause in raw_clauses:
        if len(clause.split()) < 2:
            continue
        scores = _vader.polarity_scores(clause)
        compound = scores["compound"]
        lbl = vader_label_from_compound(compound)
        if lbl == "Positive":
            has_pos = True
        elif lbl == "Negative":
            has_neg = True

        aspect_name = _extract_aspect_from_clause(clause)
        if aspect_name and lbl in ("Positive", "Negative", "Neutral"):
            aspects.append(
                {
                    "aspect": aspect_name,
                    "label": lbl,
                    "score": round(compound, 4),
                    "clause": clause,
                }
            )

    is_mixed = has_pos and has_neg
    # Deduplicate aspects keeping first occurrence per aspect name
    seen = set()
    unique_aspects = []
    for item in aspects:
        key = item["aspect"].lower()
        if key not in seen:
            seen.add(key)
            unique_aspects.append(item)

    return is_mixed, unique_aspects


def analyze_text_full(text: str, use_transformer: bool = True) -> dict:
    """
    Full sentiment analysis combining preprocessing, VADER, optional Transformer,
    Mixed-sentiment detection, and aspect extraction.
    """
    normalized = preprocess_text(text)
    vader_res = analyze_vader(normalized)
    transformer_res = (
        analyze_transformer(normalized, allow_load=True)
        if use_transformer
        else analyze_transformer(normalized, allow_load=False)
    )

    is_mixed, aspects = analyze_clauses_and_aspects(normalized)

    primary = transformer_res if (use_transformer and not transformer_res.get("fallback_used")) else vader_res
    final_label = "Mixed" if is_mixed else primary["label"]

    return {
        "normalized_text": normalized,
        "label": final_label,
        "model_name": primary["model_name"],
        "confidence": primary["confidence"],
        "scores": primary["scores"],
        "aspects": aspects,
        "vader": vader_res,
        "transformer": transformer_res,
    }
