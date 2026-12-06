"""List every registered account with its role and status.

There is no server-side session store (auth is stateless JWT), so this shows all
REGISTERED users — not who is currently "logged in" (that isn't tracked).

Usage (from backend/, with the venv active; or in the Render Shell):
    python scripts/list_users.py
"""
from __future__ import annotations

import sys
from pathlib import Path

# Make the backend package importable when run as a script.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import SessionLocal, init_db  # noqa: E402
from app.models.user import User  # noqa: E402


def main() -> None:
    init_db()
    db = SessionLocal()
    try:
        users = db.query(User).order_by(User.created_at.asc()).all()
        if not users:
            print("No users registered yet.")
            return

        print(f"{len(users)} registered account(s):\n")
        header = f"{'ID':>3}  {'EMAIL':<32} {'NAME':<22} {'ROLE':<9} {'ACTIVE':<7} CREATED"
        print(header)
        print("-" * len(header))
        for u in users:
            created = u.created_at.strftime("%Y-%m-%d %H:%M") if u.created_at else "-"
            print(
                f"{u.id:>3}  {u.email:<32} {u.full_name:<22} "
                f"{u.role.value:<9} {'yes' if u.is_active else 'no':<7} {created}"
            )

        print("\nRoles: admin (full) | analyst (upload/analyze/review) | "
              "reviewer (review only) | viewer (read-only).")
        print("Change a role with:  python scripts/set_role.py <email> <role>")
    finally:
        db.close()


if __name__ == "__main__":
    main()
