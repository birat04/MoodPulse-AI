from fastapi import APIRouter, Depends

from app.core.security import get_current_user
from app.db.models import User
from app.nlp.keywords import extract_keywords_with_sentiment
from app.nlp.sentiment import analyze_text_full, get_model_status
from app.schemas import SentimentAnalyzeRequest, SentimentAnalyzeResponse

router = APIRouter(prefix="/sentiment", tags=["Sentiment"])


@router.post("/analyze", response_model=SentimentAnalyzeResponse)
def analyze_single_text(
    payload: SentimentAnalyzeRequest,
    _current_user: User = Depends(get_current_user),
):
    result = analyze_text_full(payload.text, use_transformer=payload.use_transformer)
    keywords = extract_keywords_with_sentiment(
        [(result["normalized_text"], result["label"])],
        max_keywords=10,
    )
    return {
        **result,
        "keywords": keywords,
    }


@router.get("/models")
def list_models(_current_user: User = Depends(get_current_user)):
    return get_model_status()
