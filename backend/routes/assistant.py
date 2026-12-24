"""FinSight AI educational assistant routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import AssistantMessage
from ..schemas import (
    AssistantAskRequest,
    AssistantAskResponse,
    AssistantHistoryResponse,
    AssistantMessageOut,
)
from ..services.ai_assistant import SUGGESTED_QUESTIONS, answer_question, get_llm_status
from ..services.formatting import FINANCIAL_DISCLAIMER
from .helpers import resolve_profile

router = APIRouter(prefix="/api/assistant", tags=["assistant"])


@router.get("/history", response_model=AssistantHistoryResponse)
def get_history(
    profile_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> AssistantHistoryResponse:
    """Return saved assistant conversation history and LLM mode status."""
    profile = resolve_profile(db, profile_id)
    mode, provider_label = get_llm_status()
    messages = (
        db.query(AssistantMessage)
        .filter(AssistantMessage.profile_id == profile.id)
        .order_by(AssistantMessage.id.asc())
        .all()
    )
    return AssistantHistoryResponse(
        profile_id=profile.id,
        mode=mode,  # type: ignore[arg-type]
        provider_label=provider_label,
        messages=[AssistantMessageOut.model_validate(m) for m in messages],
        suggested_questions=SUGGESTED_QUESTIONS,
        disclaimer=FINANCIAL_DISCLAIMER,
    )


@router.post("/ask", response_model=AssistantAskResponse)
def ask_assistant(
    payload: AssistantAskRequest,
    db: Session = Depends(get_db),
) -> AssistantAskResponse:
    """Answer a financial education question using the user's real profile context."""
    profile = resolve_profile(db, payload.profile_id)
    answer_text, source, provider_label = answer_question(profile, payload.question)

    user_msg = AssistantMessage(
        profile_id=profile.id,
        role="user",
        content=payload.question,
        source="user",
    )
    assistant_msg = AssistantMessage(
        profile_id=profile.id,
        role="assistant",
        content=answer_text,
        source=source,
    )
    db.add(user_msg)
    db.add(assistant_msg)
    db.commit()
    db.refresh(user_msg)
    db.refresh(assistant_msg)

    return AssistantAskResponse(
        profile_id=profile.id,
        question=payload.question,
        answer=answer_text,
        source=source,  # type: ignore[arg-type]
        provider_label=provider_label,
        suggested_questions=SUGGESTED_QUESTIONS,
        disclaimer=FINANCIAL_DISCLAIMER,
        user_message_id=user_msg.id,
        assistant_message_id=assistant_msg.id,
    )


@router.delete("/history", status_code=204)
def clear_history(
    profile_id: int | None = Query(default=None),
    db: Session = Depends(get_db),
) -> Response:
    """Clear assistant conversation history for a profile."""
    profile = resolve_profile(db, profile_id)
    db.query(AssistantMessage).filter(AssistantMessage.profile_id == profile.id).delete()
    db.commit()
    return Response(status_code=204)
