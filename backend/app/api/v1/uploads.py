import csv
import io
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import get_current_user
from app.db.database import get_db
from app.db.models import Analysis, User
from app.services.analysis_processor import run_csv_background_job

router = APIRouter(prefix="/uploads", tags=["Uploads"])


def _parse_date(raw: Optional[str]) -> Optional[datetime]:
    if not raw or not raw.strip():
        return None
    val = raw.strip()
    for fmt in (
        "%Y-%m-%d",
        "%Y-%m-%d %H:%M:%S",
        "%Y-%m-%dT%H:%M:%S",
        "%m/%d/%Y",
        "%d/%m/%Y",
    ):
        try:
            dt = datetime.strptime(val, fmt)
            return dt.replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    try:
        dt = datetime.fromisoformat(val.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def parse_csv_bytes(
    content: bytes,
    text_column: str,
    date_column: Optional[str] = None,
    source_column: Optional[str] = None,
    brand_column: Optional[str] = None,
    author_column: Optional[str] = None,
) -> tuple[list[dict], int]:
    """Parse CSV bytes using mapped columns; returns (valid_rows, skipped_count)."""
    try:
        decoded = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        try:
            decoded = content.decode("latin-1")
        except UnicodeDecodeError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Unable to decode CSV file. Please upload UTF-8 encoded CSV.",
            ) from exc

    reader = csv.DictReader(io.StringIO(decoded))
    if not reader.fieldnames or text_column not in reader.fieldnames:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Required text column '{text_column}' was not found in CSV headers.",
        )

    rows = []
    skipped = 0
    for raw_row in reader:
        text_val = (raw_row.get(text_column) or "").strip()
        if not text_val:
            skipped += 1
            continue

        rows.append(
            {
                "text": text_val,
                "published_at": _parse_date(raw_row.get(date_column)) if date_column else None,
                "source": (raw_row.get(source_column) or "").strip() or None if source_column else None,
                "brand": (raw_row.get(brand_column) or "").strip() or None if brand_column else None,
                "author": (raw_row.get(author_column) or "").strip() or None if author_column else None,
            }
        )

    return rows, skipped


@router.post("/csv", status_code=status.HTTP_202_ACCEPTED)
async def upload_csv(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    title: str = Form(default="CSV Import"),
    text_column: str = Form(...),
    date_column: Optional[str] = Form(default=None),
    source_column: Optional[str] = Form(default=None),
    brand_column: Optional[str] = Form(default=None),
    author_column: Optional[str] = Form(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    filename = (file.filename or "").lower()
    if not filename.endswith(".csv"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only .csv files are supported.",
        )

    content = await file.read()
    if len(content) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded CSV file is empty.",
        )
    if len(content) > settings.MAX_CSV_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="CSV file exceeds maximum allowed size of 5 MB.",
        )

    rows, skipped = parse_csv_bytes(
        content=content,
        text_column=text_column.strip(),
        date_column=date_column.strip() if date_column and date_column.strip() else None,
        source_column=source_column.strip() if source_column and source_column.strip() else None,
        brand_column=brand_column.strip() if brand_column and brand_column.strip() else None,
        author_column=author_column.strip() if author_column and author_column.strip() else None,
    )

    if not rows:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No valid non-empty rows found in the selected text column.",
        )

    analysis = Analysis(
        user_id=current_user.id,
        title=title.strip() or (file.filename or "CSV Import"),
        status="Pending",
        is_demo=False,
        total_posts=len(rows),
        processed_posts=0,
    )
    db.add(analysis)
    db.commit()
    db.refresh(analysis)

    background_tasks.add_task(run_csv_background_job, analysis.id, rows)

    return {
        "analysis_id": analysis.id,
        "status": analysis.status,
        "total_posts": len(rows),
        "skipped_rows": skipped,
    }


@router.get("/{analysis_id}/status")
def get_upload_status(
    analysis_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    analysis = (
        db.query(Analysis)
        .filter(Analysis.id == analysis_id, Analysis.user_id == current_user.id)
        .first()
    )
    if not analysis:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Analysis not found.",
        )
    return {
        "id": analysis.id,
        "title": analysis.title,
        "status": analysis.status,
        "total_posts": analysis.total_posts,
        "processed_posts": analysis.processed_posts,
        "error_message": analysis.error_message,
    }
