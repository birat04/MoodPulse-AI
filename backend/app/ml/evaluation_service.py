import json
import time
from collections import defaultdict
from pathlib import Path
from typing import Any, Optional

from sklearn.metrics import (
    accuracy_score,
    confusion_matrix as sk_confusion_matrix,
    precision_recall_fscore_support,
)

from app.core.config import settings
from app.nlp.sentiment import (
    analyze_text_full,
    analyze_transformer,
    analyze_vader,
    get_model_status,
)

TEST_CASES_PATH = Path(__file__).resolve().parent / "evaluation" / "test_cases.json"
VALID_SENTIMENTS = ("positive", "negative", "neutral", "mixed")
MODEL_VERSIONS = {
    "vader": "vaderSentiment-3.3.2",
    "transformer": f"{settings.TRANSFORMER_MODEL} (threshold={settings.TRANSFORMER_NEUTRAL_THRESHOLD})",
    "hybrid": f"hybrid-vader-clauses + {settings.TRANSFORMER_MODEL}",
}


def validate_test_case(case: dict[str, Any]) -> dict[str, Any]:
    """Validate a single test case dictionary and normalize fields."""
    required = ("id", "text", "expected_sentiment", "category", "difficulty", "description")
    for field in required:
        if field not in case or case[field] is None:
            raise ValueError(f"Test case missing required field: {field}")

    text = str(case["text"]).strip()
    if not text:
        raise ValueError(f"Test case {case['id']} has empty text")

    expected = str(case["expected_sentiment"]).strip().lower()
    if expected not in VALID_SENTIMENTS:
        raise ValueError(
            f"Test case {case['id']} has invalid expected_sentiment '{expected}'. "
            f"Must be one of {VALID_SENTIMENTS}."
        )

    return {
        "id": str(case["id"]).strip(),
        "text": text,
        "expected_sentiment": expected,
        "category": str(case["category"]).strip(),
        "difficulty": str(case["difficulty"]).strip().lower(),
        "description": str(case["description"]).strip(),
        "expected_aspects": case.get("expected_aspects", []),
        "expected_emotion": case.get("expected_emotion"),
        "out_of_scope": bool(case.get("out_of_scope", False)),
    }


def load_test_cases(
    path: Path = TEST_CASES_PATH,
    dataset_filter: str = "all",
    category: Optional[str] = None,
) -> tuple[str, list[dict[str, Any]]]:
    """Load and validate test cases from JSON, optionally filtering by dataset slice or category."""
    if not path.exists():
        raise FileNotFoundError(f"Test dataset not found at {path}")

    raw = json.loads(path.read_text(encoding="utf-8"))
    dataset_version = str(raw.get("dataset_version", "1.0.0"))
    raw_cases = raw.get("cases", [])
    if not isinstance(raw_cases, list) or len(raw_cases) == 0:
        raise ValueError("Test dataset contains no cases.")

    validated = [validate_test_case(c) for c in raw_cases]

    if dataset_filter == "hard":
        validated = [c for c in validated if c["difficulty"] == "hard"]
    elif dataset_filter == "core":
        validated = [
            c
            for c in validated
            if c["category"] in ("basic_positive", "basic_negative", "neutral", "mixed", "negation")
        ]

    if category and category.strip():
        cat = category.strip().lower()
        validated = [c for c in validated if c["category"].lower() == cat]

    return dataset_version, validated


def _extract_probabilities(scores: dict[str, Any], label: str, confidence: float) -> dict[str, float]:
    """Normalize model score outputs into positive/negative/neutral probabilities."""
    if "pos" in scores and "neg" in scores and "neu" in scores:
        return {
            "positive": round(float(scores["pos"]), 4),
            "negative": round(float(scores["neg"]), 4),
            "neutral": round(float(scores["neu"]), 4),
        }
    if "pos" in scores and "neg" in scores:
        pos = float(scores["pos"])
        neg = float(scores["neg"])
        neu = round(max(0.0, 1.0 - max(pos, neg)) if label == "neutral" else 0.0, 4)
        return {
            "positive": round(pos, 4),
            "negative": round(neg, 4),
            "neutral": neu,
        }
    return {
        "positive": round(confidence if label == "positive" else 0.0, 4),
        "negative": round(confidence if label == "negative" else 0.0, 4),
        "neutral": round(confidence if label == "neutral" else 0.0, 4),
    }


