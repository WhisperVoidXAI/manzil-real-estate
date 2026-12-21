from datetime import timedelta

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from ..ai.insights import score_lead
from ..ai.valuation import registry
from ..deps import DB, Manager, audit
from ..models import Lead, LeadStage, Property, PropertyStatus, Role, User, Viewing, ViewingStatus, utcnow
from ..schemas import LeadOut, LeadPatch, ViewingIn, ViewingOut, ViewingPatch
from ..serializers import lead_out, viewing_out
from ..services import commit, notify, scope_leads

router = APIRouter(prefix="/api", tags=["pipeline"])

# Allowed moves through the sales pipeline; won/lost can be re-opened by going back to "contacted".
FLOW = {
    LeadStage.new: {LeadStage.contacted, LeadStage.viewing, LeadStage.lost},
    LeadStage.contacted: {LeadStage.viewing, LeadStage.offer, LeadStage.lost, LeadStage.new},
    LeadStage.viewing: {LeadStage.offer, LeadStage.contacted, LeadStage.lost},
    LeadStage.offer: {LeadStage.won, LeadStage.lost, LeadStage.viewing},
    LeadStage.won: {LeadStage.contacted},
    LeadStage.lost: {LeadStage.contacted},
}


def _get_lead(db, user, lead_id: int) -> Lead:
    lead = db.scalar(scope_leads(select(Lead).where(Lead.id == lead_id), user))
    if lead is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Lead not found")
    return lead


@router.get("/leads", response_model=list[LeadOut])
def list_leads(
    db: DB,
    user: Manager,
    stage: LeadStage | None = None,
    property_id: int | None = None,
    limit: int = Query(default=300, le=1000),
) -> list[LeadOut]:
    stmt = scope_leads(select(Lead), user).options(selectinload(Lead.viewings), selectinload(Lead.property))
    if stage:
        stmt = stmt.where(Lead.stage == stage)
    if property_id:
        stmt = stmt.where(Lead.property_id == property_id)
    rows = db.scalars(stmt.order_by(Lead.updated_at.desc(), Lead.id.desc()).limit(limit))
    return [lead_out(lead) for lead in rows]


@router.get("/leads/{lead_id}", response_model=LeadOut)
def get_lead(lead_id: int, db: DB, user: Manager) -> LeadOut:
    return lead_out(_get_lead(db, user, lead_id))


@router.patch("/leads/{lead_id}", response_model=LeadOut)
def update_lead(lead_id: int, body: LeadPatch, db: DB, user: Manager) -> LeadOut:
    lead = _get_lead(db, user, lead_id)
    changes = body.model_dump(exclude_unset=True)
    if "stage" in changes and changes["stage"] != lead.stage:
        target = changes["stage"]
        if target not in FLOW[lead.stage]:
            raise HTTPException(status.HTTP_409_CONFLICT, f"A lead cannot move from {lead.stage} to {target}")
        if target == LeadStage.lost and not (body.lost_reason or lead.lost_reason):
            raise HTTPException(422, "Give a reason when marking a lead as lost")
        lead.stage = target
        audit(db, user, f"stage:{target.value}", "lead", lead.id)
        p = lead.property
        if target == LeadStage.offer and p.status == PropertyStatus.active:
            p.status = PropertyStatus.under_offer
            notify(
                db,
                p.owner_id,
                "offer",
                f"Offer received on {p.ref}",
                f"{lead.name} made an offer",
                f"/app/leads?open={lead.id}",
            )
        if target == LeadStage.won:
            p.status = PropertyStatus.sold if p.listing.value == "sale" else PropertyStatus.rented
            p.closed_at = utcnow()
            p.closed_price = lead.budget if lead.budget and lead.budget <= p.price * 1.2 else p.price
            notify(
                db, p.owner_id, "deal", f"Deal closed: {p.ref}", f"{p.title_en} — {lead.name}", f"/properties/{p.id}"
            )

            registry.invalidate()
    if "agent_id" in changes:
        agent = db.get(User, changes["agent_id"]) if changes["agent_id"] else None
        if changes["agent_id"] and (agent is None or agent.role != Role.agent):
            raise HTTPException(422, "agent_id must be an agent account")
        lead.agent_id = changes["agent_id"]
        if agent and agent.id != user.id:
            notify(
                db,
                agent.id,
                "lead",
                f"Lead assigned to you: {lead.name}",
                lead.property.title_en,
                f"/app/leads?open={lead.id}",
            )
    if "lost_reason" in changes:
        lead.lost_reason = changes["lost_reason"]
    lead.updated_at = utcnow()
    scored = score_lead(
        message=lead.message,
        email=lead.email,
        phone=lead.phone,
        budget=lead.budget,
        price=lead.property.price,
        source=lead.source,
    )
    lead.score = scored.score
    commit(db)
    return lead_out(lead)


@router.post("/leads/{lead_id}/viewings", response_model=ViewingOut, status_code=201)
def schedule_viewing(lead_id: int, body: ViewingIn, db: DB, user: Manager) -> ViewingOut:
    lead = _get_lead(db, user, lead_id)
    if body.starts_at < utcnow():
        raise HTTPException(422, "A viewing must be scheduled in the future")
    agent_id = lead.agent_id or lead.property.agent_id
    if agent_id:
        clash = db.scalar(
            select(Viewing).where(
                Viewing.agent_id == agent_id,
                Viewing.status == ViewingStatus.scheduled,
                Viewing.starts_at == body.starts_at,
            )
        )
        if clash:
            raise HTTPException(status.HTTP_409_CONFLICT, "The agent already has a viewing at that time")
    v = Viewing(lead_id=lead.id, property_id=lead.property_id, agent_id=agent_id, starts_at=body.starts_at)
    db.add(v)
    if lead.stage in (LeadStage.new, LeadStage.contacted):
        lead.stage = LeadStage.viewing
    lead.updated_at = utcnow()
    db.flush()
    audit(db, user, "schedule", "viewing", v.id)
    if agent_id and agent_id != user.id:
        notify(db, agent_id, "viewing", f"Viewing booked: {lead.name}", lead.property.title_en, "/app/leads")
    commit(db)
    db.refresh(v)
    return viewing_out(v)


@router.get("/viewings", response_model=list[ViewingOut])
def upcoming_viewings(db: DB, user: Manager, days: int = Query(default=14, le=90)) -> list[ViewingOut]:

    now = utcnow()
    stmt = (
        select(Viewing)
        .join(Property, Property.id == Viewing.property_id)
        .where(Viewing.starts_at >= now - timedelta(hours=2), Viewing.starts_at <= now + timedelta(days=days))
        .where(Viewing.status == ViewingStatus.scheduled)
    )
    if user.role == Role.agent:
        stmt = stmt.where(Viewing.agent_id == user.id)
    elif user.role == Role.owner:
        stmt = stmt.where(Property.owner_id == user.id)
    return [viewing_out(v) for v in db.scalars(stmt.order_by(Viewing.starts_at))]


@router.patch("/viewings/{viewing_id}", response_model=ViewingOut)
def update_viewing(viewing_id: int, body: ViewingPatch, db: DB, user: Manager) -> ViewingOut:
    v = db.get(Viewing, viewing_id)
    if v is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Viewing not found")
    _get_lead(db, user, v.lead_id)  # access check through the lead
    v.status = body.status
    if body.feedback is not None:
        v.feedback = body.feedback
    v.lead.updated_at = utcnow()
    audit(db, user, f"viewing:{body.status.value}", "viewing", v.id)
    db.commit()
    return viewing_out(v)
