# FinSight — Credit Health & Debt Optimization Platform

FinSight is a full-stack local fintech prototype that helps users understand their credit health through transparent rules, analyze active debts, compare **Debt Snowball** and **Debt Avalanche** repayment schedules using month-by-month amortization, run interactive what-if simulations, track personalized action items, and ask profile-grounded educational questions.

> **Disclaimer:** FinSight is an educational prototype using synthetic demo data or user-entered assumptions. It does **not** connect to CIBIL or any credit bureau, does **not** calculate or predict official credit scores, does **not** request sensitive credentials (PAN, Aadhaar, bank logins), and does **not** constitute regulated financial advice.

---

## Features

- **Landing Page (`/`)**: Product overview, hero showcase with Rahul Sharma's synthetic preview card, capabilities grid, 3-step workflow, and transparency disclaimer.
- **Financial Profile Onboarding (`/onboarding`)**: Manage personal cash flow, optional credit score input, enquiries, delayed payments, multiple credit cards, and multiple loans with strict numeric validation. Includes one-click **Load Rahul Sharma Sample** and **Reset Demo Data**.
- **Financial Health Dashboard (`/dashboard`)**: Eight core KPIs (including user-entered score note, credit utilization, total debt, monthly obligations, DTI ratio, repayment capacity, delayed payments, and enquiries), debt distribution donut chart, utilization semicircle gauge with 30% benchmark tick, balance/obligation bar charts, and diagnostic highlights.
- **Credit Health Diagnostic Engine (`/diagnostics`)**: Six transparent, deterministic rules (Credit Utilization, Payment History, Debt-to-Income Ratio, Debt Burden & Capacity, Recent Credit Enquiries, and Interest Rate Burden) with severity filters, priority ranking, rule threshold bases, and recommended actions.
- **Debt Optimization Engine (`/optimizer`)**: Genuine month-by-month **Debt Snowball** (smallest balance first) vs **Debt Avalanche** (highest APR first) simulation with payment rollover, optional upfront lump sum, dual-line balance trajectory chart, account payoff table, and honest infeasible-plan handling (no fake debt-free dates when budgets cannot cover minimums or accrued interest).
- **What-If Financial Simulator (`/simulator`)**: Interactive sliders and numeric controls for base repayment budget, additional monthly repayment, and one-time lump sums with live baseline vs simulated comparisons, surplus warnings, and balance projection area chart.
- **Personalized Action Plan (`/action-plan`)**: Prioritized, checkable recommendations grounded in calculated ₹ savings (where calculable) with SQLite-persisted completion progress.
- **FinSight AI Assistant (`/assistant`)**: Conversational financial education assistant grounded strictly in active profile metrics and repayment calculations. Supports optional LLM integration via environment variables (`OPENAI_API_KEY` or `GEMINI_API_KEY`) and falls back automatically to a deterministic rule-based engine with zero paid APIs required.

---

## Architecture

```text
finsight/
├── backend/
│   ├── main.py                  # FastAPI entrypoint, CORS, startup seeding
│   ├── database.py              # SQLite engine & SQLAlchemy session setup
│   ├── models.py                # ORM models (profiles, cards, loans, progress, chat)
│   ├── schemas.py               # Pydantic v2 validation & response schemas
│   ├── seed_data.py             # Rahul Sharma synthetic demo profile
│   ├── routes/
│   │   ├── helpers.py           # Profile lookup helper
│   │   ├── profile.py           # CRUD + demo load/reset endpoints
│   │   ├── analysis.py          # Credit health diagnostics route
│   │   ├── debt_optimizer.py    # Snowball vs Avalanche comparison routes
│   │   ├── simulator.py         # What-if scenario simulation route
│   │   ├── recommendations.py   # Action plan & checkbox persistence routes
│   │   └── assistant.py         # AI assistant Q&A & history routes
│   ├── services/
│   │   ├── formatting.py        # INR formatting & shared disclaimer
│   │   ├── credit_analyzer.py   # Transparent 6-rule diagnostic engine
│   │   ├── repayment_engine.py  # Month-by-month amortization simulator
│   │   ├── recommendation_engine.py
│   │   └── ai_assistant.py      # Optional LLM + deterministic fallback
│   └── tests/                   # Unit & FastAPI integration tests (pytest)
├── frontend/
│   ├── src/
│   │   ├── api/client.ts        # Typed REST client
│   │   ├── context/ProfileContext.tsx
│   │   ├── types/finsight.ts
│   │   ├── utils/format.ts      # INR/compact/percent/month formatters
│   │   ├── components/          # Layout, Logo, MetricCard, Gauge, Badges
│   │   └── pages/               # Landing, Onboarding, Dashboard, Diagnostics,
│   │                            # Optimizer, Simulator, ActionPlan, Assistant
│   └── vite.config.ts           # Dev server & /api proxy to port 8000
├── .env.example
└── README.md
```

---

## Local Setup & Run Instructions

### Prerequisites
- **Python 3.11+** (tested with Python 3.13)
- **Node.js 18+** and `npm`

### 1. Start the Backend (FastAPI + SQLite)

```bash
cd /Users/shreya/Desktop/finsight
python3 -m venv backend/.venv            # or: uv venv backend/.venv --python 3.13
source backend/.venv/bin/activate
pip install -r backend/requirements.txt
uvicorn backend.main:app --reload --port 8000
```

