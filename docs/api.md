# API

Base prefix: `/api/v1`. OpenAPI docs served at `/docs` (Swagger) and `/redoc`.
Auth: JWT bearer tokens (`Authorization: Bearer <token>`).

Status legend: ✅ implemented (Phase 2) · ⏳ planned.

| | Method | Path | Purpose |
|---|---|---|---|
| ✅ | GET | `/health` | Service status (model + blockchain, honest states) |
| ✅ | POST | `/auth/register` | Create a user, returns a token |
| ✅ | POST | `/auth/login` | Obtain an access token |
| ✅ | GET | `/auth/me` | Current user profile |
| ✅ | POST | `/datasets/upload` | Upload CSV/Excel — size-limited, validated, preview |
| ✅ | GET | `/datasets/{dataset_id}` | Dataset metadata + validation report |
| ✅ | GET | `/datasets/schema` | Canonical fields for the column-mapping UI |
| ✅ | PUT | `/datasets/{id}/mapping` | Apply a source→canonical column mapping and re-validate |
| ✅ | GET | `/datasets/sample/template` | Download a fill-in CSV template |
| ✅ | GET | `/datasets/sample/example` | Download a synthetic example dataset |
| ✅ | GET | `/dashboard/summary` | KPI + status overview (real counts; `is_demo` when empty) |
| ✅ | GET | `/model` | Model card: algorithm, version, metrics, global SHAP importance, limitations |
| ✅ | POST | `/analyses` | Score a dataset with the model; persists transactions + summary |
| ✅ | GET | `/analyses/{analysis_id}` | Job status + progress + summary |
| ✅ | GET | `/transactions` | List (search `q`, filter `risk`/`review_status`, paginate), sorted by risk |
| ✅ | GET | `/transactions/{id}` | Transaction detail incl. stored features |
| ✅ | GET | `/transactions/{id}/explanation` | SHAP local explanation (lazy, from stored features) |
| ✅ | GET | `/transactions/{id}/reviews` | Review case + preserved decision history |
| ✅ | POST | `/transactions/{id}/reviews` | Record a decision (reason required to escalate/confirm) |
| ✅ | POST | `/transactions/reviews/bulk` | Record one decision for many transactions at once |
| ✅ | GET | `/reports/insights` | Value-at-risk + top flagged suppliers/regions/products |
| ✅ | GET | `/transactions/{id}/trace` | Order journey + related orders + audit events |
| ✅ | GET | `/audit-events` | List tamper-evident audit events |
| ✅ | GET | `/audit-events/{event_id}` | Audit event detail (hashes) |
| ✅ | GET | `/audit-events/{event_id}/verify` | Verify integrity (development hash-chain; `unavailable` in fabric mode until configured) |
| ✅ | GET | `/reports/summary` | Fraud-risk + review-outcome + model-performance summary |
| ✅ | GET | `/reports/transactions.csv` | Transaction-level CSV export (formula-injection-safe) |
| ✅ | GET | `/reports/reviews.csv` | Review-decision CSV export |
| ✅ | GET | `/settings/thresholds` | Current risk-band thresholds |
| ✅ | PUT | `/settings/thresholds` | Update thresholds (analyst/admin; `0<low<medium<high<1`) |

### Upload validation contract
`POST /datasets/upload` (multipart `file`) returns `{ dataset, validation, preview }`:
- `validation.is_valid` — false when a **required** canonical column (order_id, order_value) is missing.
- `validation.required_missing` / `required_present`, `suggested_mapping` (fuzzy source→canonical),
  `duplicate_rows`, `missing_values`, `issues` (e.g. non-numeric), `warnings`.
- Malformed CSV rows are **reported** (counted in warnings), never silently dropped.

Conventions: consistent error envelope (`{"detail": ...}`), Pydantic validation, JWT auth,
role-based authorization (upload requires analyst/admin), CORS restricted to configured origins,
security headers on every response, and **rate limiting** on auth + upload (HTTP 429 when exceeded).
Secrets, stack traces, and raw uploaded data are never returned.
