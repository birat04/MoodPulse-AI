import json
from unittest.mock import patch

import pytest

from app.ml.evaluation_service import (
    calculate_metrics,
    evaluate_single_case,
    generate_confusion_matrix,
    load_test_cases,
    run_evaluation,
    validate_test_case,
)


def test_load_test_cases_has_at_least_50_cases():
    version, cases = load_test_cases()
    assert version == "1.0.0"
    assert len(cases) >= 50
    categories = {c["category"] for c in cases}
    for required_cat in (
        "basic_positive",
        "basic_negative",
        "neutral",
        "mixed",
        "negation",
        "sarcasm",
        "emoji",
        "slang",
        "ambiguous",
        "aspect",
        "spelling",
        "long_form",
        "false_positive",
    ):
        assert required_cat in categories


def test_validate_test_case_rejects_missing_fields_invalid_labels_and_empty_text():
    with pytest.raises(ValueError, match="missing required field"):
        validate_test_case({"id": "T1", "text": "hello"})

    with pytest.raises(ValueError, match="empty text"):
        validate_test_case(
            {
                "id": "T2",
                "text": "   ",
                "expected_sentiment": "positive",
                "category": "basic_positive",
                "difficulty": "easy",
                "description": "Empty",
            }
        )

    with pytest.raises(ValueError, match="invalid expected_sentiment"):
        validate_test_case(
            {
                "id": "T3",
                "text": "Great!",
                "expected_sentiment": "ecstatic",
                "category": "basic_positive",
                "difficulty": "easy",
                "description": "Invalid label",
            }
        )


def test_calculate_metrics_with_known_predictions():
    # Actual:    positive, positive, negative, neutral
    # Predicted: positive, negative, negative, neutral
    results = [
        {"expected": "positive", "predicted": "positive", "passed": True, "status": "passed", "execution_time_ms": 10.0},
        {"expected": "positive", "predicted": "negative", "passed": False, "status": "failed", "execution_time_ms": 20.0},
        {"expected": "negative", "predicted": "negative", "passed": True, "status": "passed", "execution_time_ms": 30.0},
        {"expected": "neutral", "predicted": "neutral", "passed": True, "status": "passed", "execution_time_ms": 40.0},
    ]
    m = calculate_metrics(results)
    assert m["total_cases"] == 4
    assert m["passed"] == 3
    assert m["failed"] == 1
    assert m["pass_rate"] == 75.0
    assert m["accuracy"] == 0.75
    assert m["avg_inference_time_ms"] == 25.0
    # Macro F1 = ((2/3) + (2/3) + 1.0) / 3 = 7/9 = 0.7778
    assert m["f1_macro"] == pytest.approx(0.7778, abs=1e-4)

    cm = generate_confusion_matrix(results)
    idx = {lbl: i for i, lbl in enumerate(cm["labels"])}
    assert cm["matrix"][idx["positive"]][idx["positive"]] == 1
    assert cm["matrix"][idx["positive"]][idx["negative"]] == 1
    assert cm["matrix"][idx["negative"]][idx["negative"]] == 1
    assert cm["matrix"][idx["neutral"]][idx["neutral"]] == 1


def test_evaluate_single_case_handles_model_error_and_fallback():
    case = {
        "id": "TC_ERR",
        "text": "Great phone!",
        "expected_sentiment": "positive",
        "category": "basic_positive",
        "difficulty": "easy",
        "description": "Error handling test",
    }
    with patch("app.ml.evaluation_service._run_model_prediction", side_effect=RuntimeError("boom")):
        res = evaluate_single_case(case, model_key="vader")
        assert res["status"] == "failed"
        assert res["passed"] is False
        assert res["error"] == "boom"

    # With ENABLE_TRANSFORMER=false in conftest, transformer mode falls back to VADER cleanly
    fallback_res = evaluate_single_case(case, model_key="transformer")
    assert "fallback" in fallback_res["model_name"].lower()
    assert fallback_res["predicted"] == "positive"


def test_run_evaluation_produces_real_results():
    ev = run_evaluation(model_key="hybrid", dataset_filter="core")
    assert ev["metrics"]["total_cases"] >= 20
    assert len(ev["results"]) == ev["metrics"]["total_cases"]
    assert ev["confusion_matrix"]["labels"] == ["positive", "negative", "neutral", "mixed"]


def test_evaluation_api_auth_custom_test_and_exports(client):
    # Unauthenticated requests must be rejected
    assert client.get("/api/v1/evaluation/test-cases").status_code == 401
    assert client.post("/api/v1/evaluation/run", json={"model_key": "vader"}).status_code == 401
    assert client.get("/api/v1/evaluation/results").status_code == 401

    # Register & authenticate
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": "eval@example.com", "name": "Evaluator", "password": "password123"},
    )
    assert reg.status_code == 201

    # Run evaluation
    run_res = client.post(
        "/api/v1/evaluation/run",
        json={"model_key": "hybrid", "dataset_filter": "core"},
    )
    assert run_res.status_code == 201
    run_id = run_res.json()["id"]
    assert run_res.json()["metrics"]["total_cases"] >= 20

    # Metrics & Confusion Matrix endpoints
    assert client.get(f"/api/v1/evaluation/metrics?run_id={run_id}").status_code == 200
    assert client.get(f"/api/v1/evaluation/confusion-matrix?run_id={run_id}").status_code == 200

    # Custom test
    ct = client.post(
        "/api/v1/evaluation/custom-test",
        json={
            "text": "I love this camera!",
            "model_selection": "vader",
            "expected_label": "positive",
        },
    )
    assert ct.status_code == 201
    item = ct.json()["items"][0]
    assert item["predicted_label"] == "positive"
    assert item["passed"] is True

    # CSV, JSON, and Summary JSON exports
    csv_exp = client.get(f"/api/v1/evaluation/export?format=csv&run_id={run_id}")
    assert csv_exp.status_code == 200
    assert "text/csv" in csv_exp.headers["content-type"]
    assert "model_version" in csv_exp.text

    json_exp = client.get(f"/api/v1/evaluation/export?format=json&run_id={run_id}")
    assert json_exp.status_code == 200
    parsed_json = json.loads(json_exp.text)
    assert "results" in parsed_json and "metrics" in parsed_json

    sum_exp = client.get(f"/api/v1/evaluation/export?format=summary_json&run_id={run_id}")
    assert sum_exp.status_code == 200
    assert "metrics" in sum_exp.json()
