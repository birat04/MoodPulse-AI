from datetime import datetime
from typing import Any, Optional
from pydantic import BaseModel, EmailStr, Field


class UserRegister(BaseModel):
    email: EmailStr
    name: str = Field(..., min_length=2, max_length=120)
    password: str = Field(..., min_length=6, max_length=128)


class UserLogin(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class UserResponse(BaseModel):
    id: int
    email: str
    name: str
    created_at: datetime

    model_config = {"from_attributes": True}


class SentimentAnalyzeRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=5000)
    use_transformer: bool = True


class AspectItem(BaseModel):
    aspect: str
    label: str
    score: float
    clause: str


class ModelPrediction(BaseModel):
    model_name: str
    label: str
    scores: dict[str, Any]
    confidence: float


class SentimentAnalyzeResponse(BaseModel):
    normalized_text: str
    label: str
    model_name: str
    confidence: float
    scores: dict[str, Any]
    aspects: list[AspectItem]
    keywords: list[dict[str, Any]]
    vader: ModelPrediction
    transformer: ModelPrediction


class AnalysisSummary(BaseModel):
    id: int
    title: str
    status: str
    is_demo: bool
    total_posts: int
    processed_posts: int
    error_message: Optional[str] = None
    created_at: datetime
    overall_score: float = 50.0
    positive_pct: float = 0.0
    negative_pct: float = 0.0
    neutral_pct: float = 0.0
    mixed_pct: float = 0.0
