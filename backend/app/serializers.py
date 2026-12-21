from datetime import date, datetime, timedelta

from sqlalchemy.orm import Session

from .ai.insights import score_lead, tenant_risk
from .ai.valuation import Features, HedonicModel
from .models import Lead, Lease, MaintenanceRequest, MaintenanceStatus, Property, User
from .schemas import (
    InstallmentOut,
    LeadOut,
    LeaseDetail,
    LeaseOut,
    MaintenanceOut,
    PersonOut,
    PropertyCard,
    PropertyOut,
    ViewingOut,
)
from .services import can_manage, installment_state, lease_balance, valuation_model

SLA_HOURS = {"urgent": 4, "high": 24, "normal": 72, "low": 168}


def price_signal(model: HedonicModel, p: Property) -> str | None:
    """Compare the asking price with the model's estimate (±8% counts as fair)."""
    estimate = model.quick(Features.of(p), p.listing.value)
    if estimate <= 0:
        return None
    ratio = p.price / estimate
    return "below" if ratio < 0.92 else "above" if ratio > 1.08 else "fair"


def property_card(p: Property, model: HedonicModel | None = None, favorites: set[int] | None = None) -> PropertyCard:
    card = PropertyCard.model_validate(p)
    if model is not None:
        card.price_signal = price_signal(model, p)
    card.favorite = bool(favorites and p.id in favorites)
    return card


def property_out(db: Session, p: Property, user: User | None, favorites: set[int] | None = None) -> PropertyOut:
    out = PropertyOut.model_validate(p)
    out.price_signal = price_signal(valuation_model(db, p.listing.value), p)
    out.can_manage = bool(user and can_manage(user, p))
    out.favorite = bool(favorites and p.id in favorites)
    if not out.can_manage:  # owner contact details stay private to the people who manage the listing
        out.owner = PersonOut(id=p.owner.id, name=p.owner.name, email="", phone=None)
    return out


def viewing_out(v) -> ViewingOut:
    out = ViewingOut.model_validate(v)
    out.property_title = v.property.title_en
    out.lead_name = v.lead.name
    return out


def lead_out(lead: Lead) -> LeadOut:
    p = lead.property
    done = sum(1 for v in lead.viewings if v.status.value == "done")
    scored = score_lead(
        message=lead.message,
        email=lead.email,
        phone=lead.phone,
        budget=lead.budget,
        price=p.price,
        source=lead.source,
        viewings=done,
    )
    return LeadOut(
        id=lead.id,
        property_id=p.id,
        property_title_en=p.title_en,
        property_title_ar=p.title_ar,
        property_price=p.price,
        property_listing=p.listing,
        agent_id=lead.agent_id,
        agent_name=lead.agent.name if lead.agent else None,
        name=lead.name,
        email=lead.email,
        phone=lead.phone,
        message=lead.message,
        budget=lead.budget,
        source=lead.source,
        stage=lead.stage,
        score=scored.score,
        band=scored.band,
        score_reasons=scored.reasons,
        lost_reason=lead.lost_reason,
        created_at=lead.created_at,
        updated_at=lead.updated_at,
        viewings=[viewing_out(v) for v in lead.viewings],
    )


def lease_out(lease: Lease, today: date, detail: bool = False) -> LeaseOut | LeaseDetail:
    p = lease.property
    balance = lease_balance(lease, today)
    data = dict(
        id=lease.id,
        ref=lease.ref,
        property_id=p.id,
        property_title_en=p.title_en,
        property_title_ar=p.title_ar,
        district=p.district,
        photo=p.photos[0] if p.photos else None,
        tenant=PersonOut.model_validate(lease.tenant),
        owner_name=p.owner.name,
        start_date=lease.start_date,
        end_date=lease.end_date,
        monthly_rent=lease.monthly_rent,
        deposit=lease.deposit,
        payment_day=lease.payment_day,
        status=lease.status.value,
        notes=lease.notes,
        days_left=(lease.end_date - today).days,
        risk=tenant_risk(lease.installments, today),
        **balance,
    )
    if not detail:
        return LeaseOut(**data)
    installments = [
        InstallmentOut(
            id=i.id,
            due_date=i.due_date,
            amount=i.amount,
            late_fee=i.late_fee,
            paid_amount=i.paid_amount,
            paid_at=i.paid_at,
            method=i.method,
            state=installment_state(i, today),
        )
        for i in lease.installments
    ]
    return LeaseDetail(**data, installments=installments)


def maintenance_out(m: MaintenanceRequest, now: datetime) -> MaintenanceOut:
    sla_due = m.created_at + timedelta(hours=SLA_HOURS[m.priority.value])
    return MaintenanceOut(
        id=m.id,
        property_id=m.property_id,
        property_title_en=m.property.title_en,
        property_title_ar=m.property.title_ar,
        district=m.property.district,
        reporter_name=m.reporter.name,
        title=m.title,
        description=m.description,
        category=m.category,
        priority=m.priority,
        status=m.status,
        vendor=m.vendor,
        cost=m.cost,
        triage=m.triage or {},
        created_at=m.created_at,
        resolved_at=m.resolved_at,
        sla_due=sla_due,
        overdue=m.status != MaintenanceStatus.resolved and now > sla_due,
    )
