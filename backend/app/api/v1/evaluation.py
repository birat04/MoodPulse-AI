import csv
import io
import json
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.database import get_db
from app.db.models import CustomEvaluationTest, EvaluationRun, User
from app.ml.evaluation_service import (
    compare_models,
    load_test_cases,
    run_custom_text_test,
    run_evaluation,
)

router = APIRouter(prefix="/evaluation", tags=["Model Evaluation"])


def _sanitize_csv_cell(value: object) -> str:
    if value is None:
        return ""
    s = str(value)
    if s and s[0] in ("=", "+", "-", "@", "\t", "\r"):
        return "'" + s
    return s


class RunEvaluationRequest(BaseModel):
    model_key: Literal["vader", "transformer", "hybrid"] = "hybrid"
    dataset_filter: Literal["all", "hard", "core"] = "all"
    category: Optional[str] = None


class CustomTestRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=5000)
    model_selection: Literal["vader", "transformer", "hybrid", "all"] = "all"
    expected_label: Optional[Literal["positive", "negative", "neutral", "mixed"]] = None


def _get_latest_or_by_id(db: Session, user_id: int, run_id: Optional[int]) -> Optional[EvaluationRun]:
    query = db.query(EvaluationRun).filter(EvaluationRun.user_id == user_id)
    if run_id is not None:
        return query.filter(EvaluationRun.id == run_id).first()
    return query.order_by(EvaluationRun.created_at.desc()).first()


def _serialize_run(run: EvaluationRun) -> dict:
    return {
        "id": run.id,
        "model_key": run.model_key,
        "model_name": run.model_name,
        "model_version": run.model_version,
        "dataset_version": run.dataset_version,
        "dataset_filter": run.dataset_filter,
        "total_cases": run.total_cases,
        "passed_cases": run.passed_cases,
        "failed_cases": run.failed_cases,
        "unsupported_cases": run.unsupported_cases,
        "metrics": run.metrics,
        "confusion_matrix": run.confusion_matrix,
        "category_breakdown": run.category_breakdown,
        "results": run.results,
        "created_at": run.created_at,
    }


@router.get("/test-cases")
def list_test_cases(
    dataset_filter: Literal["all", "hard", "core"] = Query(default="all"),
    category: Optional[str] = Query(default=None),
    _current_user: User = Depends(get_current_user),
):
    dataset_version, cases = load_test_cases(dataset_filter=dataset_filter, category=category)
    categories = sorted({c["category"] for c in cases})
    return {
        "dataset_version": dataset_version,
        "total_cases": len(cases),
        "categories": categories,
        "cases": cases,
    }


