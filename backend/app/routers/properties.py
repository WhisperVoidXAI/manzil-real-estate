import math
import random
from datetime import datetime, timedelta

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, or_, select

from ..ai.insights import describe, score_lead
from ..ai.nlsearch import parse_query
from ..ai.valuation import Features, registry
from ..deps import DB, CurrentUser, Manager, MaybeUser, audit
from ..geo import BY_KEY
from ..models import (
    Favorite,
    Lead,
    ListingType,
    Property,
    PropertyKind,
    PropertyStatus,
    Role,
    User,
    Viewing,
    utcnow,
)
from ..schemas import (
    InquiryIn,
    LeadOut,
    Page,
    PropertyCard,
    PropertyIn,
    PropertyOut,
    PropertyPatch,
    SearchOut,
    ValuationOut,
)
from ..serializers import lead_out, property_card, property_out
from ..services import (
    PUBLIC_STATUSES,
    admins,
    commit,
    get_managed_property,
    notify,
    scope_properties,
    valuation_model,
)
from .ai import valuation_response

router = APIRouter(prefix="/api", tags=["properties"])

SORTS = {
    "newest": Property.created_at.desc(),
    "price_asc": Property.price.asc(),
    "price_desc": Property.price.desc(),
    "area_desc": Property.area_sqm.desc(),
    "popular": Property.views.desc(),
}


def _favorites(db, user: User | None) -> set[int]:
    if user is None:
        return set()
    return set(db.scalars(select(Favorite.property_id).where(Favorite.user_id == user.id)))


@router.get("/properties", response_model=SearchOut)
def search(
    db: DB,
    user: MaybeUser,
    q: str | None = Query(default=None, max_length=300, description="Natural-language query (Arabic or English)"),
    listing: ListingType | None = None,
    kind: PropertyKind | None = None,
    district: str | None = None,
    min_price: float | None = None,
    max_price: float | None = None,
    min_bedrooms: int | None = None,
    min_area: float | None = None,
    furnished: bool | None = None,
    amenities: list[str] = Query(default=[]),
    min_parking: int | None = None,
    min_year: int | None = None,
    bbox: str | None = Query(default=None, description="south,west,north,east"),
    sort: str = "newest",
    page: int = Query(default=1, ge=1),
    size: int = Query(default=12, ge=1, le=60),
) -> SearchOut:
    filters = {
        k: v
        for k, v in dict(
            listing=listing.value if listing else None,
            kind=kind.value if kind else None,
            district=district,
            min_price=min_price,
            max_price=max_price,
            min_bedrooms=min_bedrooms,
            min_area=min_area,
            furnished=furnished,
            amenities=amenities or None,
            min_parking=min_parking,
            min_year=min_year,
        ).items()
        if v is not None
    }
    understood: list[dict] = []
    if q:
        parsed = parse_query(q)
        understood = [c.__dict__ for c in parsed.chips]
        for key, value in parsed.filters().items():
            if key == "sort":
                sort = value if sort == "newest" else sort
            elif key != "keywords":
                filters.setdefault(key, value)  # explicit parameters win over the parsed text

    stmt = select(Property).where(Property.status.in_(PUBLIC_STATUSES))
    if "listing" in filters:
        stmt = stmt.where(Property.listing == ListingType(filters["listing"]))
    if "kind" in filters:
        stmt = stmt.where(Property.kind == PropertyKind(filters["kind"]))
    if "district" in filters:
        stmt = stmt.where(Property.district == filters["district"])
    if "min_price" in filters:
        stmt = stmt.where(Property.price >= filters["min_price"])
    if "max_price" in filters:
        stmt = stmt.where(Property.price <= filters["max_price"])
    if "min_bedrooms" in filters:
        stmt = stmt.where(Property.bedrooms >= filters["min_bedrooms"])
    if "min_area" in filters:
        stmt = stmt.where(Property.area_sqm >= filters["min_area"])
    if "furnished" in filters:
        stmt = stmt.where(Property.furnished.is_(filters["furnished"]))
    if "min_parking" in filters:
        stmt = stmt.where(Property.parking >= filters["min_parking"])
    if "min_year" in filters:
        stmt = stmt.where(Property.year_built >= filters["min_year"])
    if bbox:
        try:
            south, west, north, east = (float(x) for x in bbox.split(","))
        except ValueError as exc:
            raise HTTPException(422, "bbox must be south,west,north,east") from exc
        stmt = stmt.where(Property.lat.between(south, north), Property.lng.between(west, east))

    rows = list(db.scalars(stmt.order_by(SORTS.get(sort, SORTS["newest"]), Property.id.desc())))
    wanted = set(filters.get("amenities") or [])
    if wanted:  # JSON array column: filter in Python to stay portable across databases
        rows = [p for p in rows if wanted.issubset(p.amenities or [])]
    total = len(rows)
    chunk = rows[(page - 1) * size : page * size]
    favs = _favorites(db, user)
    models = {lt: valuation_model(db, lt) for lt in ("sale", "rent")}
    return SearchOut(
        items=[property_card(p, models[p.listing.value], favs) for p in chunk],
        total=total,
        page=page,
        pages=max(1, math.ceil(total / size)),
        understood=understood,
        filters=filters,
    )


