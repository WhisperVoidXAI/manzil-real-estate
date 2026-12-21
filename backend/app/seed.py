"""Realistic demo data for the Amman market: ~640 listings, leases with payment histories,
a sales pipeline, maintenance requests and notifications. Deterministic (fixed random seed)."""

import math
import random
from datetime import date, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from .ai.insights import describe, score_lead, triage
from .geo import AMENITIES, DISTRICTS
from .models import (
    AuditEvent,
    Favorite,
    Installment,
    Lead,
    LeadStage,
    Lease,
    LeaseStatus,
    ListingType,
    MaintenanceRequest,
    MaintenanceStatus,
    Notification,
    Priority,
    Property,
    PropertyKind,
    PropertyStatus,
    Role,
    User,
    Viewing,
    ViewingStatus,
)
from .security import hash_password
from .services import add_months, apply_late_fees, build_schedule

DEMO_PASSWORD = "manzil12345"

U = "https://images.unsplash.com/photo-{}?auto=format&fit=crop&w=1200&q=70"
PHOTOS = {
    "house": [
        "1600596542815-ffad4c1539a9",
        "1600585154340-be6161a56a0c",
        "1564013799919-ab600027ffc6",
        "1512917774080-9991f1c4c750",
        "1568605114967-8130f3a36994",
        "1580587771525-78b9dba3b914",
        "1613490493576-7fde63acd811",
        "1600047509807-ba8f99d2cdde",
    ],
    "building": ["1545324418-cc1a3fa10c00", "1460317442991-0ec209397118", "1486406146926-c627a92ad1ab"],
    "interior": [
        "1600607687939-ce8a6c25118c",
        "1502672260266-1c1ef2d93688",
        "1522708323590-d24dbb6b0267",
        "1560448204-e02f11c3d0e2",
        "1493809842364-78817add7ffb",
        "1484154218962-a197022b5858",
        "1505691938895-1758d7feb511",
        "1586023492125-27b2c045efd7",
        "1600210492486-724fe5c67fb0",
        "1600566753190-17f0baa2a6c3",
        "1600573472550-8090b5e0745e",
        "1616594039964-ae9021a400a0",
        "1618221195710-dd6b41faaea6",
        "1574362848149-11496d93a7c7",
    ],
    "office": ["1497366216548-37526070297c", "1497366811353-6870744d04b2", "1524758631624-e2822e304c36"],
    "shop": ["1441986300917-64674bd600d8", "1555529669-e69e7aa0ba9a"],
    "land": ["1500382017468-9049fed747ef", "1500076656116-558758c991c1"],
}

AGENTS = [
    ("Omar Khalil", "agent@manzil.dev"),
    ("Sara Nasser", "sara@manzil.dev"),
    ("Yousef Amin", "yousef@manzil.dev"),
    ("Rana Saleh", "rana@manzil.dev"),
]
OWNERS = [
    ("Khaled Mansour", "owner@manzil.dev"),
    ("Huda Al-Masri", "huda@manzil.dev"),
    ("Tariq Haddad", "tariq@manzil.dev"),
    ("Nadia Qasem", "nadia@manzil.dev"),
    ("Faisal Obeidat", "faisal@manzil.dev"),
    ("Layla Zoubi", "layla@manzil.dev"),
]
FIRST = [
    "Ahmad",
    "Mohammad",
    "Lina",
    "Rami",
    "Dana",
    "Zaid",
    "Noor",
    "Hala",
    "Bassam",
    "Reem",
    "Fadi",
    "Maya",
    "Samer",
    "Jana",
    "Hamza",
    "Tala",
    "Kareem",
    "Leen",
    "Osama",
    "Yara",
    "Mazen",
    "Aseel",
    "Nizar",
    "Ruba",
]
LAST = [
    "Odeh",
    "Khoury",
    "Abbadi",
    "Saleh",
    "Masri",
    "Hijazi",
    "Nimri",
    "Tamimi",
    "Rawashdeh",
    "Daoud",
    "Faraj",
    "Shami",
    "Halaseh",
    "Zreiqat",
    "Awamleh",
    "Bataineh",
]