@router.post("/run", status_code=status.HTTP_201_CREATED)
def trigger_evaluation_run(
    payload: RunEvaluationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ev = run_evaluation(
        model_key=payload.model_key,
        dataset_filter=payload.dataset_filter,
        category=payload.category,
    )
    m = ev["metrics"]
    run = EvaluationRun(
        user_id=current_user.id,
        model_key=ev["model_key"],
        model_name=ev["model_name"],
        model_version=ev["model_version"],
        dataset_version=ev["dataset_version"],
        dataset_filter=ev["dataset_filter"],
        total_cases=m["total_cases"],
        passed_cases=m["passed"],
        failed_cases=m["failed"],
        unsupported_cases=m["unsupported"],
        metrics=m,
        confusion_matrix=ev["confusion_matrix"],
        category_breakdown=ev["category_breakdown"],
        results=ev["results"],
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return _serialize_run(run)


@router.get("/results")
def get_evaluation_results(
    run_id: Optional[int] = Query(default=None),
    status_filter: Optional[Literal["passed", "failed", "unsupported"]] = Query(default=None),
    category: Optional[str] = Query(default=None),
    expected: Optional[str] = Query(default=None),
    predicted: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    runs = (
        db.query(EvaluationRun)
        .filter(EvaluationRun.user_id == current_user.id)
        .order_by(EvaluationRun.created_at.desc())
        .limit(10)
        .all()
    )
    selected = _get_latest_or_by_id(db, current_user.id, run_id)
    if not selected:
        return {"run": None, "history": []}

    filtered_results = list(selected.results)
    if status_filter:
        filtered_results = [r for r in filtered_results if r.get("status") == status_filter]
    if category:
        filtered_results = [r for r in filtered_results if r.get("category") == category]
    if expected:
        filtered_results = [r for r in filtered_results if r.get("expected") == expected]
    if predicted:
        filtered_results = [r for r in filtered_results if r.get("predicted") == predicted]
    if search and search.strip():
        q = search.strip().lower()
        filtered_results = [
            r
            for r in filtered_results
            if q in str(r.get("text", "")).lower() or q in str(r.get("id", "")).lower()
        ]

    payload = _serialize_run(selected)
    payload["results"] = filtered_results
    return {
        "run": payload,
        "history": [
            {
                "id": r.id,
                "model_key": r.model_key,
                "model_name": r.model_name,
                "dataset_filter": r.dataset_filter,
                "pass_rate": r.metrics.get("pass_rate", 0.0),
                "f1_macro": r.metrics.get("f1_macro", 0.0),
                "created_at": r.created_at,
            }
            for r in runs
        ],
    }


@router.get("/metrics")
def get_evaluation_metrics(
    run_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = _get_latest_or_by_id(db, current_user.id, run_id)
    if not run:
        return {"run_id": None, "metrics": None, "category_breakdown": []}
    return {
        "run_id": run.id,
        "model_name": run.model_name,
        "model_version": run.model_version,
        "dataset_version": run.dataset_version,
        "created_at": run.created_at,
        "metrics": run.metrics,
        "category_breakdown": run.category_breakdown,
    }


@router.get("/confusion-matrix")
def get_confusion_matrix(
    run_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = _get_latest_or_by_id(db, current_user.id, run_id)
    if not run:
        return {"run_id": None, "confusion_matrix": None}
    return {
        "run_id": run.id,
        "model_name": run.model_name,
        "confusion_matrix": run.confusion_matrix,
    }


@router.get("/compare")
def get_model_comparison(
    dataset_filter: Literal["all", "hard", "core"] = Query(default="all"),
    _current_user: User = Depends(get_current_user),
):
    return compare_models(dataset_filter=dataset_filter)


@router.post("/custom-test", status_code=status.HTTP_201_CREATED)
def create_custom_test(
    payload: CustomTestRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    try:
        results = run_custom_text_test(
            text=payload.text.strip(),
            model_selection=payload.model_selection,
            expected_label=payload.expected_label,
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    saved = []
    for item in results:
        row = CustomEvaluationTest(
            user_id=current_user.id,
            text=item["text"],
            model_key=item["model_key"],
            model_name=item["model_name"],
            model_version=item["model_version"],
            expected_label=item["expected_label"],
            predicted_label=item["predicted_label"],
            passed=item["passed"],
            confidence=item["confidence"],
            probabilities=item["probabilities"],
            aspects=item["aspects"],
            inference_time_ms=item["inference_time_ms"],
        )
        db.add(row)
        db.flush()
        saved.append({**item, "id": row.id, "created_at": row.created_at})

    db.commit()
    return {"items": saved}


@router.get("/custom-test")
def list_custom_tests(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(CustomEvaluationTest)
        .filter(CustomEvaluationTest.user_id == current_user.id)
        .order_by(CustomEvaluationTest.created_at.desc())
        .limit(20)
        .all()
    )
    return {
        "items": [
            {
                "id": r.id,
                "text": r.text,
                "model_key": r.model_key,
                "model_name": r.model_name,
                "model_version": r.model_version,
                "expected_label": r.expected_label,
                "predicted_label": r.predicted_label,
                "passed": r.passed,
                "confidence": r.confidence,
                "probabilities": r.probabilities,
                "aspects": r.aspects or [],
                "inference_time_ms": r.inference_time_ms,
                "created_at": r.created_at,
            }
            for r in rows
        ]
    }


@router.get("/export")
def export_evaluation(
    format: Literal["csv", "json", "summary_json"] = Query(default="csv"),
    run_id: Optional[int] = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    run = _get_latest_or_by_id(db, current_user.id, run_id)
    if not run:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No evaluation run found to export.",
        )

    if format == "summary_json":
        summary = {
            "model_name": run.model_name,
            "model_version": run.model_version,
            "evaluation_date": run.created_at.isoformat(),
            "test_dataset_version": run.dataset_version,
            "dataset_filter": run.dataset_filter,
            "total_cases": run.total_cases,
            "metrics": run.metrics,
            "confusion_matrix": run.confusion_matrix,
            "category_breakdown": run.category_breakdown,
        }
        return JSONResponse(
            content=summary,
            headers={
                "Content-Disposition": f'attachment; filename="moodpulse_eval_summary_{run.id}.json"'
            },
        )

    if format == "json":
        full_doc = {
            "model_name": run.model_name,
            "model_version": run.model_version,
            "evaluation_date": run.created_at.isoformat(),
            "test_dataset_version": run.dataset_version,
            "dataset_filter": run.dataset_filter,
            "total_cases": run.total_cases,
            "metrics": run.metrics,
            "confusion_matrix": run.confusion_matrix,
            "category_breakdown": run.category_breakdown,
            "results": run.results,
        }
        return StreamingResponse(
            iter([json.dumps(full_doc, indent=2)]),
            media_type="application/json",
            headers={
                "Content-Disposition": f'attachment; filename="moodpulse_eval_results_{run.id}.json"'
            },
        )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "id",
            "category",
            "difficulty",
            "text",
            "expected",
            "predicted",
            "status",
            "confidence",
            "execution_time_ms",
            "model_name",
            "model_version",
            "evaluation_date",
            "test_dataset_version",
        ]
    )
    for r in run.results:
        writer.writerow(
            [
                _sanitize_csv_cell(r.get("id")),
                _sanitize_csv_cell(r.get("category")),
                _sanitize_csv_cell(r.get("difficulty")),
                _sanitize_csv_cell(r.get("text")),
                _sanitize_csv_cell(r.get("expected")),
                _sanitize_csv_cell(r.get("predicted")),
                _sanitize_csv_cell(r.get("status")),
                r.get("confidence", 0.0),
                r.get("execution_time_ms", 0.0),
                _sanitize_csv_cell(run.model_name),
                _sanitize_csv_cell(run.model_version),
                run.created_at.isoformat(),
                _sanitize_csv_cell(run.dataset_version),
            ]
        )
    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="moodpulse_eval_results_{run.id}.csv"'
        },
    )
