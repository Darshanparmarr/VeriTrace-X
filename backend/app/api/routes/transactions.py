"""Transaction listing, detail, and explanation endpoints."""
from __future__ import annotations

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.ml.predictor import predictor
from app.models.transaction import RiskBand, ReviewStatus, Transaction
from app.models.user import Role, User
from app.schemas.analysis import ExplanationOut, TraceResponse, TransactionDetail, TransactionOut
from app.schemas.audit import AuditEventOut
from app.schemas.common import Page
from app.schemas.review import (
    BulkReviewRequest,
    BulkReviewResult,
    ReviewCaseOut,
    ReviewDecisionCreate,
    ReviewDecisionOut,
)
from app.services import review_service

router = APIRouter(prefix="/transactions", tags=["transactions"])

_EXPLAIN_NOTE = (
    "Feature contributions describe the model's reasoning (SHAP influence/correlation) — "
    "they are not causal proof of fraud."
)


@router.get("", response_model=Page[TransactionOut])
def list_transactions(
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    analysis_id: int | None = None,
    risk: RiskBand | None = None,
    review_status: ReviewStatus | None = None,
    flagged: bool = False,
    q: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
) -> Page[TransactionOut]:
    stmt = select(Transaction)
    count_stmt = select(func.count()).select_from(Transaction)

    conditions = []
    if analysis_id is not None:
        conditions.append(Transaction.analysis_id == analysis_id)
    if flagged:
        conditions.append(Transaction.risk_band.in_([RiskBand.high, RiskBand.critical]))
    if risk is not None:
        conditions.append(Transaction.risk_band == risk)
    if review_status is not None:
        conditions.append(Transaction.review_status == review_status)
    if q:
        like = f"%{q.strip()}%"
        conditions.append(
            or_(
                Transaction.order_id.ilike(like),
                Transaction.supplier.ilike(like),
                Transaction.product.ilike(like),
            )
        )
    for c in conditions:
        stmt = stmt.where(c)
        count_stmt = count_stmt.where(c)

    total = db.scalar(count_stmt) or 0
    rows = db.scalars(
        stmt.order_by(Transaction.risk_score.desc().nullslast())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return Page(
        items=[TransactionOut.model_validate(r) for r in rows],
        total=int(total),
        page=page,
        page_size=page_size,
    )


@router.get("/{transaction_id}", response_model=TransactionDetail)
def get_transaction(
    transaction_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> TransactionDetail:
    tx = db.get(Transaction, transaction_id)
    if tx is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Transaction not found.")
    return TransactionDetail.model_validate(tx)


@router.get("/{transaction_id}/trace", response_model=TraceResponse)
def trace_transaction(
    transaction_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> TraceResponse:
    tx = db.get(Transaction, transaction_id)
    if tx is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Transaction not found.")

    # Related orders: same analysis + same region or supplier (not itself).
    related_stmt = select(Transaction).where(Transaction.id != tx.id)
    if tx.analysis_id is not None:
        related_stmt = related_stmt.where(Transaction.analysis_id == tx.analysis_id)
    conds = [c for c in (
        (Transaction.location == tx.location) if tx.location else None,
        (Transaction.supplier == tx.supplier) if tx.supplier else None,
    ) if c is not None]
    if conds:
        related_stmt = related_stmt.where(or_(*conds))
    related = db.scalars(
        related_stmt.order_by(Transaction.risk_score.desc().nullslast()).limit(6)
    ).all()

    # Audit events referencing this transaction.
    from app.models.audit import AuditEvent

    events = db.scalars(
        select(AuditEvent)
        .where(AuditEvent.entity_type == "transaction", AuditEvent.entity_id == str(tx.id))
        .order_by(AuditEvent.id.desc())
    ).all()

    return TraceResponse(
        transaction=TransactionDetail.model_validate(tx),
        related=[TransactionOut.model_validate(r) for r in related],
        audit_events=[AuditEventOut.model_validate(e).model_dump() for e in events],
    )


@router.get("/{transaction_id}/explanation", response_model=ExplanationOut)
def get_explanation(
    transaction_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ExplanationOut:
    tx = db.get(Transaction, transaction_id)
    if tx is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Transaction not found.")

    if not predictor.can_explain or not tx.features:
        return ExplanationOut(
            available=False,
            note="Explanation unavailable — the model or stored features are not present.",
        )

    df = pd.DataFrame([tx.features])
    result = predictor.explain_row(df)
    if result is None:
        return ExplanationOut(available=False, note="Explanation could not be generated.")

    return ExplanationOut(
        available=True,
        method=result.get("method"),
        base_value=result.get("base_value"),
        contributions=result.get("contributions", []),
        summary=result.get("summary", []),
        note=_EXPLAIN_NOTE,
    )


def _case_out(db: Session, transaction_id: int, case) -> ReviewCaseOut:
    history = review_service.decisions_with_actors(db, case) if case else []
    return ReviewCaseOut(
        transaction_id=transaction_id,
        status=case.status if case else ReviewStatus.new,
        decisions=[ReviewDecisionOut(**d) for d in history],
    )


@router.post("/reviews/bulk", response_model=BulkReviewResult)
def bulk_review(
    body: BulkReviewRequest,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(Role.analyst, Role.reviewer, Role.admin)),
) -> BulkReviewResult:
    """Record the same decision for many transactions at once (reason rules still apply)."""
    updated = 0
    skipped: list[int] = []
    for tid in body.transaction_ids:
        tx = db.get(Transaction, tid)
        if tx is None:
            skipped.append(tid)
            continue
        # record_decision enforces reason-required for escalate/confirm (raises 422).
        review_service.record_decision(db, tx, user, body.decision, body.reason, body.evidence_ref)
        updated += 1
    return BulkReviewResult(updated=updated, skipped=skipped)


@router.get("/{transaction_id}/reviews", response_model=ReviewCaseOut)
def get_reviews(
    transaction_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ReviewCaseOut:
    tx = db.get(Transaction, transaction_id)
    if tx is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Transaction not found.")
    case = review_service.get_case(db, transaction_id)
    return _case_out(db, transaction_id, case)


@router.post("/{transaction_id}/reviews", response_model=ReviewCaseOut, status_code=status.HTTP_201_CREATED)
def create_review(
    transaction_id: int,
    body: ReviewDecisionCreate,
    db: Session = Depends(get_db),
    # Viewers cannot record decisions; analysts/reviewers/admins can.
    user: User = Depends(require_roles(Role.analyst, Role.reviewer, Role.admin)),
) -> ReviewCaseOut:
    tx = db.get(Transaction, transaction_id)
    if tx is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="Transaction not found.")
    case = review_service.record_decision(
        db, tx, user, body.decision, body.reason, body.evidence_ref
    )
    return _case_out(db, transaction_id, case)
