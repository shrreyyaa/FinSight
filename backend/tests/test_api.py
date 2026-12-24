"""End-to-end API, simulator, recommendations, and assistant tests."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.database import Base, get_db
from backend.main import app
from backend.seed_data import ensure_demo_profile


@pytest.fixture()
def client():
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
        future=True,
    )
    TestingSessionLocal = sessionmaker(bind=test_engine, autoflush=False, autocommit=False, expire_on_commit=False)
    Base.metadata.create_all(bind=test_engine)

    with TestingSessionLocal() as db:
        ensure_demo_profile(db)

    def _override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=test_engine)


def test_health_and_demo_profile_endpoints(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"

    demo = client.get("/api/profiles/demo")
    assert demo.status_code == 200
    body = demo.json()
    assert body["name"] == "Rahul Sharma"
    assert body["is_demo"] is True
    assert len(body["credit_cards"]) == 1
    assert len(body["loans"]) == 2


def test_profile_validation_rejects_invalid_values(client: TestClient):
    bad_payload = {
        "name": "Invalid",
        "monthly_income": -1000,
        "monthly_essential_expenses": 5000,
        "monthly_repayment_budget": 1000,
        "credit_score": 1200,
        "credit_cards": [
            {
                "name": "Bad Card",
                "credit_limit": 0,
                "outstanding_balance": -50,
                "annual_interest_rate": 150,
                "minimum_payment": 100,
            }
        ],
        "loans": [],
    }
    res = client.post("/api/profiles", json=bad_payload)
    assert res.status_code == 422


def test_create_update_delete_custom_profile(client: TestClient):
    payload = {
        "name": "Priya Nair",
        "monthly_income": 90_000,
        "monthly_essential_expenses": 30_000,
        "monthly_repayment_budget": 25_000,
        "credit_score": 760,
        "recent_enquiries": 1,
        "delayed_payments_12m": 0,
        "credit_cards": [
            {
                "name": "Travel Card",
                "credit_limit": 150_000,
                "outstanding_balance": 20_000,
                "annual_interest_rate": 32.0,
                "minimum_payment": 1_500,
            }
        ],
        "loans": [
            {
                "name": "Auto Loan",
                "outstanding_principal": 300_000,
                "annual_interest_rate": 9.5,
                "monthly_emi": 10_000,
                "remaining_tenure_months": 36,
            }
        ],
    }
    created = client.post("/api/profiles", json=payload)
    assert created.status_code == 201
    pid = created.json()["id"]

    updated_payload = {**payload, "monthly_repayment_budget": 30_000}
    updated = client.put(f"/api/profiles/{pid}", json=updated_payload)
    assert updated.status_code == 200
    assert updated.json()["monthly_repayment_budget"] == 30_000

    analysis = client.get(f"/api/analysis?profile_id={pid}")
    assert analysis.status_code == 200
    assert analysis.json()["metrics"]["credit_utilization_pct"] == pytest.approx(13.33, abs=0.01)

    deleted = client.delete(f"/api/profiles/{pid}")
    assert deleted.status_code == 204
    assert client.get(f"/api/profiles/{pid}").status_code == 404


def test_simulator_extra_payment_and_lump_sum(client: TestClient):
    demo_id = client.get("/api/profiles/demo").json()["id"]
    sim_res = client.post(
        "/api/simulator/run",
        json={
            "profile_id": demo_id,
            "strategy": "avalanche",
            "additional_monthly_payment": 5_000,
            "lump_sum_payment": 20_000,
        },
    )
    assert sim_res.status_code == 200
    data = sim_res.json()
    assert data["baseline"]["feasible"] is True
    assert data["simulated"]["feasible"] is True
    assert data["delta"]["interest_saved"] > 0
    assert data["delta"]["months_saved"] > 0
    assert data["simulated"]["total_interest_paid"] < data["baseline"]["total_interest_paid"]
    assert data["delta"]["effective_monthly_budget"] == 27_000.0
    assert data["delta"]["exceeds_monthly_surplus"] is False


def test_simulator_flags_infeasible_budget(client: TestClient):
    demo_id = client.get("/api/profiles/demo").json()["id"]
    sim_res = client.post(
        "/api/simulator/run",
        json={
            "profile_id": demo_id,
            "strategy": "snowball",
            "monthly_budget": 10_000,
            "additional_monthly_payment": 0,
            "lump_sum_payment": 0,
        },
    )
    assert sim_res.status_code == 200
    data = sim_res.json()
    assert data["simulated"]["feasible"] is False
    assert data["simulated"]["months_to_debt_free"] is None


def test_recommendations_toggle_persistence(client: TestClient):
    demo_id = client.get("/api/profiles/demo").json()["id"]
    recs = client.get(f"/api/recommendations?profile_id={demo_id}")
    assert recs.status_code == 200
    body = recs.json()
    assert body["total_count"] >= 5
    first_key = body["recommendations"][0]["key"]
    assert body["completed_count"] == 0

    toggled = client.patch(
        f"/api/recommendations/{first_key}",
        json={"profile_id": demo_id, "is_completed": True},
    )
    assert toggled.status_code == 200
    assert toggled.json()["completed_count"] == 1
    assert any(
        r["key"] == first_key and r["is_completed"] for r in toggled.json()["recommendations"]
    )


def test_assistant_deterministic_fallback_uses_real_numbers(client: TestClient, monkeypatch):
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)

    demo_id = client.get("/api/profiles/demo").json()["id"]
    resp = client.post(
        "/api/assistant/ask",
        json={
            "profile_id": demo_id,
            "question": "Compare Debt Snowball vs Debt Avalanche for me",
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["source"] == "deterministic"
    assert "Debt Avalanche" in data["answer"]
    assert "Debt Snowball" in data["answer"]

    extra_resp = client.post(
        "/api/assistant/ask",
        json={
            "profile_id": demo_id,
            "question": "What happens if I add ₹4,000 more per month?",
        },
    )
    assert extra_resp.status_code == 200
    assert "₹4,000" in extra_resp.json()["answer"]

    history = client.get(f"/api/assistant/history?profile_id={demo_id}")
    assert history.status_code == 200
    assert len(history.json()["messages"]) == 4

    cleared = client.delete(f"/api/assistant/history?profile_id={demo_id}")
    assert cleared.status_code == 204
    assert len(client.get(f"/api/assistant/history?profile_id={demo_id}").json()["messages"]) == 0
