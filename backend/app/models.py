"""Domain model: listings, the sales pipeline (leads and viewings), leases with their payment
schedule, maintenance, notifications and an audit trail."""

import enum
from datetime import date, datetime

from sqlalchemy import JSON, Boolean, Date, DateTime, Enum, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    """Naive local time; the platform works in a single (Amman) timezone."""
    return datetime.now().replace(microsecond=0)


class Role(enum.StrEnum):
    admin = "admin"
    agent = "agent"
    owner = "owner"
    tenant = "tenant"


class PropertyKind(enum.StrEnum):
    apartment = "apartment"
    villa = "villa"
    townhouse = "townhouse"
    office = "office"
    shop = "shop"
    land = "land"


class ListingType(enum.StrEnum):
    sale = "sale"
    rent = "rent"


class PropertyStatus(enum.StrEnum):
    draft = "draft"
    active = "active"
    under_offer = "under_offer"
    sold = "sold"
    rented = "rented"
    archived = "archived"


class LeadStage(enum.StrEnum):
    new = "new"
    contacted = "contacted"
    viewing = "viewing"
    offer = "offer"
    won = "won"
    lost = "lost"


class ViewingStatus(enum.StrEnum):
    scheduled = "scheduled"
    done = "done"
    cancelled = "cancelled"
    no_show = "no_show"


class LeaseStatus(enum.StrEnum):
    active = "active"
    ended = "ended"
    terminated = "terminated"


class MaintenanceStatus(enum.StrEnum):
    open = "open"
    assigned = "assigned"
    in_progress = "in_progress"
    resolved = "resolved"


class Priority(enum.StrEnum):
    low = "low"
    normal = "normal"
    high = "high"
    urgent = "urgent"


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str] = mapped_column(String(200), unique=True, index=True)
    phone: Mapped[str | None] = mapped_column(String(30))
    password_hash: Mapped[str] = mapped_column(String(200))
    role: Mapped[Role] = mapped_column(Enum(Role))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Property(Base):
    __tablename__ = "properties"

    id: Mapped[int] = mapped_column(primary_key=True)
    ref: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    agent_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)
    title_en: Mapped[str] = mapped_column(String(200))
    title_ar: Mapped[str] = mapped_column(String(200))
    description_en: Mapped[str] = mapped_column(Text, default="")
    description_ar: Mapped[str] = mapped_column(Text, default="")
    kind: Mapped[PropertyKind] = mapped_column(Enum(PropertyKind), index=True)
    listing: Mapped[ListingType] = mapped_column(Enum(ListingType), index=True)
    status: Mapped[PropertyStatus] = mapped_column(Enum(PropertyStatus), index=True, default=PropertyStatus.active)
    city: Mapped[str] = mapped_column(String(60), default="Amman")
    district: Mapped[str] = mapped_column(String(60), index=True)
    lat: Mapped[float] = mapped_column(Float)
    lng: Mapped[float] = mapped_column(Float)
    price: Mapped[float] = mapped_column(Float, index=True)  # sale price, or monthly rent for rentals
    area_sqm: Mapped[float] = mapped_column(Float)
    bedrooms: Mapped[int] = mapped_column(Integer, default=0)
    bathrooms: Mapped[int] = mapped_column(Integer, default=0)
    floor: Mapped[int] = mapped_column(Integer, default=0)
    year_built: Mapped[int] = mapped_column(Integer)
    furnished: Mapped[bool] = mapped_column(Boolean, default=False)
    parking: Mapped[int] = mapped_column(Integer, default=0)
    amenities: Mapped[list[str]] = mapped_column(JSON, default=list)
    photos: Mapped[list[str]] = mapped_column(JSON, default=list)
    views: Mapped[int] = mapped_column(Integer, default=0)
    featured: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime)
    closed_price: Mapped[float | None] = mapped_column(Float)

    owner: Mapped[User] = relationship(foreign_keys=[owner_id])
    agent: Mapped[User | None] = relationship(foreign_keys=[agent_id])
    leases: Mapped[list["Lease"]] = relationship(back_populates="property", order_by="Lease.start_date.desc()")


