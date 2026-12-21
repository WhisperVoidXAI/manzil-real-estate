from collections import Counter, defaultdict
from datetime import date, timedelta
from statistics import median

from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from ..ai.insights import tenant_risk
from ..ai.valuation import Features
from ..deps import DB, CurrentUser
from ..geo import BY_KEY, DISTRICTS
from ..models import (
    AuditEvent,
    Lead,
    LeadStage,
    Lease,
    LeaseStatus,
    ListingType,
    MaintenanceRequest,
    MaintenanceStatus,
    Priority,
    Property,
    PropertyStatus,
    Role,
    utcnow,
)
from ..serializers import lease_out, maintenance_out
from ..services import (
    MARKET_STATUSES,
    apply_late_fees,
    installment_state,
    scope_leads,
    scope_leases,
    scope_maintenance,
    scope_properties,
    valuation_model,
)

router = APIRouter(prefix="/api", tags=["analytics"])


def _month_key(d: date) -> str:
    return f"{d.year}-{d.month:02d}"


def _last_months(today: date, n: int) -> list[str]:
    keys, y, m = [], today.year, today.month
    for _ in range(n):
        keys.append(f"{y}-{m:02d}")
        m -= 1
        if m == 0:
            y, m = y - 1, 12
    return keys[::-1]


@router.get("/dashboard")
def dashboard(db: DB, user: CurrentUser) -> dict:
    today = date.today()
    now = utcnow()
    if user.role == Role.tenant:
        return _tenant_dashboard(db, user, today)

    props = list(db.scalars(scope_properties(select(Property), user).where(Property.status != PropertyStatus.archived)))
    leases = list(
        db.scalars(
            scope_leases(select(Lease), user).options(
                selectinload(Lease.installments), selectinload(Lease.property).selectinload(Property.owner)
            )
        )
    )
    for lease in leases:
        apply_late_fees(lease.installments, today)
    db.commit()
    active = [lease for lease in leases if lease.status == LeaseStatus.active]
    leads = list(db.scalars(scope_leads(select(Lead), user)))
    requests = list(db.scalars(scope_maintenance(select(MaintenanceRequest), user)))

    # Collections, last 12 months
    months = _last_months(today, 12)
    billed: dict[str, float] = defaultdict(float)
    collected: dict[str, float] = defaultdict(float)
    aging = {"0_30": 0.0, "31_60": 0.0, "61_90": 0.0, "90_plus": 0.0}
    for lease in leases:
        for i in lease.installments:
            if i.due_date <= today:
                billed[_month_key(i.due_date)] += i.amount + i.late_fee
                if i.paid_at:
                    collected[_month_key(i.due_date)] += i.paid_amount
                outstanding = i.amount + i.late_fee - i.paid_amount
                if outstanding > 0.01:
                    days = (today - i.due_date).days
                    bucket = "0_30" if days <= 30 else "31_60" if days <= 60 else "61_90" if days <= 90 else "90_plus"
                    aging[bucket] += outstanding
    collections = [{"month": k, "billed": round(billed[k], 2), "collected": round(collected[k], 2)} for k in months]
    last3 = months[-3:]
    billed3 = sum(billed[k] for k in last3)
    collection_rate = round(sum(collected[k] for k in last3) / billed3 * 100, 1) if billed3 else None

    # Occupancy is measured over units under management: rentals that have (or had) a lease with us.
    managed_ids = {lease.property_id for lease in leases}
    rentals = [
        p for p in props if p.listing == ListingType.rent and (p.id in managed_ids or p.status == PropertyStatus.rented)
    ]
    leased_ids = {lease.property_id for lease in active}
    occupancy = round(len([p for p in rentals if p.id in leased_ids]) / len(rentals) * 100, 1) if rentals else None
    by_district: dict[str, dict] = defaultdict(lambda: {"leased": 0, "vacant": 0})
    for p in rentals:
        by_district[p.district]["leased" if p.id in leased_ids else "vacant"] += 1

    sale_model = valuation_model(db, "sale")
    for_sale = [
        p
        for p in props
        if p.listing == ListingType.sale and p.status in (PropertyStatus.active, PropertyStatus.under_offer)
    ]
    portfolio_value = sum(sale_model.quick(Features.of(p), "sale") for p in for_sale)

    stage_counts = Counter(lead.stage.value for lead in leads)
    closed = stage_counts["won"] + stage_counts["lost"]
    week_ago = now - timedelta(days=7)

    insights = _insights(db, props, active, leads, requests, today, now)
    risky = sorted((lease_out(lease, today) for lease in active), key=lambda x: (-x.arrears, -x.risk["score"]))[:5]
    open_requests = [m for m in requests if m.status != MaintenanceStatus.resolved]

    activity_stmt = select(AuditEvent).order_by(AuditEvent.created_at.desc(), AuditEvent.id.desc()).limit(8)
    if user.role != Role.admin:
        activity_stmt = activity_stmt.where(AuditEvent.user_id == user.id)
    activity = [
        {
            "id": e.id,
            "user": e.user.name if e.user else None,
            "action": e.action,
            "entity": e.entity,
            "entity_id": e.entity_id,
            "detail": e.detail,
            "at": e.created_at,
        }
        for e in db.scalars(activity_stmt)
    ]

    return {
        "role": user.role.value,
        "kpis": {
            "listings": len([p for p in props if p.status in (PropertyStatus.active, PropertyStatus.under_offer)]),
            "portfolio_value": round(portfolio_value, -3),
            "occupancy": occupancy,
            "rent_roll": round(sum(lease.monthly_rent for lease in active), 2),
            "collection_rate": collection_rate,
            "arrears": round(sum(aging.values()), 2),
            "open_maintenance": len(open_requests),
            "urgent_maintenance": sum(1 for m in open_requests if m.priority == Priority.urgent),
            "new_leads_7d": sum(1 for lead in leads if lead.created_at >= week_ago),
            "conversion": round(stage_counts["won"] / closed * 100, 1) if closed else None,
            "pipeline_value": round(
                sum(
                    lead.property.price
                    for lead in leads
                    if lead.stage == LeadStage.offer and lead.property.listing == ListingType.sale
                ),
                -3,
            ),
            "active_leases": len(active),
        },
        "collections": collections,
        "aging": {k: round(v, 2) for k, v in aging.items()},
        "funnel": [{"stage": s.value, "count": stage_counts[s.value]} for s in LeadStage],
        "occupancy_by_district": [
            {"district": k, **v}
            for k, v in sorted(by_district.items(), key=lambda kv: -(kv[1]["leased"] + kv[1]["vacant"]))
        ][:8],
        "top_listings": [
            {
                "id": p.id,
                "title_en": p.title_en,
                "title_ar": p.title_ar,
                "views": p.views,
                "price": p.price,
                "listing": p.listing.value,
                "photo": p.photos[0] if p.photos else None,
            }
            for p in sorted(props, key=lambda x: -x.views)[:5]
        ],
        "watchlist": [x.model_dump() for x in risky],
        "maintenance": [
            maintenance_out(m, now).model_dump()
            for m in sorted(open_requests, key=lambda m: (list(Priority).index(m.priority) * -1, m.created_at))[:5]
        ],
        "insights": insights,
        "activity": activity,
    }