KIND_WEIGHTS = [("apartment", 62), ("villa", 12), ("townhouse", 8), ("office", 8), ("shop", 5), ("land", 5)]
KIND_PPSQM = {"apartment": 1.0, "villa": 1.12, "townhouse": 1.06, "office": 1.08, "shop": 1.55, "land": 0.42}

MESSAGES = [
    ("Hi, is this still available? I'd like to arrange a viewing this week.", 3),
    ("We are a family of four relocating to Amman, ready to move fast. Cash buyer.", 4),
    ("Could you share more photos of the kitchen and the parking?", 1),
    ("مرحبا، هل العقار متاح؟ أرغب بزيارة للمعاينة يوم السبت.", 3),
    ("أنا جاد بالشراء ولدي موافقة البنك على التمويل، متى يمكنني المعاينة؟", 4),
    ("Just looking for now, maybe next year.", 0),
    ("Is the price negotiable? My budget is a bit lower.", 1),
    ("مجرد استفسار عن السعر والخدمات القريبة.", 0),
    ("Interested for my company — we need it from next month. Can we visit?", 3),
    ("I saw this on Instagram, please call me back.", 2),
]

MAINTENANCE = [
    ("Water leak under the kitchen sink", "Water is dripping from the pipe under the sink and the cabinet is wet."),
    ("No hot water", "The water heater stopped working since yesterday morning."),
    ("تسريب مياه من سقف الحمام", "يوجد تسريب واضح من السقف وبقعة رطوبة تكبر."),
    ("AC not cooling in the master bedroom", "The split unit runs but blows warm air."),
    ("Power socket sparks in the living room", "The socket sparks when anything is plugged in. Burning smell."),
    ("رائحة غاز في المطبخ", "نشم رائحة غاز قرب الطباخ منذ الصباح."),
    ("Front door lock is broken", "The key turns but the door does not lock."),
    ("صراصير في المطبخ", "ظهرت حشرات وصراصير في المطبخ خلال الأسبوع الماضي."),
    ("Elevator stopped working", "The building elevator is stuck on the 3rd floor."),
    ("Small crack in the bedroom wall paint", "Minor cosmetic crack, not urgent."),
    ("Central heating radiator not warming", "One radiator stays cold, the others are fine."),
    ("الغسالة لا تعمل", "الغسالة المرفقة مع الشقة متوقفة ولا تفتح."),
]


def _photos(rng: random.Random, kind: str) -> list[str]:
    if kind in ("villa", "townhouse"):
        main = [rng.choice(PHOTOS["house"])]
    elif kind == "apartment":
        main = [rng.choice(PHOTOS["building"] * 2 + PHOTOS["interior"])]
    else:
        main = [rng.choice(PHOTOS[kind])]
    pool = [x for x in PHOTOS["interior"] if x not in main]
    extra = rng.sample(pool, 3) if kind not in ("land", "shop") else rng.sample(PHOTOS[kind], 1)
    return [U.format(x) for x in main + extra]


def _true_value(rng: random.Random, p: dict, tier: float) -> float:
    """Ground truth the AVM has to learn: hedonic pricing plus market noise."""
    ppsqm = 880 * tier * KIND_PPSQM[p["kind"]]
    age = 2026 - p["year_built"]
    ppsqm *= math.exp(-0.011 * age)
    if p["kind"] in ("apartment", "office"):
        ppsqm *= 1 + min(p["floor"], 8) * 0.012
    ppsqm *= 1 + 0.035 * sum(1 for a in p["amenities"] if a in ("pool", "garden", "view", "gym", "security", "solar"))
    ppsqm *= 1.05 if p["furnished"] else 1.0
    ppsqm *= 1 + 0.02 * min(p["parking"], 3)
    ppsqm *= 1 - 0.0006 * max(0, p["area_sqm"] - 180) if p["kind"] == "apartment" else 1.0
    return ppsqm * p["area_sqm"] * math.exp(rng.gauss(0, 0.075))