class Favorite(Base):
    __tablename__ = "favorites"
    __table_args__ = (UniqueConstraint("user_id", "property_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    property_id: Mapped[int] = mapped_column(ForeignKey("properties.id", ondelete="CASCADE"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)


class Lead(Base):
    __tablename__ = "leads"

    id: Mapped[int] = mapped_column(primary_key=True)
    property_id: Mapped[int] = mapped_column(ForeignKey("properties.id"), index=True)
    agent_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(120))
    email: Mapped[str | None] = mapped_column(String(200))
    phone: Mapped[str | None] = mapped_column(String(30))
    message: Mapped[str] = mapped_column(Text, default="")
    budget: Mapped[float | None] = mapped_column(Float)
    source: Mapped[str] = mapped_column(String(30), default="website")
    stage: Mapped[LeadStage] = mapped_column(Enum(LeadStage), default=LeadStage.new, index=True)
    score: Mapped[int] = mapped_column(Integer, default=0)
    score_reasons: Mapped[list[str]] = mapped_column(JSON, default=list)
    lost_reason: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    property: Mapped[Property] = relationship()
    agent: Mapped[User | None] = relationship()
    viewings: Mapped[list["Viewing"]] = relationship(back_populates="lead", order_by="Viewing.starts_at")


class Viewing(Base):
    __tablename__ = "viewings"

    id: Mapped[int] = mapped_column(primary_key=True)
    lead_id: Mapped[int] = mapped_column(ForeignKey("leads.id", ondelete="CASCADE"), index=True)
    property_id: Mapped[int] = mapped_column(ForeignKey("properties.id"), index=True)
    agent_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)
    starts_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    status: Mapped[ViewingStatus] = mapped_column(Enum(ViewingStatus), default=ViewingStatus.scheduled)
    feedback: Mapped[str | None] = mapped_column(Text)

    lead: Mapped[Lead] = relationship(back_populates="viewings")
    property: Mapped[Property] = relationship()


class Lease(Base):
    __tablename__ = "leases"

    id: Mapped[int] = mapped_column(primary_key=True)
    ref: Mapped[str] = mapped_column(String(20), unique=True)
    property_id: Mapped[int] = mapped_column(ForeignKey("properties.id"), index=True)
    tenant_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    start_date: Mapped[date] = mapped_column(Date)
    end_date: Mapped[date] = mapped_column(Date)
    monthly_rent: Mapped[float] = mapped_column(Float)
    deposit: Mapped[float] = mapped_column(Float, default=0)
    payment_day: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[LeaseStatus] = mapped_column(Enum(LeaseStatus), default=LeaseStatus.active, index=True)
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    property: Mapped[Property] = relationship(back_populates="leases")
    tenant: Mapped[User] = relationship()
    installments: Mapped[list["Installment"]] = relationship(
        back_populates="lease", order_by="Installment.due_date", cascade="all, delete-orphan"
    )


class Installment(Base):
    __tablename__ = "installments"

    id: Mapped[int] = mapped_column(primary_key=True)
    lease_id: Mapped[int] = mapped_column(ForeignKey("leases.id", ondelete="CASCADE"), index=True)
    due_date: Mapped[date] = mapped_column(Date, index=True)
    amount: Mapped[float] = mapped_column(Float)
    late_fee: Mapped[float] = mapped_column(Float, default=0)
    paid_amount: Mapped[float] = mapped_column(Float, default=0)
    paid_at: Mapped[date | None] = mapped_column(Date)
    method: Mapped[str | None] = mapped_column(String(20))

    lease: Mapped[Lease] = relationship(back_populates="installments")


class MaintenanceRequest(Base):
    __tablename__ = "maintenance_requests"

    id: Mapped[int] = mapped_column(primary_key=True)
    property_id: Mapped[int] = mapped_column(ForeignKey("properties.id"), index=True)
    reported_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    title: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(Text, default="")
    category: Mapped[str] = mapped_column(String(30), default="general")
    priority: Mapped[Priority] = mapped_column(Enum(Priority), default=Priority.normal)
    status: Mapped[MaintenanceStatus] = mapped_column(Enum(MaintenanceStatus), default=MaintenanceStatus.open)
    vendor: Mapped[str | None] = mapped_column(String(120))
    cost: Mapped[float | None] = mapped_column(Float)
    triage: Mapped[dict] = mapped_column(JSON, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime)

    property: Mapped[Property] = relationship()
    reporter: Mapped[User] = relationship()


class Notification(Base):
    __tablename__ = "notifications"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(30))
    title: Mapped[str] = mapped_column(String(200))
    body: Mapped[str] = mapped_column(String(400), default="")
    link: Mapped[str | None] = mapped_column(String(200))
    read: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)


class AuditEvent(Base):
    __tablename__ = "audit_events"

    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(60))
    entity: Mapped[str] = mapped_column(String(40))
    entity_id: Mapped[int] = mapped_column(Integer)
    detail: Mapped[str | None] = mapped_column(String(300))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)

    user: Mapped[User | None] = relationship()
