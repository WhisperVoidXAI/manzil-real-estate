from datetime import date, datetime
from typing import Generic, Literal, TypeVar

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from .geo import AMENITIES, BY_KEY
from .models import (
    LeadStage,
    ListingType,
    MaintenanceStatus,
    Priority,
    PropertyKind,
    PropertyStatus,
    Role,
    ViewingStatus,
)


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# ── Auth & users ────────────────────────────────────────────────────────


class LoginIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=200)


class RegisterIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    phone: str | None = Field(default=None, max_length=30)


class UserOut(ORM):
    id: int
    name: str
    email: str
    phone: str | None
    role: Role
    active: bool
    created_at: datetime


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class UserAdminIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    phone: str | None = None
    role: Role


class UserPatch(BaseModel):
    active: bool | None = None
    role: Role | None = None


class PersonOut(ORM):
    id: int
    name: str
    email: str
    phone: str | None


# ── Properties ──────────────────────────────────────────────────────────


class PropertyBase(BaseModel):
    kind: PropertyKind
    listing: ListingType
    district: str
    price: float = Field(gt=0, lt=100_000_000)
    area_sqm: float = Field(gt=5, lt=100_000)
    bedrooms: int = Field(default=0, ge=0, le=20)
    bathrooms: int = Field(default=0, ge=0, le=20)
    floor: int = Field(default=0, ge=-3, le=60)
    year_built: int = Field(default=2018, ge=1900, le=2030)
    furnished: bool = False
    parking: int = Field(default=0, ge=0, le=20)
    amenities: list[str] = Field(default_factory=list)

    @field_validator("district")
    @classmethod
    def known_district(cls, v: str) -> str:
        if v not in BY_KEY:
            raise ValueError("Unknown district")
        return v

    @field_validator("amenities")
    @classmethod
    def known_amenities(cls, v: list[str]) -> list[str]:
        unknown = [a for a in v if a not in AMENITIES]
        if unknown:
            raise ValueError(f"Unknown amenities: {', '.join(unknown)}")
        return sorted(set(v))


class PropertyIn(PropertyBase):
    title_en: str | None = Field(default=None, max_length=200)
    title_ar: str | None = Field(default=None, max_length=200)
    description_en: str | None = None
    description_ar: str | None = None
    status: PropertyStatus = PropertyStatus.active
    owner_id: int | None = None
    agent_id: int | None = None
    lat: float | None = Field(default=None, ge=29, le=34)
    lng: float | None = Field(default=None, ge=34, le=40)
    photos: list[str] = Field(default_factory=list)


class PropertyPatch(BaseModel):
    title_en: str | None = Field(default=None, max_length=200)
    title_ar: str | None = Field(default=None, max_length=200)
    description_en: str | None = None
    description_ar: str | None = None
    price: float | None = Field(default=None, gt=0)
    status: PropertyStatus | None = None
    furnished: bool | None = None
    featured: bool | None = None
    agent_id: int | None = None
    amenities: list[str] | None = None
    closed_price: float | None = Field(default=None, gt=0)


class PropertyCard(ORM):
    id: int
    ref: str
    title_en: str
    title_ar: str
    kind: PropertyKind
    listing: ListingType
    status: PropertyStatus
    district: str
    lat: float
    lng: float
    price: float
    area_sqm: float
    bedrooms: int
    bathrooms: int
    furnished: bool
    parking: int
    photos: list[str]
    featured: bool
    created_at: datetime
    price_signal: str | None = None  # below | fair | above market, from the AVM
    favorite: bool = False


class PropertyOut(PropertyCard):
    description_en: str
    description_ar: str
    floor: int
    year_built: int
    amenities: list[str]
    views: int
    owner: PersonOut
    agent: PersonOut | None
    closed_price: float | None
    can_manage: bool = False


T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    items: list[T]
    total: int
    page: int
    pages: int


class SearchOut(Page[PropertyCard]):
    understood: list[dict] = []
    filters: dict = {}


# ── AI ──────────────────────────────────────────────────────────────────


class ValuationIn(BaseModel):
    kind: PropertyKind
    listing: ListingType
    district: str
    area_sqm: float = Field(gt=5, lt=100_000)
    bedrooms: int = Field(default=0, ge=0, le=20)
    bathrooms: int = Field(default=0, ge=0, le=20)
    floor: int = Field(default=0, ge=-3, le=60)
    year_built: int = Field(default=2018, ge=1900, le=2030)
    furnished: bool = False
    parking: int = Field(default=0, ge=0, le=20)
    amenities: list[str] = Field(default_factory=list)
    asking_price: float | None = Field(default=None, gt=0)

    @field_validator("district")
    @classmethod
    def known_district(cls, v: str) -> str:
        if v not in BY_KEY:
            raise ValueError("Unknown district")
        return v


class DriverOut(BaseModel):
    key: str
    label_en: str
    label_ar: str
    impact_pct: float


class ComparableOut(BaseModel):
    id: int
    title: str
    price: float
    area_sqm: float
    district: str
    kind: str
    bedrooms: int
    distance_km: float
    similarity: int


