import csv
import io
import secrets
from datetime import date, timedelta

from fastapi import APIRouter, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import selectinload

from ..deps import DB, CurrentUser, Manager, audit
from ..models import Installment, Lease, LeaseStatus, ListingType, Property, PropertyStatus, Role, User
from ..schemas import LeaseDetail, LeaseIn, LeaseOut, PaymentIn
from ..security import hash_password
from ..serializers import lease_out
from ..services import (
    add_months,
    apply_late_fees,
    build_schedule,
    commit,
    get_managed_property,
    notify,
    refresh_lease_statuses,
    scope_leases,
)

router = APIRouter(prefix="/api", tags=["leases"])


def _load(db, user, lease_id: int) -> Lease:
    lease = db.scalar(
        scope_leases(select(Lease).where(Lease.id == lease_id), user).options(selectinload(Lease.installments))
    )
    if lease is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Lease not found")
    return lease


def _scoped(db, user, lease_status: str | None):
    today = date.today()
    refresh_lease_statuses(db, today)
    stmt = scope_leases(select(Lease), user).options(
        selectinload(Lease.installments), selectinload(Lease.property).selectinload(Property.owner)
    )
    if lease_status:
        stmt = stmt.where(Lease.status == LeaseStatus(lease_status))
    leases = list(db.scalars(stmt.order_by(Lease.end_date)))
    for lease in leases:
        apply_late_fees(lease.installments, today)
    db.commit()
    return leases, today


@router.get("/leases", response_model=list[LeaseOut])
def list_leases(db: DB, user: CurrentUser, lease_status: str | None = Query(default=None, alias="status")):
    leases, today = _scoped(db, user, lease_status)
    return [lease_out(lease, today) for lease in leases]


