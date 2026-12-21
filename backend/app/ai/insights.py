"""Explainable AI helpers: listing copywriter, maintenance triage, lead scoring and tenant risk.

Each function is deterministic and returns the reasons behind its output, so agents can trust
and override it. An LLM (when configured) is used only to polish the listing copy.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from datetime import date

from ..geo import AMENITIES, BY_KEY, KIND_AR

# ── Listing copywriter ──────────────────────────────────────────────────

KIND_EN = {
    "apartment": "apartment",
    "villa": "villa",
    "townhouse": "townhouse",
    "office": "office",
    "shop": "retail shop",
    "land": "plot of land",
}


def _floor_en(floor: int) -> str:
    if floor <= 0:
        return "ground-floor"
    suffix = {1: "st", 2: "nd", 3: "rd"}.get(floor if floor < 20 else floor % 10, "th")
    return f"{floor}{suffix}-floor"


def describe(p) -> dict:
    """Bilingual title and description for a listing, built from its attributes."""
    kind = p.kind.value if hasattr(p.kind, "value") else p.kind
    listing = p.listing.value if hasattr(p.listing, "value") else p.listing
    d = BY_KEY.get(p.district)
    place_en, place_ar = (d.name_en, d.name_ar) if d else (p.district, p.district)
    amen = [a for a in (p.amenities or []) if a in AMENITIES]
    age = max(0, 2026 - int(p.year_built or 2015))

    adjectives_en = []
    adjectives_ar = []
    if age <= 3:
        adjectives_en.append("brand-new")
        adjectives_ar.append("جديدة كليًا" if kind in ("apartment", "villa", "shop") else "جديد كليًا")
    if p.furnished:
        adjectives_en.append("fully furnished")
        adjectives_ar.append("مفروشة بالكامل" if kind in ("apartment", "villa") else "مفروش بالكامل")
    if "view" in amen:
        adjectives_en.append("panoramic")

    rooms_en = f"{p.bedrooms}-bedroom " if p.bedrooms else ""
    lead_in = " ".join(adjectives_en[:2]).capitalize() + " " if adjectives_en else ""
    title_en = f"{lead_in}{rooms_en}{KIND_EN[kind]} in {place_en}"
    title_en = title_en[0].upper() + title_en[1:]
    rooms_ar = f" من {p.bedrooms} غرف نوم" if p.bedrooms else ""
    title_ar = f"{KIND_AR[kind]}{rooms_ar} {' '.join(adjectives_ar[:1])} في {place_ar}".replace("  ", " ")

    highlights_en = [AMENITIES[a][0].lower() for a in amen[:4]]
    highlights_ar = [AMENITIES[a][1] for a in amen[:4]]
    deal_en = "available for rent" if listing == "rent" else "for sale"
    feminine = kind in ("apartment", "villa", "land")  # Arabic adjectives agree with the noun's gender
    deal_ar = (
        ("متاحة" if feminine else "متاح") + " للإيجار"
        if listing == "rent"
        else ("معروضة" if feminine else "معروض") + " للبيع"
    )

    en = [
        f"A {rooms_en}{KIND_EN[kind]} of {p.area_sqm:g} m² in {place_en}, {deal_en}.",
    ]
    if kind in ("apartment", "office"):
        en.append(f"Set on the {_floor_en(p.floor).replace('-floor', ' floor')}, built in {p.year_built}.")
    else:
        en.append(f"Built in {p.year_built}.")
    if p.bathrooms:
        en.append(
            f"It has {p.bathrooms} bathroom{'s' if p.bathrooms != 1 else ''}"
            + (f" and {p.parking} parking space{'s' if p.parking != 1 else ''}." if p.parking else ".")
        )
    if highlights_en:
        en.append("Highlights: " + ", ".join(highlights_en) + ".")
    en.append(f"{place_en} offers quick access to schools, shops and main roads.")

    ar = [f"{KIND_AR[kind]}{rooms_ar} بمساحة {p.area_sqm:g} م² في {place_ar}، {deal_ar}."]
    if kind in ("apartment", "office"):
        verb = "تقع" if feminine else "يقع"
        ar.append(f"{verb} في الطابق {p.floor if p.floor > 0 else 'الأرضي'}، وتاريخ البناء {p.year_built}.")
    else:
        ar.append(f"تاريخ البناء {p.year_built}.")
    if p.bathrooms:
        ar.append(
            f"{'تضم' if feminine else 'يضم'} {p.bathrooms} حمامات"
            + (f" و{p.parking} موقف سيارات." if p.parking else ".")
        )
    if highlights_ar:
        ar.append("أبرز المزايا: " + "، ".join(highlights_ar) + ".")
    ar.append(f"تتميز منطقة {place_ar} بقربها من المدارس والخدمات والطرق الرئيسية.")
    return {"title_en": title_en, "title_ar": title_ar, "description_en": " ".join(en), "description_ar": " ".join(ar)}


# ── Maintenance triage ──────────────────────────────────────────────────

CATEGORIES = {
    "plumbing": (
        "leak",
        "water",
        "pipe",
        "drain",
        "toilet",
        "sink",
        "tap",
        "faucet",
        "flood",
        "تسريب",
        "تسرب",
        "مياه",
        "ماء",
        "مواسير",
        "ماسورة",
        "مجاري",
        "صرف",
        "حنفية",
        "مغسلة",
        "حمام",
        "سيفون",
        "رطوبة",
    ),
    "electrical": (
        "electric",
        "power",
        "socket",
        "outlet",
        "light",
        "breaker",
        "spark",
        "wiring",
        "كهرباء",
        "كهربا",
        "مقبس",
        "فيش",
        "إضاءة",
        "اضاءة",
        "ضو",
        "قاطع",
        "شرارة",
        "أسلاك",
        "اسلاك",
    ),
    "hvac": (
        "heating",
        "heater",
        "boiler",
        "ac",
        "air condition",
        "cooling",
        "radiator",
        "تدفئة",
        "تدفئه",
        "بويلر",
        "مكيف",
        "تكييف",
        "شوفاج",
        "صوبة",
        "تبريد",
    ),
    "appliance": (
        "fridge",
        "oven",
        "stove",
        "washer",
        "dishwasher",
        "heater tank",
        "ثلاجة",
        "فرن",
        "غسالة",
        "جلاية",
        "طباخ",
        "سخان",
    ),
    "structural": (
        "crack",
        "ceiling",
        "wall",
        "roof",
        "door",
        "window",
        "tile",
        "شق",
        "تشقق",
        "سقف",
        "جدار",
        "حائط",
        "باب",
        "شباك",
        "نافذة",
        "بلاط",
    ),
    "pest": ("insect", "cockroach", "rat", "mice", "mouse", "termite", "حشرات", "صراصير", "فئران", "فأر", "نمل"),
    "elevator": ("elevator", "lift", "مصعد", "اسانسير"),
}
URGENT = (
    "gas",
    "smoke",
    "fire",
    "flood",
    "sparks",
    "spark",
    "no power",
    "no water",
    "burst",
    "electrocut",
    "غاز",
    "دخان",
    "حريق",
    "فيضان",
    "شرارة",
    "انقطاع الكهرباء",
    "لا يوجد ماء",
    "انفجار",
    "ماس كهربائي",
    "طوفان",
)
HIGH = (
    "leak",
    "not working",
    "broken",
    "stopped",
    "no heating",
    "no hot water",
    "تسريب",
    "تسرب",
    "لا يعمل",
    "معطل",
    "خربان",
    "عطل",
    "متوقف",
    "بدون تدفئة",
    "لا يوجد ماء ساخن",
)
LOW = ("paint", "cosmetic", "small", "minor", "scratch", "دهان", "بسيط", "خفيف", "خدش")

VENDORS = {
    "plumbing": "AquaFix Plumbing",
    "electrical": "Volt Electric Co.",
    "hvac": "ClimaCare HVAC",
    "appliance": "HomeTech Appliance Repair",
    "structural": "SolidBuild Contractors",
    "pest": "CleanShield Pest Control",
    "elevator": "LiftPro Services",
    "general": "Manzil Handyman Team",
}
SLA_HOURS = {"urgent": 4, "high": 24, "normal": 72, "low": 168}
COST_RANGE = {
    "plumbing": (25, 180),
    "electrical": (30, 220),
    "hvac": (40, 350),
    "appliance": (35, 250),
    "structural": (80, 900),
    "pest": (30, 120),
    "elevator": (60, 600),
    "general": (20, 150),
}


AR_PREFIX = "وبال|وال|بال|لل|ال|و|ب"


def _hits(text: str, words: tuple[str, ...]) -> list[str]:
    # Arabic words often carry a clitic prefix: ال (the), و (and), ب (with/in), لل (for the).
    return [w for w in words if re.search(rf"(?<![\w\u0600-\u06FF])(?:{AR_PREFIX})?{re.escape(w)}", text)]


def triage(title: str, description: str = "") -> dict:
    text = f" {title} {description} ".lower()
    scores = {cat: _hits(text, words) for cat, words in CATEGORIES.items()}
    category, matched = max(scores.items(), key=lambda kv: len(kv[1]))
    if not matched:
        category = "general"
    urgent, high, low = _hits(text, URGENT), _hits(text, HIGH), _hits(text, LOW)
    if urgent:
        priority, why = "urgent", urgent
    elif high:
        priority, why = "high", high
    elif low:
        priority, why = "low", low
    else:
        priority, why = "normal", []
    reasons = []
    if matched:
        reasons.append(f"category:{category}:{', '.join(matched[:3])}")
    if why:
        reasons.append(f"priority:{priority}:{', '.join(why[:3])}")
    lo, hi = COST_RANGE[category]
    return {
        "category": category,
        "priority": priority,
        "vendor": VENDORS[category],
        "sla_hours": SLA_HOURS[priority],
        "cost_low": lo,
        "cost_high": hi,
        "confidence": min(95, 45 + 15 * len(matched) + (15 if why else 0)),
        "reasons": reasons,
        "safety": priority == "urgent" and any(w in text for w in ("gas", "غاز", "smoke", "دخان", "fire", "حريق")),
    }


# ── Lead scoring ────────────────────────────────────────────────────────

INTENT = (
    "ready",
    "cash",
    "asap",
    "urgent",
    "this week",
    "serious",
    "pre-approved",
    "mortgage approved",
    "offer",
    "جاهز",
    "كاش",
    "نقدًا",
    "نقدا",
    "بأسرع وقت",
    "مستعجل",
    "هذا الأسبوع",
    "جاد",
    "عرض",
    "موافقة البنك",
)
VIEWING = ("visit", "viewing", "see the", "tour", "appointment", "زيارة", "معاينة", "أشوف", "اشوف", "موعد")
WEAK = ("just looking", "curious", "maybe", "someday", "مجرد استفسار", "ربما", "بالمستقبل")


@dataclass
class LeadScore:
    score: int
    band: str
    reasons: list[str] = field(default_factory=list)


def score_lead(
    *,
    message: str,
    email: str | None,
    phone: str | None,
    budget: float | None,
    price: float,
    source: str = "website",
    viewings: int = 0,
) -> LeadScore:
    text = (message or "").lower()
    score, reasons = 20, []
    if phone:
        score += 12
        reasons.append("has_phone")
    if email:
        score += 6
        reasons.append("has_email")
    if any(w in text for w in INTENT):
        score += 22
        reasons.append("strong_intent")
    if any(w in text for w in VIEWING):
        score += 12
        reasons.append("wants_viewing")
    if any(w in text for w in WEAK):
        score -= 15
        reasons.append("browsing_only")
    if len(text) > 80:
        score += 5
        reasons.append("detailed_message")
    if budget:
        ratio = budget / price if price else 0
        if ratio >= 0.95:
            score += 18
            reasons.append("budget_fits")
        elif ratio >= 0.8:
            score += 8
            reasons.append("budget_close")
        else:
            score -= 10
            reasons.append("budget_low")
    if source in ("referral", "walk_in"):
        score += 8
        reasons.append(f"source_{source}")
    if viewings:
        score += min(15, viewings * 8)
        reasons.append("attended_viewing")
    score = max(1, min(99, score))
    band = "hot" if score >= 70 else "warm" if score >= 45 else "cold"
    return LeadScore(score=score, band=band, reasons=reasons)


# ── Tenant payment risk ─────────────────────────────────────────────────


def tenant_risk(installments, today: date) -> dict:
    """Risk band from payment behaviour: share paid on time, average delay, current arrears."""
    due = [i for i in installments if i.due_date <= today]
    if not due:
        return {
            "score": 20,
            "band": "low",
            "on_time_rate": None,
            "avg_days_late": 0,
            "arrears": 0.0,
            "reasons": ["new"],
        }
    on_time, delays, arrears = 0, [], 0.0
    for i in due:
        outstanding = i.amount + i.late_fee - i.paid_amount
        if i.paid_at:
            late = (i.paid_at - i.due_date).days
            delays.append(max(0, late))
            if late <= 5:
                on_time += 1
        else:
            delays.append((today - i.due_date).days)
        if outstanding > 0.01:
            arrears += outstanding
    rate = on_time / len(due)
    avg_late = sum(delays) / len(delays)
    score = 100 - rate * 70 + min(avg_late, 60) * 0.6 + (20 if arrears > 0 else 0)
    score = int(max(1, min(99, score - 30)))
    reasons = []
    if rate < 0.8:
        reasons.append("late_payments")
    if arrears > 0:
        reasons.append("open_arrears")
    if avg_late > 10:
        reasons.append("long_delays")
    if not reasons:
        reasons.append("reliable_payer")
    band = "high" if score >= 60 else "medium" if score >= 35 else "low"
    return {
        "score": score,
        "band": band,
        "on_time_rate": round(rate * 100),
        "avg_days_late": round(avg_late, 1),
        "arrears": round(arrears, 2),
        "reasons": reasons,
    }