def _run_model_prediction(text: str, model_key: str) -> dict[str, Any]:
    """Execute the requested sentiment model and return normalized prediction payload."""
    key = model_key.lower().strip()
    if key == "vader":
        res = analyze_vader(text)
        label = res["label"].lower()
        return {
            "model_key": "vader",
            "model_name": res["model_name"],
            "model_version": MODEL_VERSIONS["vader"],
            "label": label,
            "confidence": float(res["confidence"]),
            "scores": res["scores"],
            "probabilities": _extract_probabilities(res["scores"], label, float(res["confidence"])),
            "aspects": [],
            "explanation": f"VADER compound={res['scores'].get('compound', 0)}",
        }

    if key == "transformer":
        res = analyze_transformer(text, allow_load=True)
        label = res["label"].lower()
        fallback = bool(res.get("fallback_used", False))
        return {
            "model_key": "transformer",
            "model_name": res["model_name"],
            "model_version": MODEL_VERSIONS["transformer"] if not fallback else "vaderSentiment-3.3.2 (fallback)",
            "label": label,
            "confidence": float(res["confidence"]),
            "scores": res["scores"],
            "probabilities": _extract_probabilities(res["scores"], label, float(res["confidence"])),
            "aspects": [],
            "explanation": (
                "Transformer unavailable; fell back to VADER"
                if fallback
                else f"DistilBERT SST-2 raw={res['scores'].get('raw_label')} (neutral threshold={settings.TRANSFORMER_NEUTRAL_THRESHOLD})"
            ),
            "fallback_used": fallback,
        }

    if key == "hybrid":
        res = analyze_text_full(text, use_transformer=True)
        label = res["label"].lower()
        return {
            "model_key": "hybrid",
            "model_name": res["model_name"],
            "model_version": MODEL_VERSIONS["hybrid"],
            "label": label,
            "confidence": float(res["confidence"]),
            "scores": res["scores"],
            "probabilities": _extract_probabilities(res["scores"], label, float(res["confidence"])),
            "aspects": res.get("aspects", []),
            "explanation": (
                f"Detected {len(res.get('aspects', []))} clause aspects (Mixed rule applied)"
                if label == "mixed"
                else f"Primary model: {res['model_name']}"
            ),
        }

    raise ValueError(f"Unsupported model_key '{model_key}'. Choose from: vader, transformer, hybrid.")


def evaluate_single_case(case: dict[str, Any], model_key: str = "hybrid") -> dict[str, Any]:
    """Execute the sentiment model on one test case and measure timing + pass/fail."""
    t0 = time.perf_counter()
    error: Optional[str] = None
    out_of_scope = bool(case.get("out_of_scope", False))

    try:
        pred = _run_model_prediction(case["text"], model_key)
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    except Exception as exc:
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        error = str(exc)
        return {
            "id": case["id"],
            "text": case["text"],
            "expected": case["expected_sentiment"],
            "predicted": "error",
            "confidence": 0.0,
            "probabilities": {"positive": 0.0, "negative": 0.0, "neutral": 0.0},
            "aspects": [],
            "expected_aspects": case.get("expected_aspects", []),
            "model_name": model_key,
            "model_version": MODEL_VERSIONS.get(model_key, "unknown"),
            "category": case["category"],
            "difficulty": case["difficulty"],
            "description": case["description"],
            "passed": False,
            "status": "failed",
            "execution_time_ms": elapsed_ms,
            "explanation": "Model inference raised an error",
            "error": error,
        }

    if out_of_scope:
        return {
            "id": case["id"],
            "text": case["text"],
            "expected": case["expected_sentiment"],
            "predicted": pred["label"],
            "confidence": pred["confidence"],
            "probabilities": pred["probabilities"],
            "aspects": pred["aspects"],
            "expected_aspects": case.get("expected_aspects", []),
            "model_name": pred["model_name"],
            "model_version": pred["model_version"],
            "category": case["category"],
            "difficulty": case["difficulty"],
            "description": case["description"],
            "passed": None,
            "status": "unsupported",
            "execution_time_ms": elapsed_ms,
            "explanation": "Marked out-of-scope for English-only sentiment models",
            "error": None,
        }

    passed = pred["label"] == case["expected_sentiment"]
    return {
        "id": case["id"],
        "text": case["text"],
        "expected": case["expected_sentiment"],
        "predicted": pred["label"],
        "confidence": pred["confidence"],
        "probabilities": pred["probabilities"],
        "aspects": pred["aspects"],
        "expected_aspects": case.get("expected_aspects", []),
        "model_name": pred["model_name"],
        "model_version": pred["model_version"],
        "category": case["category"],
        "difficulty": case["difficulty"],
        "description": case["description"],
        "passed": passed,
        "status": "passed" if passed else "failed",
        "execution_time_ms": elapsed_ms,
        "explanation": pred["explanation"],
        "error": None,
    }