@router.get("/properties/featured", response_model=list[PropertyCard])
def featured(db: DB, user: MaybeUser, limit: int = Query(default=8, le=24)) -> list[PropertyCard]:
    rows = db.scalars(
        select(Property)
        .where(Property.status == PropertyStatus.active, Property.featured.is_(True))
        .order_by(Property.views.desc())
        .limit(limit)
    )
    favs = _favorites(db, user)
    models = {lt: valuation_model(db, lt) for lt in ("sale", "rent")}
    return [property_card(p, models[p.listing.value], favs) for p in rows]


@router.get("/properties/{property_id}", response_model=PropertyOut)
def get_property(property_id: int, db: DB, user: MaybeUser) -> PropertyOut:
    p = db.get(Property, property_id)
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Property not found")
    manages = user is not None and (user.role == Role.admin or user.id in (p.owner_id, p.agent_id))
    if p.status not in PUBLIC_STATUSES and not manages:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Property not found")
    if not manages:
        p.views += 1
        db.commit()
    return property_out(db, p, user, _favorites(db, user))


@router.get("/properties/{property_id}/valuation", response_model=ValuationOut)
def property_valuation(property_id: int, db: DB) -> ValuationOut:
    p = db.get(Property, property_id)
    if p is None or p.status == PropertyStatus.draft:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Property not found")
    model = valuation_model(db, p.listing.value)
    estimate = model.estimate(Features.of(p), p.listing.value, exclude_id=p.id)
    return valuation_response(db, estimate, Features.of(p), p.listing.value, p.price)


@router.get("/properties/{property_id}/similar", response_model=list[PropertyCard])
def similar(property_id: int, db: DB, user: MaybeUser, limit: int = Query(default=4, le=12)) -> list[PropertyCard]:
    p = db.get(Property, property_id)
    if p is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Property not found")
    model = valuation_model(db, p.listing.value)
    ids = [c.id for c in model.comparables(Features.of(p), exclude_id=p.id, k=limit * 3)]
    rows = {x.id: x for x in db.scalars(select(Property).where(Property.id.in_(ids)))}
    picks = [rows[i] for i in ids if i in rows and rows[i].status in PUBLIC_STATUSES][:limit]
    favs = _favorites(db, user)
    return [property_card(x, model, favs) for x in picks]


# ── Favourites ──────────────────────────────────────────────────────────


@router.post("/properties/{property_id}/favorite", status_code=204)
def add_favorite(property_id: int, db: DB, user: CurrentUser) -> None:
    if db.get(Property, property_id) is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Property not found")
    exists = db.scalar(select(Favorite).where(Favorite.user_id == user.id, Favorite.property_id == property_id))
    if not exists:
        db.add(Favorite(user_id=user.id, property_id=property_id))
        db.commit()


