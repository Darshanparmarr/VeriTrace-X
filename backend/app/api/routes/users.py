"""Admin user management: list accounts and change roles / active status.

Every endpoint is admin-only (require_roles(Role.admin) — admins always pass
the role guard). This is what powers the in-app Users page so role management
happens from the frontend instead of the database.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import require_roles
from app.models.user import Role, User
from app.schemas.auth import UserActiveUpdate, UserOut, UserRoleUpdate
from app.services import user_service

router = APIRouter(prefix="/users", tags=["users"])


@router.get("", response_model=list[UserOut])
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(require_roles(Role.admin)),
) -> list[User]:
    return user_service.list_users(db)


@router.patch("/{user_id}/role", response_model=UserOut)
def update_role(
    user_id: int,
    payload: UserRoleUpdate,
    db: Session = Depends(get_db),
    acting_user: User = Depends(require_roles(Role.admin)),
) -> User:
    return user_service.set_role(db, user_id, payload.role, acting_user)


@router.patch("/{user_id}/active", response_model=UserOut)
def update_active(
    user_id: int,
    payload: UserActiveUpdate,
    db: Session = Depends(get_db),
    acting_user: User = Depends(require_roles(Role.admin)),
) -> User:
    return user_service.set_active(db, user_id, payload.is_active, acting_user)
