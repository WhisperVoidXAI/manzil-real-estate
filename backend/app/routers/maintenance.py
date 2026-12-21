from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select

from ..ai.insights import VENDORS, triage
from ..deps import DB, CurrentUser, Manager, audit
from ..models import Lease, LeaseStatus, MaintenanceRequest, MaintenanceStatus, Priority, Property, Role, utcnow
from ..schemas import MaintenanceIn, MaintenanceOut, MaintenancePatch
from ..serializers import maintenance_out
from ..services import admins, can_manage, commit, notify, scope_maintenance

router = APIRouter(prefix="/api/maintenance", tags=["maintenance"])

FLOW = {
    MaintenanceStatus.open: {MaintenanceStatus.assigned, MaintenanceStatus.in_progress, MaintenanceStatus.resolved},
    MaintenanceStatus.assigned: {MaintenanceStatus.in_progress, MaintenanceStatus.resolved, MaintenanceStatus.open},
    MaintenanceStatus.in_progress: {MaintenanceStatus.resolved, MaintenanceStatus.assigned},
    MaintenanceStatus.resolved: {MaintenanceStatus.open},
}


@router.get("", response_model=list[MaintenanceOut])
def list_requests(
    db: DB,
    user: CurrentUser,
    status_: MaintenanceStatus | None = Query(default=None, alias="status"),
    priority: Priority | None = None,
) -> list[MaintenanceOut]:
    stmt = scope_maintenance(select(MaintenanceRequest), user)
    if status_:
        stmt = stmt.where(MaintenanceRequest.status == status_)
    if priority:
        stmt = stmt.where(MaintenanceRequest.priority == priority)
    now = utcnow()
    rows = db.scalars(stmt.order_by(MaintenanceRequest.created_at.desc(), MaintenanceRequest.id.desc()))
    return [maintenance_out(m, now) for m in rows]


@router.post("", response_model=MaintenanceOut, status_code=201)
def create_request(body: MaintenanceIn, db: DB, user: CurrentUser) -> MaintenanceOut:
    p = db.get(Property, body.property_id)
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Property not found")
    if user.role == Role.tenant:
        lease = db.scalar(
            select(Lease).where(
                Lease.property_id == p.id, Lease.tenant_id == user.id, Lease.status == LeaseStatus.active
            )
        )
        if lease is None:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "You can report issues only for the home you rent")
    elif not can_manage(user, p):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not manage this property")

    ai = triage(body.title, body.description)  # AI picks category, urgency, vendor and SLA
    m = MaintenanceRequest(
        property_id=p.id,
        reported_by=user.id,
        title=body.title,
        description=body.description,
        category=body.category or ai["category"],
        priority=body.priority or Priority(ai["priority"]),
        triage=ai,
    )
    db.add(m)
    db.flush()
    audit(db, user, "create", "maintenance", m.id, f"{m.category}/{m.priority.value}")
    title = f"{'URGENT · ' if m.priority == Priority.urgent else ''}Maintenance: {m.title}"
    recipients = {p.owner_id, p.agent_id}
    if m.priority == Priority.urgent:  # urgent and safety issues escalate to the operations team as well
        recipients |= set(admins(db))
    for uid in recipients - {None, user.id}:
        notify(db, uid, "maintenance", title, f"{p.title_en} · {ai['vendor']}", "/app/maintenance")
    commit(db)
    return maintenance_out(m, utcnow())


@router.patch("/{request_id}", response_model=MaintenanceOut)
def update_request(request_id: int, body: MaintenancePatch, db: DB, user: Manager) -> MaintenanceOut:
    m = db.scalar(scope_maintenance(select(MaintenanceRequest).where(MaintenanceRequest.id == request_id), user))
    if m is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Request not found")
    changes = body.model_dump(exclude_unset=True)
    if "status" in changes and changes["status"] != m.status:
        if changes["status"] not in FLOW[m.status]:
            raise HTTPException(
                status.HTTP_409_CONFLICT, f"Cannot move a request from {m.status} to {changes['status']}"
            )
        m.status = changes["status"]
        if m.status == MaintenanceStatus.assigned and not (body.vendor or m.vendor):
            m.vendor = VENDORS.get(m.category, VENDORS["general"])
        m.resolved_at = utcnow() if m.status == MaintenanceStatus.resolved else None
        if m.reported_by != user.id:
            notify(
                db,
                m.reported_by,
                "maintenance",
                f"Request {m.status.value.replace('_', ' ')}: {m.title}",
                m.vendor or "",
                "/app/maintenance",
            )
    for key in ("priority", "vendor", "cost"):
        if key in changes:
            setattr(m, key, changes[key])
    audit(db, user, "update", "maintenance", m.id, ",".join(sorted(changes)))
    commit(db)
    return maintenance_out(m, utcnow())
