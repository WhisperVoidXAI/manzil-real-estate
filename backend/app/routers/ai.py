"""AI endpoints: valuation, natural-language query parsing, listing copy and maintenance triage."""

from types import SimpleNamespace

from fastapi import APIRouter, Query

from ..ai.insights import describe, triage
from ..ai.nlsearch import parse_query
from ..ai.provider import LLMError, get_llm
from ..ai.valuation import Estimate, Features
from ..deps import DB, CurrentUser, Manager
from ..schemas import DescribeIn, TriageIn, ValuationIn, ValuationOut
from ..services import valuation_model

router = APIRouter(prefix="/api/ai", tags=["ai"])


def valuation_response(db, estimate: Estimate, features: Features, listing: str, asking: float | None) -> ValuationOut:
    out = ValuationOut(
        value=estimate.value,
        low=estimate.low,
        high=estimate.high,
        price_per_sqm=estimate.price_per_sqm,
        confidence=estimate.confidence,
        baseline=estimate.baseline,
        drivers=[d.__dict__ for d in estimate.drivers],
        comparables=[c.__dict__ for c in estimate.comparables],
        model=estimate.model,
        asking_price=asking,
    )
    if asking:
        gap = (asking / estimate.value - 1) * 100
        out.gap_pct = round(gap, 1)
        out.verdict = "below" if gap < -8 else "above" if gap > 8 else "fair"
    # Gross yield: annual rent over sale value, using the other model for the missing side.
    other = "rent" if listing == "sale" else "sale"
    other_value = valuation_model(db, other).quick(features, other)
    if listing == "sale" and other_value:
        out.gross_yield_pct = round(other_value * 12 / estimate.value * 100, 2)
    elif listing == "rent" and other_value:
        out.gross_yield_pct = round(estimate.value * 12 / other_value * 100, 2)
    return out


@router.post("/valuate", response_model=ValuationOut)
def valuate(body: ValuationIn, db: DB) -> ValuationOut:
    features = Features(
        kind=body.kind.value,
        district=body.district,
        area_sqm=body.area_sqm,
        bedrooms=body.bedrooms,
        bathrooms=body.bathrooms,
        floor=body.floor,
        year_built=body.year_built,
        furnished=body.furnished,
        parking=body.parking,
        amenities=body.amenities,
    )
    estimate = valuation_model(db, body.listing.value).estimate(features, body.listing.value)
    return valuation_response(db, estimate, features, body.listing.value, body.asking_price)


@router.get("/model")
def model_card(db: DB) -> dict:
    """Training size and cross-validated accuracy of each valuation model."""
    return {lt: valuation_model(db, lt).metrics for lt in ("sale", "rent")}


@router.get("/parse")
def parse(q: str = Query(min_length=1, max_length=300)) -> dict:
    parsed = parse_query(q)
    return {"filters": parsed.filters(), "understood": [c.__dict__ for c in parsed.chips]}


@router.post("/describe")
def write_listing(body: DescribeIn, user: Manager) -> dict:
    copy = describe(SimpleNamespace(**body.model_dump()))
    llm = get_llm()
    if llm is not None:
        try:
            polished = llm.chat_json(
                [
                    {
                        "role": "system",
                        "content": "You are a real-estate copywriter. Improve the listing copy, keep every "
                        "fact unchanged, no invented features. Reply as JSON with keys "
                        "title_en, title_ar, description_en, description_ar.",
                    },
                    {"role": "user", "content": str(copy)},
                ]
            )
            copy.update({k: v for k, v in polished.items() if k in copy and isinstance(v, str) and v.strip()})
            copy["engine"] = "llm"
        except LLMError:
            copy["engine"] = "local"
    else:
        copy["engine"] = "local"
    return copy


@router.post("/triage")
def triage_request(body: TriageIn, user: CurrentUser) -> dict:
    return triage(body.title, body.description)