class ValuationOut(BaseModel):
    value: float
    low: float
    high: float
    price_per_sqm: float
    confidence: int
    baseline: float
    drivers: list[DriverOut]
    comparables: list[ComparableOut]
    model: dict
    asking_price: float | None = None
    verdict: str | None = None  # below | fair | above
    gap_pct: float | None = None
    gross_yield_pct: float | None = None


class DescribeIn(BaseModel):
    kind: PropertyKind
    listing: ListingType
    district: str
    area_sqm: float = Field(gt=5)
    bedrooms: int = 0
    bathrooms: int = 0
    floor: int = 0
    year_built: int = 2018
    furnished: bool = False
    parking: int = 0
    amenities: list[str] = Field(default_factory=list)


class TriageIn(BaseModel):
    title: str = Field(min_length=3, max_length=160)
    description: str = Field(default="", max_length=4000)


# ── Leads & viewings ────────────────────────────────────────────────────


class InquiryIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=30)
    message: str = Field(default="", max_length=2000)
    budget: float | None = Field(default=None, gt=0)
    source: Literal["website", "phone", "referral", "walk_in", "social"] = "website"
    viewing_at: datetime | None = None


class ViewingOut(ORM):
    id: int
    lead_id: int
    property_id: int
    starts_at: datetime
    status: ViewingStatus
    feedback: str | None
    property_title: str = ""
    lead_name: str = ""


class LeadOut(ORM):
    id: int
    property_id: int
    property_title_en: str
    property_title_ar: str
    property_price: float
    property_listing: ListingType
    agent_id: int | None
    agent_name: str | None
    name: str
    email: str | None
    phone: str | None
    message: str
    budget: float | None
    source: str
    stage: LeadStage
    score: int
    band: str
    score_reasons: list[str]
    lost_reason: str | None
    created_at: datetime
    updated_at: datetime
    viewings: list[ViewingOut] = []


class LeadPatch(BaseModel):
    stage: LeadStage | None = None
    agent_id: int | None = None
    lost_reason: str | None = Field(default=None, max_length=200)


class ViewingIn(BaseModel):
    starts_at: datetime


class ViewingPatch(BaseModel):
    status: ViewingStatus
    feedback: str | None = Field(default=None, max_length=1000)


# ── Leases ──────────────────────────────────────────────────────────────


class LeaseIn(BaseModel):
    property_id: int
    tenant_id: int | None = None
    tenant_name: str | None = Field(default=None, min_length=2, max_length=120)
    tenant_email: EmailStr | None = None
    tenant_phone: str | None = None
    start_date: date
    months: int = Field(default=12, ge=1, le=60)
    monthly_rent: float | None = Field(default=None, gt=0)
    deposit: float = Field(default=0, ge=0)
    payment_day: int = Field(default=1, ge=1, le=28)
    notes: str | None = None


class InstallmentOut(ORM):
    id: int
    due_date: date
    amount: float
    late_fee: float
    paid_amount: float
    paid_at: date | None
    method: str | None
    state: str


class LeaseOut(BaseModel):
    id: int
    ref: str
    property_id: int
    property_title_en: str
    property_title_ar: str
    district: str
    photo: str | None
    tenant: PersonOut
    owner_name: str
    start_date: date
    end_date: date
    monthly_rent: float
    deposit: float
    payment_day: int
    status: str
    notes: str | None
    billed: float
    paid: float
    arrears: float
    next_due: date | None
    next_amount: float | None
    days_left: int
    risk: dict


class LeaseDetail(LeaseOut):
    installments: list[InstallmentOut]


class PaymentIn(BaseModel):
    amount: float = Field(gt=0)
    method: Literal["cash", "card", "transfer", "cheque", "cliq"] = "transfer"
    paid_at: date | None = None


# ── Maintenance ─────────────────────────────────────────────────────────


class MaintenanceIn(BaseModel):
    property_id: int
    title: str = Field(min_length=3, max_length=160)
    description: str = Field(default="", max_length=4000)
    priority: Priority | None = None
    category: str | None = None


class MaintenancePatch(BaseModel):
    status: MaintenanceStatus | None = None
    priority: Priority | None = None
    vendor: str | None = Field(default=None, max_length=120)
    cost: float | None = Field(default=None, ge=0)


class MaintenanceOut(BaseModel):
    id: int
    property_id: int
    property_title_en: str
    property_title_ar: str
    district: str
    reporter_name: str
    title: str
    description: str
    category: str
    priority: Priority
    status: MaintenanceStatus
    vendor: str | None
    cost: float | None
    triage: dict
    created_at: datetime
    resolved_at: datetime | None
    sla_due: datetime
    overdue: bool


# ── Misc ────────────────────────────────────────────────────────────────


class NotificationOut(ORM):
    id: int
    kind: str
    title: str
    body: str
    link: str | None
    read: bool
    created_at: datetime


class AuditOut(BaseModel):
    id: int
    user_name: str | None
    action: str
    entity: str
    entity_id: int
    detail: str | None
    created_at: datetime