def _n(count: int, one: str, many: str) -> str:
    return f"{count} {one if count == 1 else many}"


def _ar(count: int, one: str, two: str, few: str, many: str) -> str:
    """Arabic counted noun: 1 and 2 have their own forms, 3–10 take the plural, 11+ the singular."""
    if count == 1:
        return one
    if count == 2:
        return two
    return f"{count} {few if 3 <= count % 100 <= 10 else many}"


def _insights(db, props, active, leads, requests, today, now) -> list[dict]:
    """Actionable, explainable observations generated from the portfolio data."""
    out: list[dict] = []
    models = {lt: valuation_model(db, lt) for lt in ("sale", "rent")}
    over = []
    for p in props:
        if p.status != PropertyStatus.active:
            continue
        est = models[p.listing.value].quick(Features.of(p), p.listing.value)
        gap = (p.price / est - 1) * 100 if est else 0
        days = (now - p.created_at).days
        if gap > 12 and days > 30:
            over.append((p, round(gap), days))
    if over:
        over.sort(key=lambda t: -t[1])
        p, gap, days = over[0]
        out.append(
            {
                "kind": "pricing",
                "tone": "amber",
                "count": len(over),
                "property_id": p.id,
                "title_en": _n(len(over), "listing", "listings") + " priced above market",
                "title_ar": _ar(len(over), "عقار واحد", "عقاران", "عقارات", "عقارًا") + " بسعر أعلى من السوق",
                "body_en": f"{p.ref} is {gap}% above its AI valuation after {days} days on market. "
                "A price review could shorten time to deal.",
                "body_ar": f"العقار {p.ref} أعلى من تقييمه الذكي بنسبة {gap}% بعد {days} يومًا في السوق. "
                "مراجعة السعر قد تُسرّع إتمام الصفقة.",
            }
        )
    risky = [lease for lease in active if tenant_risk(lease.installments, today)["band"] == "high"]
    if risky:
        out.append(
            {
                "kind": "risk",
                "tone": "red",
                "count": len(risky),
                "title_en": _n(len(risky), "tenant", "tenants") + " at high payment risk",
                "title_ar": _ar(len(risky), "مستأجر واحد", "مستأجران", "مستأجرين", "مستأجرًا") + " بمخاطر دفع عالية",
                "body_en": "Late payments and open arrears. Reach out before the next due date.",
                "body_ar": "تأخر في الدفع ومتأخرات مفتوحة. تواصل معهم قبل موعد الاستحقاق القادم.",
            }
        )
    stale = [lead for lead in leads if lead.stage == LeadStage.new and (now - lead.created_at).days >= 2]
    if stale:
        out.append(
            {
                "kind": "leads",
                "tone": "brand",
                "count": len(stale),
                "title_en": _n(len(stale), "new lead", "new leads") + " waiting over 48h",
                "title_ar": _ar(len(stale), "عميل جديد", "عميلان جديدان", "عملاء جدد", "عميلًا جديدًا")
                + " بانتظار الرد منذ أكثر من 48 ساعة",
                "body_en": "Leads contacted within a day convert far better. Start with the hottest ones.",
                "body_ar": "العملاء الذين يُتواصل معهم خلال يوم تكون فرص تحويلهم أعلى. ابدأ بالأعلى تقييمًا.",
            }
        )
    expiring = [lease for lease in active if 0 <= (lease.end_date - today).days <= 60]
    if expiring:
        out.append(
            {
                "kind": "renewals",
                "tone": "green",
                "count": len(expiring),
                "title_en": _n(len(expiring), "lease ends", "leases end") + " within 60 days",
                "title_ar": _ar(len(expiring), "عقد واحد", "عقدان", "عقود", "عقدًا") + " تنتهي خلال 60 يومًا",
                "body_en": "Offer renewals early to avoid vacancy.",
                "body_ar": "اعرض التجديد مبكرًا لتجنّب فترات الشغور.",
            }
        )
    late = [
        m
        for m in requests
        if m.status != MaintenanceStatus.resolved
        and m.priority in (Priority.urgent, Priority.high)
        and (now - m.created_at).total_seconds() > (4 if m.priority == Priority.urgent else 24) * 3600
    ]
    if late:
        out.append(
            {
                "kind": "sla",
                "tone": "red",
                "count": len(late),
                "title_en": _n(len(late), "maintenance request", "maintenance requests") + " past the SLA",
                "title_ar": _ar(len(late), "طلب صيانة واحد", "طلبا صيانة", "طلبات صيانة", "طلب صيانة")
                + " تجاوزت مهلة الاستجابة",
                "body_en": "High-priority issues are waiting longer than promised.",
                "body_ar": "طلبات عالية الأولوية تنتظر أكثر من المهلة المتفق عليها.",
            }
        )
    return out


