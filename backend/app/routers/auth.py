import time
from collections import defaultdict, deque

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select

from ..config import get_settings
from ..deps import DB, CurrentUser, audit
from ..models import Role, User
from ..schemas import LoginIn, RegisterIn, TokenOut, UserOut
from ..security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["auth"])

_attempts: dict[str, deque[float]] = defaultdict(deque)


def _throttle(key: str) -> None:
    """Sliding-window limit on failed logins per e-mail, against password guessing."""
    settings = get_settings()
    window = _attempts[key]
    now = time.monotonic()
    while window and now - window[0] > settings.login_window_seconds:
        window.popleft()
    if len(window) >= settings.login_attempts:
        retry = int(settings.login_window_seconds - (now - window[0])) + 1
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Too many attempts, try again later", {"Retry-After": str(retry)}
        )


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, db: DB) -> TokenOut:
    key = body.email.lower()
    _throttle(key)
    user = db.scalar(select(User).where(func.lower(User.email) == key))
    if user is None or not verify_password(body.password, user.password_hash):
        _attempts[key].append(time.monotonic())
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Incorrect email or password")
    if not user.active:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "This account is disabled")
    _attempts.pop(key, None)
    return TokenOut(access_token=create_access_token(user.id, user.role.value), user=UserOut.model_validate(user))


@router.post("/register", response_model=TokenOut, status_code=201)
def register(body: RegisterIn, db: DB) -> TokenOut:
    """Self-service sign-up creates a tenant/buyer account; staff accounts are created by an admin."""
    if db.scalar(select(User).where(func.lower(User.email) == body.email.lower())):
        raise HTTPException(status.HTTP_409_CONFLICT, "An account with this email already exists")
    user = User(
        name=body.name,
        email=body.email.lower(),
        phone=body.phone,
        password_hash=hash_password(body.password),
        role=Role.tenant,
    )
    db.add(user)
    db.flush()
    audit(db, user, "register", "user", user.id)
    db.commit()
    return TokenOut(access_token=create_access_token(user.id, user.role.value), user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def me(user: CurrentUser) -> User:
    return user