On first startup, FinSight creates `backend/finsight.db` and automatically seeds **Rahul Sharma's synthetic demo profile**. Interactive OpenAPI docs are available at `http://127.0.0.1:8000/docs`.

### 2. Start the Frontend (React + Vite + Tailwind)

In a separate terminal:

```bash
cd /Users/shreya/Desktop/finsight/frontend
npm install
npm run dev
```

Open `http://127.0.0.1:5173` (Vite proxies `/api` requests directly to `http://127.0.0.1:8000`).

### 3. Optional LLM Configuration

Copy `.env.example` to `.env` in the repository root and set **either**:
- `OPENAI_API_KEY` (plus optional `LLM_MODEL` and `LLM_API_BASE_URL` for any OpenAI-compatible endpoint), **or**
- `GEMINI_API_KEY` (plus optional `GEMINI_MODEL`).

Leave both unset to run with the built-in deterministic rule-based assistant. Never expose API keys in frontend code.

---

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Health check |
| `GET` | `/api/profiles` | List saved financial profiles |
| `GET` | `/api/profiles/demo` | Retrieve Rahul Sharma's demo profile |
| `POST` | `/api/profiles/demo/reset` | Reset demo profile to default values |
| `GET` | `/api/profiles/{id}` | Get a specific profile |
| `POST` | `/api/profiles` | Create a new financial profile |
| `PUT` | `/api/profiles/{id}` | Update an existing profile |
| `DELETE` | `/api/profiles/{id}` | Delete a custom profile |
| `GET` | `/api/analysis?profile_id={id}` | Run credit health diagnostics |
| `GET` / `POST` | `/api/debt-optimizer/compare` | Compare Snowball & Avalanche repayment plans |
| `POST` | `/api/simulator/run` | Compare baseline vs modified what-if scenario |
| `GET` | `/api/recommendations?profile_id={id}` | Generate personalized action plan |
| `PATCH` | `/api/recommendations/{key}` | Toggle action item completion checkbox |
| `GET` | `/api/assistant/history?profile_id={id}` | Retrieve assistant chat history & mode |
| `POST` | `/api/assistant/ask` | Ask a profile-grounded question |
| `DELETE` | `/api/assistant/history?profile_id={id}` | Clear conversation history |

---

## Demo Scenario (Rahul Sharma — Synthetic Data)

| Field | Value |
| --- | --- |
| Monthly Income | ₹60,000 |
| Essential Expenses | ₹25,000 |
| Monthly Debt Repayment Budget | ₹22,000 |
| Credit Score *(user-provided illustrative input)* | 640 |
| Delayed Payments (12m) / Recent Enquiries | 2 / 3 |
| Rewards Credit Card (Demo) | ₹40,000 balance / ₹60,000 limit • 36% APR • ₹2,000 min |
| Personal Loan (Demo) | ₹1,50,000 balance • 14% APR • ₹10,000 EMI • 18 mo |
| Consumer Loan (Demo) | ₹60,000 balance • 12% APR • ₹5,000 EMI • 12 mo |

Calculated baseline comparison at **₹22,000/month**:
- **Debt Snowball:** 13 months | ₹22,250.23 interest | ₹2,72,250.23 total repaid
- **Debt Avalanche:** 13 months | ₹22,144.06 interest | ₹2,72,144.06 total repaid (**₹106.17 saved**)

---

## Testing

Run the automated backend unit and API test suite:

```bash
cd /Users/shreya/Desktop/finsight
backend/.venv/bin/pytest -v
```

Build and typecheck the frontend:

```bash
cd /Users/shreya/Desktop/finsight/frontend
npm run build
```

---

## Deployment

FinSight is pre-configured for one-step cloud deployment without code changes:

- **Render (Recommended Free Persistent Container via `render.yaml` + `Dockerfile`):**
  1. Connect `https://github.com/shrreyyaa/FinSight` in Render → **New → Blueprint**.
  2. Render detects `render.yaml` and builds the multi-stage `Dockerfile` (compiling `frontend/dist` and serving both the React UI and FastAPI + SQLite from one public HTTPS URL).
- **Railway (`Dockerfile`):**
  1. Create a new project from `shrreyyaa/FinSight` on Railway; it builds the `Dockerfile` automatically and binds `$PORT`.
- **Vercel (`vercel.json` + `api/index.py`):**
  1. Import `shrreyyaa/FinSight` in Vercel or run `npx vercel --prod`.
  2. Note: Without an external `DATABASE_URL` (e.g., Postgres), Vercel serverless runs SQLite in ephemeral `/tmp/finsight.db` (Rahul Sharma's demo profile and all calculations work automatically on every cold start, though newly created custom profiles do not persist across separate serverless instances).

---

## Known Limitations

- Prototype uses local SQLite storage with no user authentication / multi-tenant isolation.
- Repayment simulations assume fixed monthly APR compounding (`APR / 12`), constant monthly budgets, and no new card spending, late fees, or prepayment penalties.
- Credit score values are strictly optional user-entered inputs; FinSight does not pull bureau reports or predict future credit scores.
- Optional LLM responses require outbound network access and a user-supplied API key; deterministic fallback works completely offline.
