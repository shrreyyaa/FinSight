"""SQLAlchemy ORM models for FinSight."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class FinancialProfile(Base):
    """A user's financial profile (synthetic demo or user-entered)."""

    __tablename__ = "financial_profiles"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    monthly_income: Mapped[float] = mapped_column(Float, nullable=False)
    monthly_essential_expenses: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    monthly_repayment_budget: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    credit_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    recent_enquiries: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    delayed_payments_12m: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )

    credit_cards: Mapped[list[CreditCard]] = relationship(
        "CreditCard",
        back_populates="profile",
        cascade="all, delete-orphan",
        order_by="CreditCard.id",
    )
    loans: Mapped[list[Loan]] = relationship(
        "Loan",
        back_populates="profile",
        cascade="all, delete-orphan",
        order_by="Loan.id",
    )
    recommendation_progress: Mapped[list[RecommendationProgress]] = relationship(
        "RecommendationProgress",
        back_populates="profile",
        cascade="all, delete-orphan",
    )
    assistant_messages: Mapped[list[AssistantMessage]] = relationship(
        "AssistantMessage",
        back_populates="profile",
        cascade="all, delete-orphan",
        order_by="AssistantMessage.id",
    )


class CreditCard(Base):
    """Credit card debt account linked to a financial profile."""

    __tablename__ = "credit_cards"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    profile_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("financial_profiles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    credit_limit: Mapped[float] = mapped_column(Float, nullable=False)
    outstanding_balance: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    annual_interest_rate: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    minimum_payment: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)

    profile: Mapped[FinancialProfile] = relationship("FinancialProfile", back_populates="credit_cards")


class Loan(Base):
    """Installment loan account linked to a financial profile."""

    __tablename__ = "loans"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    profile_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("financial_profiles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    outstanding_principal: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    annual_interest_rate: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    monthly_emi: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    remaining_tenure_months: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    profile: Mapped[FinancialProfile] = relationship("FinancialProfile", back_populates="loans")


class RecommendationProgress(Base):
    """Tracks completion checkboxes for personalized action plan items."""

    __tablename__ = "recommendation_progress"
    __table_args__ = (
        UniqueConstraint("profile_id", "recommendation_key", name="uq_profile_rec_key"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    profile_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("financial_profiles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    recommendation_key: Mapped[str] = mapped_column(String(120), nullable=False)
    is_completed: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=_utcnow, onupdate=_utcnow, nullable=False
    )

    profile: Mapped[FinancialProfile] = relationship(
        "FinancialProfile", back_populates="recommendation_progress"
    )


class AssistantMessage(Base):
    """Conversation log for the FinSight educational assistant."""

    __tablename__ = "assistant_messages"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    profile_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("financial_profiles.id", ondelete="CASCADE"), nullable=False, index=True
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)
    content: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(String(30), nullable=False, default="deterministic")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, nullable=False)

    profile: Mapped[FinancialProfile] = relationship(
        "FinancialProfile", back_populates="assistant_messages"
    )
