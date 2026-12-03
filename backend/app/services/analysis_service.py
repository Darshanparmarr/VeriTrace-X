"""Run an analysis: score a stored dataset and persist transactions."""
from __future__ import annotations

import math
from pathlib import Path

import pandas as pd
from sqlalchemy.orm import Session

from app.core.config import settings
from app.ml.predictor import ModelUnavailable, predictor
from app.models.analysis import AnalysisJob, AnalysisStatus
from app.models.dataset import Dataset, DatasetStatus
from app.models.transaction import RiskBand, ReviewStatus, Transaction
from app.models.user import User
from app.services.dataset_validation import _count_rows, read_tabular
from app.services.schema import exact_alias_match

# Max rows persisted per analysis (configurable; keeps the DB and UI responsive).
MAX_ROWS = settings.analysis_max_rows


def band_for_score(score: float, thresholds: dict) -> RiskBand:
    if score is None or (isinstance(score, float) and math.isnan(score)):
        return RiskBand.unknown
    if score >= thresholds.get("high", 0.75):
        return RiskBand.critical
    if score >= thresholds.get("medium", 0.5):
        return RiskBand.high
    if score >= thresholds.get("low", 0.25):
        return RiskBand.medium
    return RiskBand.low


def _display_map(columns) -> dict[str, str]:
    """Resolve display columns (supplier/product/location/value/order_id) from source names."""
    wanted = {
        "order_id": None,
        "product_name": None,
        "customer_segment": None,  # stands in for 'supplier' (DataCo is customer-centric)
        "order_region": None,
        "order_value": None,
    }
    for col in columns:
        key = exact_alias_match(col)
        if key in wanted and wanted[key] is None:
            wanted[key] = col
    return wanted


def _val(row, col):
    if not col or col not in row:
        return None
    v = row[col]
    if v is None or (isinstance(v, float) and math.isnan(v)):
        return None
    return v


def _py(v):
    """Convert a scalar to a JSON/DB-safe Python value (None for any missing)."""
    if v is None or v is pd.NA:
        return None
    if isinstance(v, float) and math.isnan(v):
        return None
    if isinstance(v, (int, float, str, bool)):
        return v
    return str(v)


def _num(v):
    try:
        f = float(v)
        return None if math.isnan(f) else f
    except (TypeError, ValueError):
        return None


def _features_json(row: pd.Series) -> dict:
    out = {}
    for k, v in row.items():
        if v is None or (isinstance(v, float) and math.isnan(v)) or pd.isna(v):
            out[str(k)] = None
        elif isinstance(v, (int, float)):
            out[str(k)] = float(v)
        else:
            out[str(k)] = str(v)
    return out


def run_analysis(db: Session, dataset: Dataset, user: User | None) -> AnalysisJob:
    job = AnalysisJob(
        dataset_id=dataset.id,
        created_by_id=user.id if user else None,
        status=AnalysisStatus.running,
        progress=0.0,
    )
    db.add(job)
    db.commit()
    db.refresh(job)

    if not predictor.is_available:
        job.status = AnalysisStatus.failed
        job.error = "No trained model is available. Train a model first (see ml/README.md)."
        db.commit()
        return job

    try:
        data = Path(dataset.storage_path).read_bytes()
        # Count the full file cheaply, but only PARSE the first MAX_ROWS for scoring
        # (re-parsing a 100 MB file in full would be wasteful — we cap anyway).
        total_rows = dataset.row_count or _count_rows(data)
        work, _ = read_tabular(data, dataset.original_filename, nrows=MAX_ROWS)
        # Apply the user-confirmed column mapping (renamed columns -> canonical).
        from app.services.dataset_validation import apply_mapping

        work = apply_mapping(work, dataset.column_mapping)
        work = work.reset_index(drop=True)

        from veritrace_ml.features import build_features

        # Build features ONCE and reuse for both scoring and stored features.
        X_feat, _ = build_features(work)
        scores = predictor.score_features(X_feat)
        # Configurable thresholds (Settings) take precedence over the model defaults.
        from app.services.settings_service import get_thresholds

        thresholds = get_thresholds(db)
        cols = _display_map(work.columns)
        n = len(work)

        # Vectorized extraction (avoids the very slow DataFrame.iterrows at scale).
        def column(key: str) -> list:
            c = cols[key]
            if c and c in work.columns:
                return [_py(v) for v in work[c].tolist()]
            return [None] * n

        order_ids = column("order_id")
        suppliers = column("customer_segment")
        products = column("product_name")
        locations = column("order_region")
        raw_values = column("order_value")

        bands = [band_for_score(s, thresholds) for s in scores]
        band_counts = {b.value: 0 for b in (RiskBand.low, RiskBand.medium, RiskBand.high, RiskBand.critical)}
        for b in bands:
            band_counts[b.value] = band_counts.get(b.value, 0) + 1

        # Per-row feature dicts, built from column lists (fast).
        feat_cols = list(X_feat.columns)
        feat_lists = {c: [_py(v) for v in X_feat[c].tolist()] for c in feat_cols}

        mappings = []
        for i in range(n):
            oid = order_ids[i]
            mappings.append(
                {
                    "analysis_id": job.id,
                    "order_id": str(oid) if oid is not None else f"ROW-{i + 1}",
                    "supplier": _as_str(suppliers[i]),
                    "product": _as_str(products[i]),
                    "location": _as_str(locations[i]),
                    "order_value": _num(raw_values[i]),
                    "risk_score": float(scores[i]),
                    "risk_band": bands[i],
                    "review_status": ReviewStatus.new,
                    "features": {c: feat_lists[c][i] for c in feat_cols},
                }
            )
        # Bulk insert is dramatically faster than add_all for large files.
        db.bulk_insert_mappings(Transaction, mappings)

        flagged = band_counts.get("high", 0) + band_counts.get("critical", 0)
        meta = predictor.meta or {}
        job.status = AnalysisStatus.completed
        job.progress = 1.0
        job.model_version_id = None
        job.summary = {
            "rows_scored": len(work),
            "total_rows": total_rows,
            "truncated": total_rows > MAX_ROWS,
            "max_rows": MAX_ROWS,
            "band_counts": band_counts,
            "flagged": flagged,
            "model_version": meta.get("version"),
            "data_source": meta.get("data_source"),
            "is_synthetic": meta.get("is_synthetic", False),
        }
        dataset.status = DatasetStatus.analyzed

        # Tamper-evident audit event (local hash-chain; see app/blockchain).
        from app.blockchain import service as audit
        from app.models.audit import AuditEventType

        audit.record_event(
            db,
            AuditEventType.analysis_completed,
            entity_type="analysis",
            entity_id=str(job.id),
            payload={
                "analysis_id": job.id,
                "dataset_id": dataset.id,
                "rows_scored": len(work),
                "flagged": flagged,
                "model_version": meta.get("version"),
            },
            actor_id=user.id if user else None,
        )
        db.commit()
        db.refresh(job)
        return job

    except ModelUnavailable:
        job.status = AnalysisStatus.failed
        job.error = "Model unavailable during scoring."
        db.commit()
        return job
    except Exception as exc:  # pragma: no cover - defensive
        job.status = AnalysisStatus.failed
        job.error = f"Analysis failed: {exc}"
        db.commit()
        return job


def _as_str(v):
    return None if v is None else str(v)
