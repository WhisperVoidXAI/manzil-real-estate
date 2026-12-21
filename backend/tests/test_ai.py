"""Unit tests for the AI layer: query parsing, valuation, triage, lead scoring and tenant risk."""

import random
from datetime import date, timedelta
from types import SimpleNamespace

import pytest

from app.ai.insights import describe, score_lead, tenant_risk, triage
from app.ai.nlsearch import parse_query
from app.ai.valuation import Features, HedonicModel, Sample

# ── Natural-language search ─────────────────────────────────────────────


def test_parse_english_query():
    f = parse_query("3 bedroom furnished apartment for rent in Abdoun under 900 with parking").filters()
    assert f == {
        "listing": "rent",
        "kind": "apartment",
        "district": "abdoun",
        "min_bedrooms": 3,
        "max_price": 900.0,
        "furnished": True,
        "min_parking": 1,
    }


def test_parse_arabic_query_with_arabic_digits_and_thousands():
    f = parse_query("فيلا للبيع في دابوق مع مسبح بأقل من ٦٠٠ ألف").filters()
    assert f["listing"] == "sale"
    assert f["kind"] == "villa"
    assert f["district"] == "dabouq"
    assert f["amenities"] == ["pool"]
    assert f["max_price"] == 600_000


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("between 100k and 150k", (100_000, 150_000)),
        ("بين 300 و 500 دينار", (300, 500)),
        ("over 1.2 million", (1_200_000, None)),
        ("budget 120,000", (None, 120_000)),
    ],
)
def test_parse_price_ranges(text, expected):
    q = parse_query(text)
    assert (q.min_price, q.max_price) == expected


def test_parse_word_numbers_and_area():
    q = parse_query("شقة ثلاث غرف 180 متر في تلاع العلي")
    assert q.min_bedrooms == 3
    assert q.min_area == 180
    assert q.district == "tlaa-ali"
    assert {c.key for c in q.chips} >= {"kind", "district", "min_bedrooms", "min_area"}


def test_budget_alone_implies_listing_type():
    assert parse_query("apartment under 700").listing == "rent"
    assert parse_query("apartment under 95k").listing == "sale"


def test_unfurnished_is_not_furnished():
    assert parse_query("unfurnished flat").furnished is False
    assert parse_query("شقة غير مفروشة").furnished is False


# ── Valuation model ─────────────────────────────────────────────────────


def _market(n: int, seed: int = 1) -> list[Sample]:
    rng = random.Random(seed)
    districts = {"abdoun": 1300, "khalda": 900, "jubeiha": 650}
    out = []
    for i in range(n):
        d = rng.choice(list(districts))
        area = rng.randint(90, 260)
        f = Features(
            kind="apartment",
            district=d,
            area_sqm=area,
            bedrooms=max(1, area // 60),
            bathrooms=2,
            floor=rng.randint(0, 8),
            year_built=rng.randint(1998, 2025),
            parking=rng.randint(0, 2),
        )
        price = districts[d] * area * (1 + 0.01 * f.floor) * (1 - 0.008 * (2026 - f.year_built))
        out.append(Sample(id=i, features=f, price=price * rng.lognormvariate(0, 0.05), title=f"#{i}"))
    return out


def test_model_learns_location_premium_and_reports_accuracy():
    model = HedonicModel().fit(_market(300))
    assert model.metrics["n"] == 300
    assert model.metrics["mape"] < 8
    assert model.metrics["r2"] > 0.9
    base = dict(kind="apartment", area_sqm=150, bedrooms=3, bathrooms=2, floor=3, year_built=2015, parking=1)
    abdoun = model.estimate(Features(district="abdoun", **base), "sale")
    jubeiha = model.estimate(Features(district="jubeiha", **base), "sale")
    assert 1.6 < abdoun.value / jubeiha.value < 2.4  # true ratio is 2.0
    assert abdoun.low < abdoun.value < abdoun.high
    location = next(d for d in abdoun.drivers if d.key == "district")
    assert location.impact_pct > 0
    assert len(abdoun.comparables) == 5
    assert all(c.district == "abdoun" for c in abdoun.comparables[:3])


def test_interval_covers_most_held_out_prices():
    train, test = _market(300, seed=2), _market(80, seed=3)
    model = HedonicModel().fit(train)
    inside = sum(
        1 for s in test if model.estimate(s.features, "sale").low <= s.price <= model.estimate(s.features, "sale").high
    )
    assert inside / len(test) >= 0.7  # an 80% interval


def test_model_falls_back_without_enough_data():
    model = HedonicModel().fit(_market(5))
    assert not model.ready
    est = model.estimate(Features(kind="apartment", district="abdoun", area_sqm=100), "sale")
    assert est.value > 0 and est.confidence <= 40


# ── Listing copy, triage, scoring, risk ─────────────────────────────────


def test_describe_is_bilingual_and_factual():
    p = SimpleNamespace(
        kind="apartment",
        listing="rent",
        district="abdoun",
        area_sqm=140,
        bedrooms=3,
        bathrooms=2,
        floor=4,
        year_built=2024,
        furnished=True,
        parking=1,
        amenities=["view", "elevator"],
    )
    copy = describe(p)
    assert "Abdoun" in copy["title_en"] and "عبدون" in copy["title_ar"]
    assert "140" in copy["description_en"] and "140" in copy["description_ar"]
    assert "furnished" in copy["title_en"].lower()


@pytest.mark.parametrize(
    ("title", "category", "priority"),
    [
        ("Water leak under the sink", "plumbing", "high"),
        ("رائحة غاز في المطبخ", "general", "urgent"),
        ("Socket sparks and burning smell", "electrical", "urgent"),
        ("المكيف لا يعمل", "hvac", "high"),
        ("Small crack in the wall paint", "structural", "low"),
        ("صراصير في المطبخ", "pest", "normal"),
    ],
)
def test_triage(title, category, priority):
    result = triage(title)
    assert result["category"] == category
    assert result["priority"] == priority
    assert result["sla_hours"] in (4, 24, 72, 168)
    assert result["vendor"]


def test_gas_smell_is_flagged_as_safety_issue():
    assert triage("Gas smell near the stove")["safety"] is True


def test_lead_scoring_rewards_intent_and_budget_fit():
    hot = score_lead(
        message="Cash buyer, ready to visit this week", email="a@b.co", phone="+962", budget=100_000, price=100_000
    )
    cold = score_lead(message="just looking, maybe next year", email=None, phone=None, budget=50_000, price=100_000)
    assert hot.band == "hot" and cold.band == "cold"
    assert {"strong_intent", "budget_fits", "wants_viewing"} <= set(hot.reasons)
    assert "budget_low" in cold.reasons


def _inst(due: date, paid: date | None, amount: float = 500, paid_amount: float | None = None):
    return SimpleNamespace(
        due_date=due,
        amount=amount,
        late_fee=0.0,
        paid_amount=amount if paid and paid_amount is None else (paid_amount or 0),
        paid_at=paid,
    )


def test_tenant_risk_bands():
    today = date(2026, 6, 15)
    months = [date(2026, m, 1) for m in range(1, 7)]
    good = [_inst(d, d) for d in months]
    bad = [_inst(d, d + timedelta(days=20)) for d in months[:3]] + [_inst(d, None) for d in months[3:]]
    assert tenant_risk(good, today)["band"] == "low"
    risky = tenant_risk(bad, today)
    assert risky["band"] == "high"
    assert risky["arrears"] == 1500
    assert {"late_payments", "open_arrears"} <= set(risky["reasons"])
