from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, select

from ..deps import DB, Admin, Manager, audit
from ..models import AuditEvent, Role, User
from ..schemas import AuditOut, PersonOut, UserAdminIn, UserOut, UserPatch
from ..security import hash_password

router = APIRouter(prefix="/api", tags=["admin"])


@router.get("/people", response_model=list[PersonOut])
def people(db: DB, user: Manager, role: Role = Query(...)) -> list[User]:
    """Directory used by forms: agents, owners and tenants (managers only)."""
    if role == Role.admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not available")
    return list(db.scalars(select(User).where(User.role == role, User.active.is_(True)).order_by(User.name)))


@router.get("/admin/users", response_model=list[UserOut])
def users(db: DB, _: Admin, role: Role | None = None) -> list[User]:
    stmt = select(User)
    if role:
        stmt = stmt.where(User.role == role)
    return list(db.scalars(stmt.order_by(User.role, User.name)))


@router.post("/admin/users", response_model=UserOut, status_code=201)
def create_user(body: UserAdminIn, db: DB, admin: Admin) -> User:
    if db.scalar(select(User).where(func.lower(User.email) == body.email.lower())):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
    user = User(
        name=body.name,
        email=body.email.lower(),
        phone=body.phone,
        role=body.role,
        password_hash=hash_password(body.password),
    )
    db.add(user)
    db.flush()
    audit(db, admin, "create", "user", user.id, body.role.value)
    db.commit()
    return user


@router.patch("/admin/users/{user_id}", response_model=UserOut)
def update_user(user_id: int, body: UserPatch, db: DB, admin: Admin) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "User not found")
    if user.id == admin.id and (body.active is False or (body.role and body.role != Role.admin)):
        raise HTTPException(status.HTTP_409_CONFLICT, "You cannot disable or demote your own account")
    for key, value in body.model_dump(exclude_unset=True).items():
        setattr(user, key, value)
    audit(db, admin, "update", "user", user.id)
    db.commit()
    return user


@router.get("/admin/audit", response_model=list[AuditOut])
def audit_log(db: DB, _: Admin, limit: int = Query(default=100, le=500)) -> list[AuditOut]:
    rows = db.scalars(select(AuditEvent).order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc()).limit(limit))
    return [
        AuditOut(
            id=e.id,
            user_name=e.user.name if e.user else None,
            action=e.action,
            entity=e.entity,
            entity_id=e.entity_id,
            detail=e.detail,
            created_at=e.created_at,
        )
        for e in rows
    ]