def _make_listing(rng: random.Random, i: int, created: datetime) -> dict:
    kind = rng.choices([k for k, _ in KIND_WEIGHTS], [w for _, w in KIND_WEIGHTS])[0]
    district = rng.choices(DISTRICTS, [1.3 if d.tier > 1 else 1.0 for d in DISTRICTS])[0]
    listing = (
        "rent"
        if (kind in ("apartment", "office", "shop") and rng.random() < 0.45) or (kind == "villa" and rng.random() < 0.2)
        else "sale"
    )
    if kind == "land":
        listing = "sale"
    area = {
        "apartment": rng.randint(85, 260),
        "villa": rng.randint(320, 720),
        "townhouse": rng.randint(220, 380),
        "office": rng.randint(60, 320),
        "shop": rng.randint(35, 200),
        "land": rng.choice([500, 750, 900, 1000, 1500]),
    }[kind]
    bedrooms = {
        "apartment": max(1, min(5, round(area / 55))),
        "villa": rng.randint(4, 7),
        "townhouse": rng.randint(3, 5),
    }.get(kind, 0)
    bathrooms = max(1, bedrooms - rng.randint(0, 1)) if bedrooms else (1 if kind in ("office", "shop") else 0)
    amenity_pool = list(AMENITIES)
    if kind == "apartment":
        amenity_pool = [a for a in amenity_pool if a not in ("garden", "pool")] + ["garden"]
    elif kind in ("office", "shop"):
        amenity_pool = [a for a in amenity_pool if a not in ("garden", "pool", "maid_room", "balcony")]
    amenities = sorted(rng.sample(amenity_pool, rng.randint(2, 6))) if kind != "land" else []
    if kind == "villa" and rng.random() < 0.6:
        amenities = sorted(set(amenities) | {"pool", "garden"})
    p = {
        "kind": kind,
        "listing": listing,
        "district": district.key,
        "area_sqm": float(area),
        "bedrooms": bedrooms,
        "bathrooms": bathrooms,
        "floor": rng.randint(0, 9) if kind in ("apartment", "office") else 0,
        "year_built": rng.randint(1995, 2025) if kind != "land" else 2026,
        "furnished": kind in ("apartment", "villa") and rng.random() < (0.45 if listing == "rent" else 0.12),
        "parking": rng.randint(0, 3) if kind != "land" else 0,
        "amenities": amenities,
        "lat": district.lat + rng.uniform(-0.009, 0.009),
        "lng": district.lng + rng.uniform(-0.009, 0.009),
        "created_at": created,
    }
    value = _true_value(rng, p, district.tier)
    value *= math.exp(-0.055 * (datetime.now() - created).days / 365)  # ~5.5% yearly appreciation
    if listing == "rent":
        rent = value * rng.uniform(0.050, 0.064) / 12 * (1.18 if p["furnished"] else 1.0)
        p["price"] = float(round(rent / 10) * 10)
    else:
        p["price"] = float(round(value / 1000) * 1000)
    p["ref"] = f"MZ-{1001 + i:05d}"
    return p


