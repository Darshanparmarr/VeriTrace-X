"""Change a user's role (promote/demote), e.g. make yourself an admin.

Usage (from backend/, with the venv active; or in the Render Shell):
    python scripts/set_role.py <email> <role>

    role = admin | analyst | reviewer | viewer

Examples:
    python scripts/set_role.py krishnaamit0009@gmail.com admin
    python scripts/set_role.py someone@company.com viewer
"""
from __future__ import annotations

import sys
from pathlib import Path

# Make the backend package importable when run as a script.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.database import SessionLocal, init_db  # noqa: E402
from app.models.user import Role, User  # noqa: E402

VALID_ROLES = ", ".join(r.value for r in Role)


def main() -> None:
    if len(sys.argv) != 3:
        print(__doc__)
        print(f"Valid roles: {VALID_ROLES}")
        sys.exit(1)

    email, role_str = sys.argv[1].strip(), sys.argv[2].strip().lower()

    try:
        new_role = Role(role_str)
    except ValueError:
        print(f"Invalid role '{role_str}'. Valid roles: {VALID_ROLES}")
        sys.exit(1)

    init_db()
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == email).first()
        if user is None:
            print(f"No account found with email '{email}'. "
                  f"Run scripts/list_users.py to see registered emails.")
            sys.exit(1)

        old_role = user.role.value
        if old_role == new_role.value:
            print(f"{email} is already '{new_role.value}' — no change.")
            return

        user.role = new_role
        db.commit()
        print(f"Updated {email}: {old_role} -> {new_role.value}")
        print("The change takes effect on their NEXT login (the role is baked into the JWT, "
              "so any token issued before now keeps the old role until it expires).")
    finally:
        db.close()


if __name__ == "__main__":
    main()