def _tenant_dashboard(db, user, today: date) -> dict:
    leases = list(db.scalars(select(Lease).where(Lease.tenant_id == user.id).options(selectinload(Lease.installments))))
    for lease in leases:
        apply_late_fees(lease.installments, today)
    db.commit()
    active = [lease for lease in leases if lease.status == LeaseStatus.active]
    upcoming = []
    for lease in active:
        for i in lease.installments:
            state = installment_state(i, today)
            if state in ("overdue", "due", "upcoming", "partial"):
                upcoming.append(
                    {
                        "id": i.id,
                        "lease_id": lease.id,
                        "due_date": i.due_date,
                        "state": state,
                        "amount": round(i.amount + i.late_fee - i.paid_amount, 2),
                    }
                )
    upcoming.sort(key=lambda x: x["due_date"])
    now = utcnow()
    requests = db.scalars(
        select(MaintenanceRequest)
        .where(MaintenanceRequest.reported_by == user.id)
        .order_by(MaintenanceRequest.created_at.desc())
        .limit(6)
    )
    return {
        "role": "tenant",
        "leases": [lease_out(lease, today, detail=True).model_dump() for lease in active],
        "upcoming": upcoming[:6],
        "requests": [maintenance_out(m, now).model_dump() for m in requests],
    }


