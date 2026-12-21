from collections.abc import Callable
from typing import Annotated

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from .db import get_db
from .models import AuditEvent, Role, User
from .security import decode_access_token

_bearer = HTTPBearer(auto_error=False)
DB = Annotated[Session, Depends(get_db)]


def user_from_token(db: Session, token: str) -> User:
    try:
        payload = decode_access_token(token)
    except jwt.PyJWTError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token") from exc
    user = db.get(User, int(payload["sub"]))
    if user is None or not user.active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Account is not active")
    return user


def current_user(db: DB, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]) -> User:
    if credentials is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated", {"WWW-Authenticate": "Bearer"})
    return user_from_token(db, credentials.credentials)


def optional_user(db: DB, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)]) -> User | None:
    if credentials is None:
        return None
    try:
        return user_from_token(db, credentials.credentials)
    except HTTPException:
        return None


CurrentUser = Annotated[User, Depends(current_user)]
MaybeUser = Annotated[User | None, Depends(optional_user)]


def require_roles(*roles: Role) -> Callable[[User], User]:
    def checker(user: CurrentUser) -> User:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Your role does not allow this action")
        return user

    return checker


Manager = Annotated[User, Depends(require_roles(Role.admin, Role.agent, Role.owner))]
Staff = Annotated[User, Depends(require_roles(Role.admin, Role.agent))]
Admin = Annotated[User, Depends(require_roles(Role.admin))]


def audit(db: Session, user: User | None, action: str, entity: str, entity_id: int, detail: str | None = None) -> None:
    db.add(
        AuditEvent(user_id=user.id if user else None, action=action, entity=entity, entity_id=entity_id, detail=detail)
    )
