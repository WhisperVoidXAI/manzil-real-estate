from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect
from sqlalchemy import func, select, update

from ..db import SessionLocal
from ..deps import DB, CurrentUser, user_from_token
from ..models import Notification
from ..realtime import hub
from ..schemas import NotificationOut

router = APIRouter(prefix="/api", tags=["notifications"])


@router.get("/notifications")
def list_notifications(db: DB, user: CurrentUser, limit: int = Query(default=30, le=100)) -> dict:
    rows = db.scalars(
        select(Notification)
        .where(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(limit)
    )
    unread = db.scalar(select(func.count()).where(Notification.user_id == user.id, Notification.read.is_(False)))
    return {"items": [NotificationOut.model_validate(n) for n in rows], "unread": unread or 0}


@router.post("/notifications/read", status_code=204)
def mark_all_read(db: DB, user: CurrentUser) -> None:
    db.execute(update(Notification).where(Notification.user_id == user.id).values(read=True))
    db.commit()


@router.post("/notifications/{notification_id}/read", status_code=204)
def mark_read(notification_id: int, db: DB, user: CurrentUser) -> None:
    n = db.get(Notification, notification_id)
    if n is None or n.user_id != user.id:
        raise HTTPException(404, "Notification not found")
    n.read = True
    db.commit()


@router.websocket("/ws")
async def live(ws: WebSocket, token: str = Query(...)) -> None:
    """Live channel: the server pushes notifications; the client may send "ping" to keep it open."""
    with SessionLocal() as db:
        try:
            user = user_from_token(db, token)
        except HTTPException:
            await ws.close(code=4401)
            return
        user_id = user.id
    await ws.accept()
    hub.connect(user_id, ws)
    try:
        await ws.send_json({"type": "hello", "user_id": user_id})
        while True:
            message = await ws.receive_text()
            if message == "ping":
                await ws.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass
    finally:
        hub.disconnect(user_id, ws)