@router.get("/leases/rent-roll.csv")
def rent_roll(db: DB, user: Manager) -> StreamingResponse:
    """Rent roll export for accounting: one row per active lease."""
    leases, today = _scoped(db, user, "active")
    buffer = io.StringIO()
    writer = csv.writer(buffer)
    writer.writerow(
        ["lease", "property", "district", "tenant", "start", "end", "monthly_rent", "paid", "arrears", "risk"]
    )
    for lease in leases:
        out = lease_out(lease, today)
        writer.writerow(
            [
                out.ref,
                out.property_title_en,
                out.district,
                out.tenant.name,
                out.start_date,
                out.end_date,
                f"{out.monthly_rent:.2f}",
                f"{out.paid:.2f}",
                f"{out.arrears:.2f}",
                out.risk["band"],
            ]
        )
    return StreamingResponse(
        iter([buffer.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="rent-roll-{today}.csv"'},
    )


@router.get("/leases/{lease_id}", response_model=LeaseDetail)
def get_lease(lease_id: int, db: DB, user: CurrentUser) -> LeaseDetail:
    lease = _load(db, user, lease_id)
    today = date.today()
    if apply_late_fees(lease.installments, today):
        db.commit()
    return lease_out(lease, today, detail=True)


@router.post("/leases", response_model=LeaseDetail, status_code=201)
def create_lease(body: LeaseIn, db: DB, user: Manager) -> LeaseDetail:
    p = get_managed_property(db, user, body.property_id)
    if p.listing != ListingType.rent:
        raise HTTPException(422, "Only rental listings can be leased")
    end = add_months(body.start_date, body.months) - timedelta(days=1)
    overlap = db.scalar(
        select(Lease).where(
            Lease.property_id == p.id,
            Lease.status == LeaseStatus.active,
            Lease.start_date <= end,
            Lease.end_date >= body.start_date,
        )
    )
    if overlap:
        raise HTTPException(status.HTTP_409_CONFLICT, f"The property is already leased until {overlap.end_date}")

    if body.tenant_id:
        tenant = db.get(User, body.tenant_id)
        if tenant is None or tenant.role != Role.tenant:
            raise HTTPException(422, "tenant_id must be a tenant account")
    else:
        if not (body.tenant_name and body.tenant_email):
            raise HTTPException(422, "Choose an existing tenant or give the new tenant's name and email")
        tenant = db.scalar(select(User).where(func.lower(User.email) == body.tenant_email.lower()))
        if tenant is None:
            # The tenant gets a portal account; they set a password through the reset flow.
            tenant = User(
                name=body.tenant_name,
                email=body.tenant_email.lower(),
                phone=body.tenant_phone,
                password_hash=hash_password(secrets.token_urlsafe(24)),
                role=Role.tenant,
            )
            db.add(tenant)
            db.flush()
        elif tenant.role != Role.tenant:
            raise HTTPException(422, "That email belongs to a staff account")

    count = db.scalar(select(func.count()).select_from(Lease)) or 0
    lease = Lease(
        ref=f"LS-{body.start_date:%Y}-{count + 1:04d}",
        property_id=p.id,
        tenant_id=tenant.id,
        start_date=body.start_date,
        end_date=end,
        monthly_rent=body.monthly_rent or p.price,
        deposit=body.deposit,
        payment_day=body.payment_day,
        notes=body.notes,
    )
    lease.installments = build_schedule(lease)
    apply_late_fees(lease.installments, date.today())  # a back-dated lease owes fees on unpaid months
    db.add(lease)
    if body.start_date <= date.today():
        p.status = PropertyStatus.rented
    db.flush()
    audit(db, user, "create", "lease", lease.id, lease.ref)
    notify(db, tenant.id, "lease", f"Your lease {lease.ref} is ready", p.title_en, f"/app/leases/{lease.id}")
    if p.owner_id != user.id:
        notify(
            db,
            p.owner_id,
            "lease",
            f"New lease on {p.ref}",
            f"{tenant.name} · {lease.monthly_rent:,.0f} JOD/mo",
            f"/app/leases/{lease.id}",
        )
    commit(db)
    return lease_out(lease, date.today(), detail=True)


@router.post("/leases/{lease_id}/terminate", response_model=LeaseDetail)
def terminate(lease_id: int, db: DB, user: Manager) -> LeaseDetail:
    lease = _load(db, user, lease_id)
    if user.role != Role.admin and lease.property.owner_id != user.id and lease.property.agent_id != user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not manage this lease")
    if lease.status != LeaseStatus.active:
        raise HTTPException(status.HTTP_409_CONFLICT, "Only an active lease can be terminated")
    today = date.today()
    lease.status = LeaseStatus.terminated
    lease.end_date = max(today, lease.start_date)
    for i in list(lease.installments):  # drop future installments that were never paid
        if i.due_date > today and i.paid_amount == 0:
            lease.installments.remove(i)
    lease.property.status = PropertyStatus.active
    audit(db, user, "terminate", "lease", lease.id)
    notify(
        db,
        lease.tenant_id,
        "lease",
        f"Lease {lease.ref} was terminated",
        lease.property.title_en,
        f"/app/leases/{lease.id}",
    )
    commit(db)
    return lease_out(lease, today, detail=True)


@router.post("/installments/{installment_id}/pay", response_model=LeaseDetail)
def pay(installment_id: int, body: PaymentIn, db: DB, user: CurrentUser) -> LeaseDetail:
    inst = db.get(Installment, installment_id)
    if inst is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Installment not found")
    lease = _load(db, user, inst.lease_id)
    if user.role == Role.tenant and body.method not in ("card", "cliq"):
        raise HTTPException(422, "Tenants can pay online by card or CliQ")
    today = date.today()
    apply_late_fees(lease.installments, today)
    outstanding = round(inst.amount + inst.late_fee - inst.paid_amount, 2)
    if outstanding <= 0:
        raise HTTPException(status.HTTP_409_CONFLICT, "This installment is already paid")
    if body.amount > outstanding + 0.01:
        raise HTTPException(422, f"The amount exceeds the outstanding {outstanding:.2f}")
    paid_at = body.paid_at or today
    if paid_at > today:
        raise HTTPException(422, "The payment date cannot be in the future")
    inst.paid_amount = round(inst.paid_amount + body.amount, 2)
    inst.paid_at = paid_at
    inst.method = body.method
    audit(db, user, "payment", "installment", inst.id, f"{body.amount:.2f} {body.method}")
    p = lease.property
    who = lease.tenant.name
    for uid in {p.owner_id, p.agent_id} - {None, user.id}:
        notify(
            db,
            uid,
            "payment",
            f"Payment received: {body.amount:,.2f} JOD",
            f"{who} · {lease.ref}",
            f"/app/leases/{lease.id}",
        )
    if user.id != lease.tenant_id:
        notify(
            db,
            lease.tenant_id,
            "payment",
            f"Payment recorded: {body.amount:,.2f} JOD",
            lease.ref,
            f"/app/leases/{lease.id}",
        )
    commit(db)
    return lease_out(lease, today, detail=True)