def seed(db: Session) -> bool:
    if db.scalar(select(User).limit(1)):
        return False
    rng = random.Random(2026)
    today = date.today()
    now = datetime.now().replace(microsecond=0)
    pw = hash_password(DEMO_PASSWORD)

    admin = User(
        name="Lina Haddad", email="admin@manzil.dev", phone="+962 79 100 0001", password_hash=pw, role=Role.admin
    )
    agents = [
        User(name=n, email=e, phone=f"+962 79 2{k:02d} 4455", password_hash=pw, role=Role.agent)
        for k, (n, e) in enumerate(AGENTS)
    ]
    owners = [
        User(name=n, email=e, phone=f"+962 78 3{k:02d} 7788", password_hash=pw, role=Role.owner)
        for k, (n, e) in enumerate(OWNERS)
    ]
    tenants = [
        User(name="Ahmad Odeh", email="tenant@manzil.dev", phone="+962 77 500 1122", password_hash=pw, role=Role.tenant)
    ]
    used = {"Ahmad Odeh"}
    while len(tenants) < 60:
        name = f"{rng.choice(FIRST)} {rng.choice(LAST)}"
        if name in used:
            continue
        used.add(name)
        handle = name.lower().replace(" ", ".")
        tenants.append(
            User(
                name=name,
                email=f"{handle}@example.com",
                phone=f"+962 7{rng.randint(7, 9)} {rng.randint(100, 999)} {rng.randint(1000, 9999)}",
                password_hash=pw,
                role=Role.tenant,
            )
        )
    db.add_all([admin, *agents, *owners, *tenants])
    db.flush()

    # ── Listings ────────────────────────────────────────────────────────
    props: list[Property] = []
    for i in range(640):
        created = now - timedelta(days=rng.randint(1, 540), hours=rng.randint(0, 23))
        data = _make_listing(rng, i, created)
        owner = owners[0] if rng.random() < 0.16 else rng.choice(owners)
        agent = agents[0] if rng.random() < 0.3 else rng.choice(agents + [None])
        p = Property(
            **data,
            status=PropertyStatus.active,
            featured=False,
            owner_id=owner.id,
            agent_id=agent.id if agent else None,
            title_en="",
            title_ar="",
            photos=_photos(rng, data["kind"]),
            views=rng.randint(15, 900),
        )
        copy = describe(p)
        p.title_en, p.title_ar = copy["title_en"], copy["title_ar"]
        p.description_en, p.description_ar = copy["description_en"], copy["description_ar"]
        roll = rng.random()
        age_days = (now - created).days
        if p.listing == ListingType.sale and age_days > 45 and roll < 0.2:
            p.status = PropertyStatus.sold
            p.closed_at = created + timedelta(days=rng.randint(20, max(21, age_days - 1)))
            p.closed_price = round(p.price * rng.uniform(0.93, 1.0), -3)
        elif roll < 0.28:
            p.status = PropertyStatus.under_offer
        elif roll < 0.31:
            p.status = PropertyStatus.draft
        props.append(p)
    # A few listings priced well above market, so the pricing assistant has something to say.
    for p in rng.sample([p for p in props if p.status == PropertyStatus.active and p.listing == ListingType.sale], 9):
        p.price = round(p.price * rng.uniform(1.18, 1.35), -3)
    for p in sorted((p for p in props if p.status == PropertyStatus.active), key=lambda x: -x.views)[:14]:
        p.featured = True
    db.add_all(props)
    db.flush()

    # ── Leases with payment history ────────────────────────────────────
    rentals = [
        p
        for p in props
        if p.listing == ListingType.rent and p.status in (PropertyStatus.active, PropertyStatus.under_offer)
    ]
    rng.shuffle(rentals)
    demo_home = next(p for p in rentals if p.kind == PropertyKind.apartment and p.owner_id == owners[0].id)
    rentals.remove(demo_home)
    rentals.insert(0, demo_home)
    behaviour = {t.id: rng.choices(["good", "ok", "late"], [60, 28, 12])[0] for t in tenants}
    behaviour[tenants[0].id] = "good"
    leases: list[Lease] = []
    for n, p in enumerate(rentals[:78]):
        tenant = tenants[0] if n == 0 else tenants[1 + (n - 1) % (len(tenants) - 1)]
        months_ago = 5 if n == 0 else rng.randint(1, 16)
        start = add_months(date(today.year, today.month, 1), -months_ago)
        months = 12 if rng.random() < 0.8 else 24
        lease = Lease(
            ref=f"LS-{start:%Y}-{n + 1:04d}",
            property_id=p.id,
            tenant_id=tenant.id,
            start_date=start,
            end_date=add_months(start, months) - timedelta(days=1),
            monthly_rent=p.price,
            deposit=p.price,
            payment_day=1 if n == 0 else rng.choice([1, 1, 5, 10, 15]),
        )
        lease.installments = build_schedule(lease)
        style = behaviour[tenant.id]
        for inst in lease.installments:
            if inst.due_date > today:
                continue
            recent = (today - inst.due_date).days < 75
            if style == "late" and recent and rng.random() < 0.6:
                if rng.random() < 0.3:
                    inst.paid_amount = round(inst.amount * 0.5, 2)
                    inst.paid_at = inst.due_date + timedelta(days=rng.randint(3, 12))
                    inst.method = "cash"
                continue  # unpaid → arrears
            delay = {
                "good": rng.choice([-3, -1, 0, 0, 1, 2]),
                "ok": rng.choice([0, 2, 4, 7, 9]),
                "late": rng.choice([6, 11, 18, 25]),
            }[style]
            paid_at = min(today, inst.due_date + timedelta(days=delay))
            fee = round(inst.amount * 0.05, 2) if delay > 5 else 0.0
            inst.late_fee = fee
            inst.paid_amount = round(inst.amount + fee, 2)
            inst.paid_at = paid_at
            inst.method = rng.choice(["transfer", "cliq", "card", "cash", "cheque"])
        apply_late_fees(lease.installments, today)
        if lease.end_date < today:
            lease.status = LeaseStatus.ended
        else:
            p.status = PropertyStatus.rented
        leases.append(lease)
    db.add_all(leases)
    db.flush()

    # ── Sales pipeline ─────────────────────────────────────────────────
    public = [p for p in props if p.status in (PropertyStatus.active, PropertyStatus.under_offer)]
    stage_weights = [("new", 26), ("contacted", 22), ("viewing", 18), ("offer", 10), ("won", 9), ("lost", 15)]
    leads: list[Lead] = []
    for _ in range(170):
        p = rng.choice(public if rng.random() < 0.7 else [x for x in public if x.agent_id == agents[0].id])
        name = f"{rng.choice(FIRST)} {rng.choice(LAST)}"
        message, _intent = rng.choice(MESSAGES)
        stage = LeadStage(rng.choices([s for s, _ in stage_weights], [w for _, w in stage_weights])[0])
        if p.status == PropertyStatus.under_offer and stage in (LeadStage.new,):
            stage = LeadStage.offer
        created = now - timedelta(days=rng.randint(0, 120), hours=rng.randint(0, 23), minutes=rng.randint(0, 59))
        budget = (
            round(p.price * rng.uniform(0.75, 1.05), -2 if p.listing == ListingType.rent else -3)
            if rng.random() < 0.7
            else None
        )
        email = f"{name.lower().replace(' ', '.')}{rng.randint(1, 99)}@example.com" if rng.random() < 0.85 else None
        phone = (
            f"+962 7{rng.randint(7, 9)} {rng.randint(100, 999)} {rng.randint(1000, 9999)}"
            if rng.random() < 0.75
            else None
        )
        source = rng.choice(["website", "website", "website", "social", "phone", "referral", "walk_in"])
        scored = score_lead(message=message, email=email, phone=phone, budget=budget, price=p.price, source=source)
        lead = Lead(
            property_id=p.id,
            agent_id=p.agent_id,
            name=name,
            email=email,
            phone=phone or ("" if email else "+962 79 000 0000"),
            message=message,
            budget=budget,
            source=source,
            stage=stage,
            score=scored.score,
            score_reasons=scored.reasons,
            created_at=created,
            updated_at=min(now, created + timedelta(days=rng.randint(0, 10))),
            lost_reason=rng.choice(["Budget too low", "Chose another property", "No response"])
            if stage == LeadStage.lost
            else None,
        )
        leads.append(lead)
    db.add_all(leads)
    db.flush()

    viewings = []
    for lead in leads:
        if lead.stage in (LeadStage.viewing, LeadStage.offer, LeadStage.won):
            past = lead.created_at + timedelta(days=rng.randint(1, 6), hours=rng.randint(1, 5))
            if lead.stage == LeadStage.viewing and rng.random() < 0.55:
                start = (now + timedelta(days=rng.randint(0, 8))).replace(
                    hour=rng.choice([10, 11, 13, 15, 16, 17]), minute=rng.choice([0, 30]), second=0
                )
                if start < now:
                    start += timedelta(days=1)
                viewings.append(
                    Viewing(lead_id=lead.id, property_id=lead.property_id, agent_id=lead.agent_id, starts_at=start)
                )
            elif past < now:
                viewings.append(
                    Viewing(
                        lead_id=lead.id,
                        property_id=lead.property_id,
                        agent_id=lead.agent_id,
                        starts_at=past,
                        status=ViewingStatus.done,
                        feedback=rng.choice(
                            ["Loved the layout", "Concerned about parking", "Wants a second visit", "أعجبه الموقع"]
                        ),
                    )
                )
    db.add_all(viewings)

    # ── Maintenance ────────────────────────────────────────────────────
    active_leases = [lease for lease in leases if lease.status == LeaseStatus.active]
    requests = []
    for n in range(46):
        lease = active_leases[0] if n < 2 else rng.choice(active_leases)
        title, desc = MAINTENANCE[n % len(MAINTENANCE)] if n >= 2 else MAINTENANCE[[1, 9][n]]
        ai = triage(title, desc)
        created = now - timedelta(days=rng.randint(0, 75), hours=rng.randint(0, 23))
        if n < 2:
            created = now - timedelta(days=[1, 12][n], hours=3)
        age = (now - created).days
        state = (
            MaintenanceStatus.resolved
            if age > 10 and rng.random() < 0.85
            else rng.choice([MaintenanceStatus.open, MaintenanceStatus.assigned, MaintenanceStatus.in_progress])
        )
        if n == 1:
            state = MaintenanceStatus.resolved
        if state != MaintenanceStatus.resolved and n >= 2:
            # Open work is recent: most is still inside its SLA, roughly one in four has slipped past it.
            created = now - timedelta(hours=rng.uniform(0.5, ai["sla_hours"] * 1.35))
        m = MaintenanceRequest(
            property_id=lease.property_id,
            reported_by=lease.tenant_id,
            title=title,
            description=desc,
            category=ai["category"],
            priority=Priority(ai["priority"]),
            status=state,
            triage=ai,
            created_at=created,
            vendor=ai["vendor"] if state != MaintenanceStatus.open else None,
        )
        if state == MaintenanceStatus.resolved:
            m.resolved_at = created + timedelta(hours=rng.randint(2, 96))
            m.cost = float(rng.randint(ai["cost_low"], ai["cost_high"]))
        requests.append(m)
    db.add_all(requests)

    # ── Favourites, notifications and audit trail ──────────────────────
    for p in rng.sample(public, 6):
        db.add(Favorite(user_id=tenants[0].id, property_id=p.id))
    hot = sorted((lead for lead in leads if lead.stage == LeadStage.new), key=lambda x: -x.score)[:4]
    for k, lead in enumerate(hot):
        for uid in {lead.agent_id or agents[0].id, admin.id}:
            db.add(
                Notification(
                    user_id=uid,
                    kind="lead",
                    title=f"New lead: {lead.name}",
                    body=f"Score {lead.score}",
                    link=f"/app/leads?open={lead.id}",
                    created_at=now - timedelta(hours=k * 5 + 1),
                    read=k > 1,
                )
            )
    for uid in (owners[0].id, admin.id, agents[0].id):
        db.add(
            Notification(
                user_id=uid,
                kind="payment",
                title="Payment received: 650.00 JOD",
                body="Ahmad Odeh · LS-rent",
                link="/app/leases",
                created_at=now - timedelta(hours=7),
            )
        )
        db.add(
            Notification(
                user_id=uid,
                kind="maintenance",
                title="Maintenance: No hot water",
                body="AI triage: plumbing · high priority",
                link="/app/maintenance",
                created_at=now - timedelta(days=1, hours=2),
                read=True,
            )
        )
    db.add(
        Notification(
            user_id=tenants[0].id,
            kind="lease",
            title="Your next rent is due soon",
            body="Pay online by card or CliQ",
            link="/app",
            created_at=now - timedelta(hours=20),
        )
    )
    actors = [admin, *agents, owners[0]]
    db.flush()
    lead_rows = db.scalars(select(Lead)).all()
    paid_rows = db.scalars(select(Installment).where(Installment.paid_at.is_not(None))).all()
    for k in range(40):
        actor = rng.choice(actors)
        kind = rng.choice(["property", "property", "lead", "payment"])
        if kind == "property":
            p = rng.choice(props)
            action, entity, entity_id, detail = rng.choice(["update", "create"]), "property", p.id, p.ref
        elif kind == "lead":
            lead = rng.choice(lead_rows)
            stage = rng.choice(["contacted", "viewing", "offer"])
            action, entity, entity_id, detail = f"stage:{stage}", "lead", lead.id, lead.name
        else:
            inst = rng.choice(paid_rows)
            action, entity, entity_id = "payment", "installment", inst.id
            detail = f"{inst.paid_amount:.2f} {inst.method or 'transfer'}"
        db.add(
            AuditEvent(
                user_id=actor.id,
                action=action,
                entity=entity,
                entity_id=entity_id,
                detail=detail,
                created_at=now - timedelta(hours=k * 6 + rng.randint(0, 5)),
            )
        )
    db.commit()
    return True
