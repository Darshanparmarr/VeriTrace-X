"""User administration: list accounts and change roles / active status.

All callers must already be admins (enforced at the route via require_roles).
These functions add safety guards so an admin can't lock everyone out.
"""
from __future__ import annotations

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.user import Role, User


def list_users(db: Session) -> list[User]:
    return list(db.scalars(select(User).order_by(User.created_at.asc())))


def _get_or_404(db: Session, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found.")
    return user


def _active_admin_count(db: Session) -> int:
    return db.scalar(
        select(func.count()).select_from(User).where(
            User.role == Role.admin, User.is_active.is_(True)
        )
    )


def set_role(db: Session, user_id: int, new_role: Role, acting_user: User) -> User:
    target = _get_or_404(db, user_id)

    # Don't let an admin demote themselves (prevents accidental self-lockout).
    if target.id == acting_user.id and new_role is not Role.admin:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "You cannot change your own role. Ask another admin to do it.",
        )

    # Don't let the last remaining active admin be demoted.
    demoting_admin = target.role is Role.admin and new_role is not Role.admin
    if demoting_admin and target.is_active and _active_admin_count(db) <= 1:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "This is the only active admin — promote another admin first.",
        )

    target.role = new_role
    db.commit()
    db.refresh(target)
    return target


def set_active(db: Session, user_id: int, is_active: bool, acting_user: User) -> User:
    target = _get_or_404(db, user_id)

    # Don't let an admin disable their own account.
    if target.id == acting_user.id and not is_active:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "You cannot deactivate your own account.",
        )

    # Don't let the last remaining active admin be deactivated.
    if not is_active and target.role is Role.admin and target.is_active \
            and _active_admin_count(db) <= 1:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "This is the only active admin — promote another admin first.",
        )

    target.is_active = is_active
    db.commit()
    db.refresh(target)
    return target