@router.delete("/properties/{property_id}/favorite", status_code=204)
def remove_favorite(property_id: int, db: DB, user: CurrentUser) -> None:
    fav = db.scalar(select(Favorite).where(Favorite.user_id == user.id, Favorite.property_id == property_id))
    if fav:
        db.delete(fav)
        db.commit()


@router.get("/me/favorites", response_model=list[PropertyCard])
def my_favorites(db: DB, user: CurrentUser) -> list[PropertyCard]:
    rows = db.scalars(
        select(Property).join(Favorite, Favorite.property_id == Property.id).where(Favorite.user_id == user.id)
    )
    models = {lt: valuation_model(db, lt) for lt in ("sale", "rent")}
    return [property_card(p, models[p.listing.value], {p.id}) for p in rows]


# ── Inquiries (public lead capture) ─────────────────────────────────────


@router.post("/properties/{property_id}/inquiries", response_model=LeadOut, status_code=201)
def inquire(property_id: int, body: InquiryIn, db: DB, user: MaybeUser) -> LeadOut:
    p = db.get(Property, property_id)
    if p is None or p.status not in PUBLIC_STATUSES:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Property not found")
    if not body.email and not body.phone:
        raise HTTPException(422, "Leave an email or a phone number so the agent can reach you")
    if body.viewing_at and body.viewing_at < utcnow():
        raise HTTPException(422, "Pick a viewing time in the future")
    scored = score_lead(
        message=body.message, email=body.email, phone=body.phone, budget=body.budget, price=p.price, source=body.source
    )
    lead = Lead(
        property_id=p.id,
        agent_id=p.agent_id,
        name=body.name,
        email=body.email,
        phone=body.phone,
        message=body.message,
        budget=body.budget,
        source=body.source,
        score=scored.score,
        score_reasons=scored.reasons,
    )
    db.add(lead)
    db.flush()
    if body.viewing_at:
        db.add(Viewing(lead_id=lead.id, property_id=p.id, agent_id=p.agent_id, starts_at=body.viewing_at))
    audit(db, user, "inquiry", "lead", lead.id, p.ref)
    title = f"New {scored.band} lead: {body.name}"
    text = f"{p.title_en} · score {scored.score}"
    for uid in {p.agent_id, p.owner_id} - {None}:
        notify(db, uid, "lead", title, text, f"/app/leads?open={lead.id}")
    commit(db)
    db.refresh(lead)
    return lead_out(lead)


# ── Management ──────────────────────────────────────────────────────────


@router.get("/manage/properties", response_model=Page[PropertyCard])
def manage_list(
    db: DB,
    user: Manager,
    status_: PropertyStatus | None = Query(default=None, alias="status"),
    listing: ListingType | None = None,
    q: str | None = None,
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
) -> Page[PropertyCard]:
    stmt = scope_properties(select(Property), user)
    if status_:
        stmt = stmt.where(Property.status == status_)
    if listing:
        stmt = stmt.where(Property.listing == listing)
    if q:
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Property.title_en.ilike(like), Property.title_ar.ilike(like), Property.ref.ilike(like)))
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(
        stmt.order_by(Property.created_at.desc(), Property.id.desc()).offset((page - 1) * size).limit(size)
    )
    models = {lt: valuation_model(db, lt) for lt in ("sale", "rent")}
    return Page[PropertyCard](
        items=[property_card(p, models[p.listing.value]) for p in rows],
        total=total,
        page=page,
        pages=max(1, math.ceil(total / size)),
    )


def _next_ref(db) -> str:
    last = db.scalar(select(func.max(Property.id))) or 0
    return f"MZ-{last + 1001:05d}"


