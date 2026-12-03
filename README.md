<div align="center">
  <img src="frontend/public/favicon.png" alt="VeriTrace-X" width="320" />
  <h3>Trust Every Transaction. Explain Every Risk.</h3>
  <p>An Explainable-AI framework for blockchain-based fraud detection in supply-chain traceability.</p>

![CI](https://github.com/Darshanparmarr/VeriTrace-X/actions/workflows/ci.yml/badge.svg)

</div>

---

> **Research context, not a production claim.** VeriTrace-X is built around the research concept
> _"An Explainable AI Framework for Blockchain-Based Fraud Detection in Supply Chain Traceability."_
> The DataCo Smart Supply Chain dataset (~180,519 order-line records, ~2.25% suspected-fraud rate) is used
> as **research context**. The system carefully distinguishes **suspected fraud**, **model predictions**, and
> **human-confirmed fraud**, and never represents an uncalibrated model probability as a confirmed probability of fraud.

## What it does

| Capability                  | Description                                                                                                                            |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Fraud detection**         | ML risk scoring of supply-chain transactions (Logistic Regression / Random Forest / XGBoost, selected on measured validation metrics). |
| **Explainable AI**          | Plain-English explanations backed by SHAP (and optional LIME) feature contributions.                                                   |
| **Blockchain traceability** | Tamper-evident audit trail. Dev mode uses a local hash-chain (clearly labelled _not on-chain_); production targets Hyperledger Fabric. |
| **Human review**            | Case workflow with role-based decisions, notes, escalation, and preserved history — a model prediction never auto-confirms fraud.      |

## Tech stack

**Frontend** — React + Vite · Tailwind CSS · lightweight shadcn-style primitives · Lucide icons · Motion · GSAP · Recharts · React Router · React Hook Form + Zod
**Backend** — FastAPI · Pydantic · SQLAlchemy + Alembic · Pandas/NumPy · scikit-learn + XGBoost · SHAP + LIME
**Data** — PostgreSQL (prod) / SQLite (zero-setup dev)
**Blockchain** — Hyperledger Fabric (prod) / local hash-chain (dev)

## Repository layout

```
frontend/   React + Vite SPA (design system, pages, features)
backend/    FastAPI app (api, core, models, schemas, services, ml, blockchain, workers)
ml/         Reproducible training & evaluation pipeline + artifacts
blockchain/ Fabric network, chaincode, scripts
docs/       architecture · setup · api · model-evaluation · deployment · security
```

## Quick start (local dev)

```bash
# 1. Frontend
cd frontend
npm install
npm run dev          # http://localhost:5173

# 2. Backend  (separate terminal — added in Phase 2)
cd backend
python -m venv .venv && . .venv/Scripts/activate   # Windows
pip install -r requirements.txt
uvicorn app.main:app --reload                       # http://localhost:8000
```

### One-command full stack (Docker)

```bash
docker compose up --build        # frontend :8080 · backend :8000/docs
docker compose exec backend python scripts/seed_demo.py   # optional demo data
```

The backend image bakes a **synthetic-data** model so predictions work immediately (clearly labelled).

### Demo account (after seeding)

`demo@veritrace.x` / `demo-analyst-123` — or just register your own at `/register`.

See [`docs/setup.md`](docs/setup.md) for full setup, [`docs/model-evaluation.md`](docs/model-evaluation.md) for the ML
methodology, and [`docs/deployment.md`](docs/deployment.md) for Docker + free-tier (Vercel/Render) deployment.

## Build status

This project is built in phases. See the progress notes at the top of each phase in the docs.

- [x] **Phase 1** — Scaffold, Clean Amber design system, navigation, reusable components, landing page.
- [x] **Phase 2** — FastAPI backend, 11-table schema + Alembic migration, JWT auth (register/login/me),
      dataset upload with real validation (required columns, duplicates, type checks, mapping suggestions,
      safe parsing), sample template/example downloads, dashboard summary; frontend auth flow + protected
      routes + live upload UI. 24 backend + frontend tests passing.
- [x] **Phase 3** — Reproducible ML pipeline (LogReg/RandomForest/XGBoost, PR-AUC selection,
      leakage checks, class-imbalance handling) trained on the real DataCo dataset (ROC-AUC 0.89);
      prediction API, analysis jobs, SHAP global + per-transaction local explanations; Explainable AI
      page wired to the live model card. See [`docs/model-evaluation.md`](docs/model-evaluation.md).
- [x] **Phase 4** — Dashboard, transactions table, and VX transaction detail/investigation page all
      wired to live data; human review workflow (record decision, required reasons to escalate/confirm,
      preserved history, dashboard activity feed). Real SHAP explanations on the details page.
- [x] **Phase 5** — Supply-chain traceability page (real order journey, related orders, audit
      events); tamper-evident **dev-mode hash-chain** audit trail with live verification
      (Verified / Failed / Unavailable) — honestly _not_ a public blockchain — plus the Hyperledger
      Fabric production path (chaincode sketch, scripts, adapter seam). See [`blockchain/README.md`](blockchain/README.md).
- [x] **Phase 6** — Reports (fraud-risk/review/model summaries + formula-injection-safe CSV exports)
      and Settings (configurable persisted risk thresholds, profile, model config) wired to real data;
      security hardening (rate limiting, security headers, role checks); performance indexes; 36 backend
      tests + 7 frontend tests; Playwright e2e scaffolding.
- [x] **Phase 7** — Dockerfiles (backend + frontend) + `docker-compose.yml` (Postgres + both tiers),
      GitHub Actions CI, Vercel + Render deploy configs, demo-seed script, and finalized docs.

## License

MIT (code). Dataset and any third-party assets retain their original licenses — verify before redistribution.