def calculate_metrics(results: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute accuracy, macro/weighted precision, recall, F1, pass rate, and timing from results."""
    total_cases = len(results)
    unsupported = sum(1 for r in results if r.get("status") == "unsupported")
    in_scope = [r for r in results if r.get("status") in ("passed", "failed")]
    passed = sum(1 for r in in_scope if r.get("passed") is True)
    failed = sum(1 for r in in_scope if r.get("passed") is False)
    in_scope_count = len(in_scope)

    if in_scope_count == 0:
        return {
            "total_cases": total_cases,
            "in_scope_cases": 0,
            "passed": 0,
            "failed": 0,
            "unsupported": unsupported,
            "pass_rate": 0.0,
            "accuracy": 0.0,
            "precision_macro": 0.0,
            "recall_macro": 0.0,
            "f1_macro": 0.0,
            "f1_weighted": 0.0,
            "avg_inference_time_ms": 0.0,
            "per_class": {},
        }

    y_true = [r["expected"] for r in in_scope]
    y_pred = [r["predicted"] for r in in_scope]
    present_labels = [lbl for lbl in VALID_SENTIMENTS if lbl in set(y_true) | set(y_pred)]

    acc = float(accuracy_score(y_true, y_pred))
    p_macro, r_macro, f1_macro, _ = precision_recall_fscore_support(
        y_true, y_pred, labels=present_labels, average="macro", zero_division=0
    )
    _, _, f1_weighted, _ = precision_recall_fscore_support(
        y_true, y_pred, labels=present_labels, average="weighted", zero_division=0
    )
    p_cls, r_cls, f1_cls, sup_cls = precision_recall_fscore_support(
        y_true, y_pred, labels=present_labels, average=None, zero_division=0
    )

    per_class = {
        lbl: {
            "precision": round(float(p_cls[idx]), 4),
            "recall": round(float(r_cls[idx]), 4),
            "f1": round(float(f1_cls[idx]), 4),
            "support": int(sup_cls[idx]),
        }
        for idx, lbl in enumerate(present_labels)
    }

    avg_ms = sum(float(r.get("execution_time_ms", 0.0)) for r in in_scope) / in_scope_count

    return {
        "total_cases": total_cases,
        "in_scope_cases": in_scope_count,
        "passed": passed,
        "failed": failed,
        "unsupported": unsupported,
        "pass_rate": round((passed / in_scope_count) * 100.0, 2),
        "accuracy": round(acc, 4),
        "precision_macro": round(float(p_macro), 4),
        "recall_macro": round(float(r_macro), 4),
        "f1_macro": round(float(f1_macro), 4),
        "f1_weighted": round(float(f1_weighted), 4),
        "avg_inference_time_ms": round(avg_ms, 2),
        "per_class": per_class,
    }


def generate_confusion_matrix(results: list[dict[str, Any]]) -> dict[str, Any]:
    """Generate a 4x4 confusion matrix over positive, negative, neutral, mixed."""
    in_scope = [r for r in results if r.get("status") in ("passed", "failed")]
    labels = list(VALID_SENTIMENTS)
    if not in_scope:
        return {"labels": labels, "matrix": [[0] * len(labels) for _ in labels]}

    y_true = [r["expected"] for r in in_scope]
    y_pred = [r["predicted"] for r in in_scope]
    cm = sk_confusion_matrix(y_true, y_pred, labels=labels)
    return {
        "labels": labels,
        "matrix": [[int(cell) for cell in row] for row in cm],
    }


def calculate_category_breakdown(results: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Compute pass rate and counts per test category."""
    grouped: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in results:
        grouped[r["category"]].append(r)

    breakdown = []
    for cat, items in grouped.items():
        in_scope = [x for x in items if x.get("status") in ("passed", "failed")]
        passed = sum(1 for x in in_scope if x.get("passed"))
        failed = len(in_scope) - passed
        unsupported = len(items) - len(in_scope)
        pass_rate = round((passed / len(in_scope)) * 100.0, 2) if in_scope else 0.0
        breakdown.append(
            {
                "category": cat,
                "total": len(items),
                "passed": passed,
                "failed": failed,
                "unsupported": unsupported,
                "pass_rate": pass_rate,
            }
        )
    return breakdown


def get_failed_cases(results: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Return only failed test cases."""
    return [r for r in results if r.get("status") == "failed"]


def run_evaluation(
    model_key: str = "hybrid",
    dataset_filter: str = "all",
    category: Optional[str] = None,
) -> dict[str, Any]:
    """Run full evaluation over the curated test suite."""
    dataset_version, cases = load_test_cases(dataset_filter=dataset_filter, category=category)
    results = [evaluate_single_case(c, model_key=model_key) for c in cases]
    metrics = calculate_metrics(results)
    cm = generate_confusion_matrix(results)
    categories = calculate_category_breakdown(results)

    first_valid = next((r for r in results if r.get("status") != "failed" or not r.get("error")), None)
    model_name = first_valid["model_name"] if first_valid else model_key
    model_version = first_valid["model_version"] if first_valid else MODEL_VERSIONS.get(model_key, "unknown")

    return {
        "model_key": model_key,
        "model_name": model_name,
        "model_version": model_version,
        "dataset_version": dataset_version,
        "dataset_filter": dataset_filter,
        "metrics": metrics,
        "confusion_matrix": cm,
        "category_breakdown": categories,
        "results": results,
    }


def compare_models(dataset_filter: str = "all") -> dict[str, Any]:
    """Compare VADER vs Transformer (and Hybrid) on the same test dataset."""
    status = get_model_status()
    transformer_enabled = status["transformer"]["enabled"]

    vader_eval = run_evaluation(model_key="vader", dataset_filter=dataset_filter)
    hybrid_eval = run_evaluation(model_key="hybrid", dataset_filter=dataset_filter)

    models_compared = [
        {
            "model_key": "vader",
            "model_name": vader_eval["model_name"],
            "model_version": vader_eval["model_version"],
            "metrics": vader_eval["metrics"],
            "category_breakdown": vader_eval["category_breakdown"],
        },
        {
            "model_key": "hybrid",
            "model_name": hybrid_eval["model_name"],
            "model_version": hybrid_eval["model_version"],
            "metrics": hybrid_eval["metrics"],
            "category_breakdown": hybrid_eval["category_breakdown"],
        },
    ]

    transformer_available = False
    unavailable_reason: Optional[str] = None

    if transformer_enabled:
        tr_eval = run_evaluation(model_key="transformer", dataset_filter=dataset_filter)
        fallback_used = any(
            "fallback" in str(r.get("model_name", "")).lower() for r in tr_eval["results"]
        )
        if not fallback_used:
            transformer_available = True
            models_compared.insert(
                1,
                {
                    "model_key": "transformer",
                    "model_name": tr_eval["model_name"],
                    "model_version": tr_eval["model_version"],
                    "metrics": tr_eval["metrics"],
                    "category_breakdown": tr_eval["category_breakdown"],
                },
            )
        else:
            unavailable_reason = (
                "Hugging Face Transformer model could not be loaded (e.g. offline or missing weights); "
                "comparison shows VADER vs Hybrid-VADER only."
            )
    else:
        unavailable_reason = "Transformer model is disabled (ENABLE_TRANSFORMER=false)."

    return {
        "transformer_available": transformer_available,
        "unavailable_reason": unavailable_reason,
        "models": models_compared,
    }


def run_custom_text_test(
    text: str,
    model_selection: str = "all",
    expected_label: Optional[str] = None,
) -> list[dict[str, Any]]:
    """Run custom user text against VADER, Transformer, Hybrid, or all available models."""
    cleaned_expected = expected_label.strip().lower() if expected_label and expected_label.strip() else None
    if cleaned_expected and cleaned_expected not in VALID_SENTIMENTS:
        raise ValueError(f"Invalid expected_label '{cleaned_expected}'. Must be one of {VALID_SENTIMENTS}.")

    keys = ["vader", "transformer", "hybrid"] if model_selection == "all" else [model_selection]
    outputs = []
    for k in keys:
        t0 = time.perf_counter()
        pred = _run_model_prediction(text, k)
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        passed = (pred["label"] == cleaned_expected) if cleaned_expected else None
        outputs.append(
            {
                "text": text,
                "model_key": pred["model_key"],
                "model_name": pred["model_name"],
                "model_version": pred["model_version"],
                "expected_label": cleaned_expected,
                "predicted_label": pred["label"],
                "passed": passed,
                "confidence": pred["confidence"],
                "probabilities": pred["probabilities"],
                "aspects": pred["aspects"],
                "explanation": pred["explanation"],
                "inference_time_ms": elapsed_ms,
            }
        )
    return outputs