@router.post("/manage/properties", response_model=PropertyOut, status_code=201)
def create_property(body: PropertyIn, db: DB, user: Manager) -> PropertyOut:
    owner_id = body.owner_id if user.role in (Role.admin, Role.agent) and body.owner_id else user.id
    owner = db.get(User, owner_id)
    if owner is None or owner.role not in (Role.owner, Role.admin):
        raise HTTPException(422, "owner_id must be an owner account")
    agent_id = body.agent_id if body.agent_id else (user.id if user.role == Role.agent else None)
    if agent_id is not None:
        agent = db.get(User, agent_id)
        if agent is None or agent.role != Role.agent:
            raise HTTPException(422, "agent_id must be an agent account")
    center = BY_KEY[body.district]
    rng = random.Random(f"{body.district}{body.area_sqm}{body.price}")
    data = body.model_dump(
        exclude={"owner_id", "agent_id", "lat", "lng", "title_en", "title_ar", "description_en", "description_ar"}
    )
    p = Property(
        **data,
        ref=_next_ref(db),
        owner_id=owner_id,
        agent_id=agent_id,
        lat=body.lat if body.lat is not None else center.lat + rng.uniform(-0.006, 0.006),
        lng=body.lng if body.lng is not None else center.lng + rng.uniform(-0.006, 0.006),
        title_en="",
        title_ar="",
    )
    copy = describe(p)  # the AI copywriter fills in anything left blank
    p.title_en = body.title_en or copy["title_en"]
    p.title_ar = body.title_ar or copy["title_ar"]
    p.description_en = body.description_en or copy["description_en"]
    p.description_ar = body.description_ar or copy["description_ar"]
    db.add(p)
    db.flush()
    audit(db, user, "create", "property", p.id, p.ref)
    if user.role != Role.admin:
        for uid in admins(db):
            notify(db, uid, "listing", f"New listing {p.ref}", p.title_en, f"/properties/{p.id}")
    commit(db)
    registry.invalidate()
    return property_out(db, p, user)


@router.patch("/manage/properties/{property_id}", response_model=PropertyOut)
def update_property(property_id: int, body: PropertyPatch, db: DB, user: Manager) -> PropertyOut:
    p = get_managed_property(db, user, property_id)
    changes = body.model_dump(exclude_unset=True)
    if "featured" in changes and user.role != Role.admin:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only an admin can feature listings")
    if "agent_id" in changes and changes["agent_id"] is not None:
        agent = db.get(User, changes["agent_id"])
        if agent is None or agent.role != Role.agent:
            raise HTTPException(422, "agent_id must be an agent account")
    old_price = p.price
    for key, value in changes.items():
        setattr(p, key, value)
    if changes.get("status") in (PropertyStatus.sold, PropertyStatus.rented) and p.closed_at is None:
        p.closed_at = utcnow()
        p.closed_price = p.closed_price or p.price
    audit(db, user, "update", "property", p.id, ",".join(sorted(changes)))
    if "price" in changes and changes["price"] < old_price:
        fans = db.scalars(select(Favorite.user_id).where(Favorite.property_id == p.id))
        drop = round((1 - changes["price"] / old_price) * 100)
        for uid in fans:
            notify(
                db,
                uid,
                "price_drop",
                f"Price drop −{drop}%: {p.title_en}",
                f"Now {p.price:,.0f} JOD",
                f"/properties/{p.id}",
            )
    commit(db)
    registry.invalidate()
    return property_out(db, p, user)


@router.delete("/manage/properties/{property_id}", status_code=204)
def archive_property(property_id: int, db: DB, user: Manager) -> None:
    """Listings are archived rather than deleted so leases, leads and history stay intact."""
    p = get_managed_property(db, user, property_id)
    p.status = PropertyStatus.archived
    audit(db, user, "archive", "property", p.id, p.ref)
    db.commit()
    registry.invalidate()


@router.get("/manage/properties/{property_id}/stats")
def property_stats(property_id: int, db: DB, user: Manager) -> dict:
    p = get_managed_property(db, user, property_id)
    since = utcnow() - timedelta(days=30)
    leads = list(db.scalars(select(Lead).where(Lead.property_id == p.id)))
    return {
        "views": p.views,
        "favorites": db.scalar(select(func.count()).where(Favorite.property_id == p.id)) or 0,
        "leads": len(leads),
        "leads_30d": sum(1 for lead in leads if lead.created_at >= since),
        "days_on_market": (utcnow() - p.created_at).days if p.closed_at is None else (p.closed_at - p.created_at).days,
        "listed_at": datetime.isoformat(p.created_at),
    }