def recent_ids(rows, today: date) -> set[int]:
    return {p.id for p in rows if (today - p.created_at.date()).days <= 180}


@router.get("/market")
def market(db: DB) -> dict:
    """Public market report per district: prices per m², rents, gross yields and the 12-month trend."""
    rows = list(db.scalars(select(Property).where(Property.status.in_(MARKET_STATUSES))))
    today = date.today()
    months = _last_months(today, 12)
    stats = []
    # Quality-adjusted (hedonic) index: the model has no time input, so the ratio of each deal to the
    # model's estimate isolates price movement from differences in size, age, floor or finish.
    sale_model = valuation_model(db, "sale")
    ratios: dict[int, float] = {}
    for p in rows:
        if p.listing == ListingType.sale:
            est = sale_model.quick(Features.of(p), "sale")
            if est > 0:
                ratios[p.id] = (p.closed_price or p.price) / est
    index: dict[str, list[float]] = defaultdict(list)
    fresh = recent_ids(rows, today)
    all_recent = [r for pid, r in ratios.items() if pid in fresh]
    all_older = [r for pid, r in ratios.items() if pid not in fresh]
    market_trend = median(all_recent) / median(all_older) - 1 if all_recent and all_older else 0.0
    for d in DISTRICTS:
        sale = [
            p for p in rows if p.district == d.key and p.listing == ListingType.sale and p.kind.value == "apartment"
        ]
        rent = [
            p for p in rows if p.district == d.key and p.listing == ListingType.rent and p.kind.value == "apartment"
        ]
        sale_ppsqm = [(p.closed_price or p.price) / p.area_sqm for p in sale]
        rent_ppsqm = [(p.closed_price or p.price) / p.area_sqm for p in rent]
        district_sales = [p for p in rows if p.district == d.key and p.id in ratios]
        recent = [ratios[p.id] for p in district_sales if (today - p.created_at.date()).days <= 180]
        older = [ratios[p.id] for p in district_sales if (today - p.created_at.date()).days > 180]
        trend = None
        if len(recent) >= 3 and len(older) >= 3:
            # Shrink thin district samples toward the city-wide trend (empirical-Bayes style).
            n = min(len(recent), len(older))
            raw = median(recent) / median(older) - 1
            trend = round((n * raw + 12 * market_trend) / (n + 12) * 100, 1)
        s_med = median(sale_ppsqm) if sale_ppsqm else None
        r_med = median(rent_ppsqm) if rent_ppsqm else None
        stats.append(
            {
                "district": d.key,
                "name_en": d.name_en,
                "name_ar": d.name_ar,
                "lat": d.lat,
                "lng": d.lng,
                "listings": sum(
                    1
                    for p in rows
                    if p.district == d.key and p.status in (PropertyStatus.active, PropertyStatus.under_offer)
                ),
                "sale_ppsqm": round(s_med) if s_med else None,
                "rent_ppsqm": round(r_med, 2) if r_med else None,
                "gross_yield": round(r_med * 12 / s_med * 100, 2) if s_med and r_med else None,
                "trend_pct": trend,
            }
        )
    for p in rows:
        if p.id in ratios:
            index[_month_key(p.created_at.date())].append(ratios[p.id])
    apartments = [
        (p.closed_price or p.price) / p.area_sqm
        for p in rows
        if p.listing == ListingType.sale and p.kind.value == "apartment"
    ]
    base = median(apartments) if apartments else 0
    overall = median(ratios.values()) if ratios else 1
    series = []
    for n, k in enumerate(months):  # 3-month rolling window smooths thin months
        window = [r for m in months[max(0, n - 2) : n + 1] for r in index.get(m, [])]
        series.append({"month": k, "sale_ppsqm": round(base * median(window) / overall) if len(window) >= 4 else None})
    stats.sort(key=lambda s: -(s["sale_ppsqm"] or 0))
    kinds = Counter(p.kind.value for p in rows if p.status in (PropertyStatus.active, PropertyStatus.under_offer))
    return {
        "districts": stats,
        "index": series,
        "mix": [{"kind": k, "count": v} for k, v in kinds.most_common()],
        "totals": {
            "active": sum(kinds.values()),
            "for_sale": sum(1 for p in rows if p.listing == ListingType.sale and p.status == PropertyStatus.active),
            "for_rent": sum(1 for p in rows if p.listing == ListingType.rent and p.status == PropertyStatus.active),
            "districts": len(BY_KEY),
        },
    }
