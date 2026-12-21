"""Business rules shared by the routers: access scopes, rent schedules, late fees, notifications."""

from __future__ import annotations

import calendar
from datetime import date, timedelta

from fastapi import HTTPException, status
from sqlalchemy import Select, or_, select
from sqlalchemy.orm import Session

from .ai.valuation import Features, HedonicModel, Sample, registry
from .config import get_settings
from .models import (
    Installment,
    Lead,
    Lease,
    LeaseStatus,
    ListingType,
    MaintenanceRequest,
    Notification,
    Property,
    PropertyStatus,
    Role,
    User,
)
from .realtime import hub

PUBLIC_STATUSES = (PropertyStatus.active, PropertyStatus.under_offer)
MARKET_STATUSES = (PropertyStatus.active, PropertyStatus.under_offer, PropertyStatus.sold, PropertyStatus.rented)


# ── Access scopes ───────────────────────────────────────────────────────


def scope_properties(stmt: Select, user: User) -> Select:
    if user.role == Role.admin:
        return stmt
    if user.role == Role.agent:
        return stmt.where(Property.agent_id == user.id)
    if user.role == Role.owner:
        return stmt.where(Property.owner_id == user.id)
    return stmt.where(Property.id.in_(select(Lease.property_id).where(Lease.tenant_id == user.id)))


def scope_leads(stmt: Select, user: User) -> Select:
    if user.role == Role.admin:
        return stmt
    if user.role == Role.agent:
        return stmt.where(Lead.agent_id == user.id)
    if user.role == Role.owner:
        return stmt.where(Lead.property_id.in_(select(Property.id).where(Property.owner_id == user.id)))
    return stmt.where(Lead.id == -1)


def scope_leases(stmt: Select, user: User) -> Select:
    if user.role == Role.admin:
        return stmt
    if user.role == Role.tenant:
        return stmt.where(Lease.tenant_id == user.id)
    column = Property.owner_id if user.role == Role.owner else Property.agent_id
    return stmt.where(Lease.property_id.in_(select(Property.id).where(column == user.id)))


def scope_maintenance(stmt: Select, user: User) -> Select:
    if user.role == Role.admin:
        return stmt
    if user.role == Role.tenant:
        return stmt.where(MaintenanceRequest.reported_by == user.id)
    column = Property.owner_id if user.role == Role.owner else Property.agent_id
    return stmt.where(
        or_(
            MaintenanceRequest.property_id.in_(select(Property.id).where(column == user.id)),
            MaintenanceRequest.reported_by == user.id,
        )
    )


def can_manage(user: User, p: Property) -> bool:
    return user.role == Role.admin or p.owner_id == user.id or p.agent_id == user.id


def get_managed_property(db: Session, user: User, property_id: int) -> Property:
    p = db.get(Property, property_id)
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Property not found")
    if not can_manage(user, p):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "You do not manage this property")
    return p


# ── Rent schedule and arrears ───────────────────────────────────────────


def add_months(d: date, months: int, day: int | None = None) -> date:
    month = d.month - 1 + months
    year = d.year + month // 12
    month = month % 12 + 1
    target_day = min(day or d.day, calendar.monthrange(year, month)[1])
    return date(year, month, target_day)


def build_schedule(lease: Lease) -> list[Installment]:
    """One installment per month from the start date until the lease ends."""
    items: list[Installment] = []
    first = date(lease.start_date.year, lease.start_date.month, 1)
    for n in range(0, 121):
        due = add_months(first, n, lease.payment_day)
        if due < lease.start_date:
            continue
        if due > lease.end_date:
            break
        items.append(Installment(due_date=due, amount=round(lease.monthly_rent, 2), late_fee=0.0, paid_amount=0.0))
    return items


def installment_state(i: Installment, today: date) -> str:
    total = i.amount + i.late_fee
    if i.paid_amount >= total - 0.01:
        return "paid"
    if i.paid_amount > 0:
        return "partial" if i.due_date >= today else "overdue"
    if i.due_date < today:
        return "overdue"
    if i.due_date <= today + timedelta(days=7):
        return "due"
    return "upcoming"


def apply_late_fees(installments: list[Installment], today: date) -> int:
    """Charge the late fee once on installments unpaid past the grace period. Idempotent."""
    settings = get_settings()
    charged = 0
    for i in installments:
        if i.late_fee == 0 and i.paid_amount < i.amount - 0.01 and (today - i.due_date).days > settings.grace_days:
            i.late_fee = round(i.amount * settings.late_fee_rate, 2)
            charged += 1
    return charged


def lease_balance(lease: Lease, today: date) -> dict:
    due = [i for i in lease.installments if i.due_date <= today]
    billed = sum(i.amount + i.late_fee for i in due)
    paid = sum(i.paid_amount for i in lease.installments)
    upcoming = next((i for i in lease.installments if installment_state(i, today) in ("due", "upcoming")), None)
    return {
        "billed": round(billed, 2),
        "paid": round(paid, 2),
        "arrears": round(max(0.0, billed - sum(i.paid_amount for i in due)), 2),
        "next_due": upcoming.due_date if upcoming else None,
        "next_amount": upcoming.amount if upcoming else None,
    }


def refresh_lease_statuses(db: Session, today: date) -> None:
    for lease in db.scalars(select(Lease).where(Lease.status == LeaseStatus.active, Lease.end_date < today)):
        lease.status = LeaseStatus.ended


# ── Notifications (stored, then pushed live after commit) ───────────────


def notify(db: Session, user_id: int | None, kind: str, title: str, body: str = "", link: str | None = None) -> None:
    if user_id is None:
        return
    n = Notification(user_id=user_id, kind=kind, title=title, body=body[:400], link=link)
    db.add(n)
    db.info.setdefault("outbox", []).append(n)


def commit(db: Session) -> None:
    """Commit, then push the notifications created in this unit of work to online users."""
    outbox: list[Notification] = db.info.pop("outbox", [])
    db.commit()
    for n in outbox:
        hub.publish(
            n.user_id,
            {
                "type": "notification",
                "notification": {
                    "id": n.id,
                    "kind": n.kind,
                    "title": n.title,
                    "body": n.body,
                    "link": n.link,
                    "read": False,
                    "created_at": n.created_at.isoformat(),
                },
            },
        )


def admins(db: Session) -> list[int]:
    return list(db.scalars(select(User.id).where(User.role == Role.admin, User.active.is_(True))))


# ── Valuation model data ────────────────────────────────────────────────


def market_samples(db: Session, listing: str) -> list[Sample]:
    rows = db.scalars(
        select(Property).where(Property.listing == ListingType(listing), Property.status.in_(MARKET_STATUSES))
    )
    return [Sample(id=p.id, features=Features.of(p), price=p.closed_price or p.price, title=p.title_en) for p in rows]


def valuation_model(db: Session, listing: str) -> HedonicModel:
    return registry.get(listing, lambda lt: market_samples(db, lt))
