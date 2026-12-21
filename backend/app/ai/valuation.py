"""Automated valuation model (AVM).

A hedonic ridge regression on log(price), trained separately for sales and rentals on the
platform's own listings and closed deals. Every estimate comes with:

* an 80% prediction interval from the cross-validated residual spread,
* the drivers behind it — each feature group's effect against a typical property, in percent,
* the closest comparable properties (distance, size, rooms and type).

Pure NumPy: no heavyweight ML dependency, fast enough to refit whenever listings change.
"""

from __future__ import annotations

import math
import threading
from dataclasses import dataclass, field

import numpy as np

from ..geo import BY_KEY, DISTRICTS

KINDS = ("apartment", "villa", "townhouse", "office", "shop", "land")
PREMIUM = ("pool", "garden", "view", "gym", "security", "solar")
CURRENT_YEAR = 2026

GROUPS = {
    "district": ("Location", "الموقع"),
    "kind": ("Property type", "نوع العقار"),
    "area": ("Size", "المساحة"),
    "rooms": ("Bedrooms & bathrooms", "الغرف والحمامات"),
    "age": ("Building age", "عمر البناء"),
    "floor": ("Floor", "الطابق"),
    "furnished": ("Furnishing", "الفرش"),
    "parking": ("Parking", "المواقف"),
    "amenities": ("Premium amenities", "المزايا الفاخرة"),
}


@dataclass
class Features:
    kind: str
    district: str
    area_sqm: float
    bedrooms: int = 0
    bathrooms: int = 0
    floor: int = 0
    year_built: int = 2015
    furnished: bool = False
    parking: int = 0
    amenities: list[str] = field(default_factory=list)
    lat: float | None = None
    lng: float | None = None

    @classmethod
    def of(cls, obj) -> Features:
        return cls(
            kind=str(obj.kind.value if hasattr(obj.kind, "value") else obj.kind),
            district=obj.district,
            area_sqm=float(obj.area_sqm),
            bedrooms=int(obj.bedrooms or 0),
            bathrooms=int(obj.bathrooms or 0),
            floor=int(obj.floor or 0),
            year_built=int(obj.year_built or 2015),
            furnished=bool(obj.furnished),
            parking=int(obj.parking or 0),
            amenities=list(obj.amenities or []),
            lat=getattr(obj, "lat", None),
            lng=getattr(obj, "lng", None),
        )


@dataclass
class Sample:
    id: int
    features: Features
    price: float
    title: str = ""


def _columns() -> list[tuple[str, str]]:
    """(column name, driver group) for every model input except the intercept."""
    cols = [
        ("log_area", "area"),
        ("bedrooms", "rooms"),
        ("bathrooms", "rooms"),
        ("age", "age"),
        ("age_sq", "age"),
        ("floor", "floor"),
        ("furnished", "furnished"),
        ("parking", "parking"),
        ("premium", "amenities"),
    ]
    cols += [(f"d:{d.key}", "district") for d in DISTRICTS]
    cols += [(f"k:{k}", "kind") for k in KINDS]
    return cols


COLUMNS = _columns()


def vectorize(f: Features) -> np.ndarray:
    age = max(0, CURRENT_YEAR - f.year_built)
    premium = sum(1 for a in f.amenities if a in PREMIUM)
    values = {
        "log_area": math.log(max(f.area_sqm, 10)),
        "bedrooms": min(f.bedrooms, 8),
        "bathrooms": min(f.bathrooms, 8),
        "age": age / 10,
        "age_sq": (age / 10) ** 2,
        "floor": min(max(f.floor, -1), 12),
        "furnished": 1.0 if f.furnished else 0.0,
        "parking": min(f.parking, 4),
        "premium": premium,
        f"d:{f.district}": 1.0,
        f"k:{f.kind}": 1.0,
    }
    return np.array([values.get(name, 0.0) for name, _ in COLUMNS], dtype=float)


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


@dataclass
class Driver:
    key: str
    label_en: str
    label_ar: str
    impact_pct: float


@dataclass
class Comparable:
    id: int
    title: str
    price: float
    area_sqm: float
    district: str
    kind: str
    bedrooms: int
    distance_km: float
    similarity: int


@dataclass
class Estimate:
    value: float
    low: float
    high: float
    price_per_sqm: float
    confidence: int
    baseline: float
    drivers: list[Driver]
    comparables: list[Comparable]
    model: dict


class HedonicModel:
    """Ridge regression on log(price) with standardised inputs."""

    def __init__(self, alpha: float = 1.5):
        self.alpha = alpha
        self.weights: np.ndarray | None = None
        self.mean: np.ndarray | None = None
        self.scale: np.ndarray | None = None
        self.sigma = 0.25
        self.samples: list[Sample] = []
        self.metrics: dict = {"n": 0, "mape": None, "r2": None}

    # ── training ────────────────────────────────────────────────────────
    def _solve(self, x: np.ndarray, y: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        mean = x.mean(axis=0)
        scale = x.std(axis=0)
        scale[scale == 0] = 1.0
        z = np.hstack([np.ones((len(x), 1)), (x - mean) / scale])
        penalty = self.alpha * np.eye(z.shape[1])
        penalty[0, 0] = 0.0  # never shrink the intercept
        w = np.linalg.solve(z.T @ z + penalty, z.T @ y)
        return w, mean, scale

    def _predict_log(self, x: np.ndarray, w: np.ndarray, mean: np.ndarray, scale: np.ndarray) -> np.ndarray:
        z = np.hstack([np.ones((len(x), 1)), (x - mean) / scale])
        return z @ w

    def fit(self, samples: list[Sample], folds: int = 5) -> HedonicModel:
        self.samples = [s for s in samples if s.price > 0 and s.features.area_sqm > 0]
        n = len(self.samples)
        if n < 12:
            self.weights = None
            self.metrics = {"n": n, "mape": None, "r2": None}
            return self
        x = np.vstack([vectorize(s.features) for s in self.samples])
        y = np.log(np.array([s.price for s in self.samples]))

        # k-fold cross-validation for honest error metrics and the interval width
        order = np.random.default_rng(7).permutation(n)
        residuals = np.empty(n)
        for k in range(folds):
            test = order[k::folds]
            train = np.setdiff1d(order, test)
            w, m, s = self._solve(x[train], y[train])
            residuals[test] = y[test] - self._predict_log(x[test], w, m, s)
        self.sigma = float(np.sqrt(np.mean(residuals**2)))
        ape = np.abs(1 - np.exp(-residuals))  # |actual - predicted| / actual
        ss_res = float(np.sum(residuals**2))
        ss_tot = float(np.sum((y - y.mean()) ** 2)) or 1.0

        self.weights, self.mean, self.scale = self._solve(x, y)
        self.metrics = {
            "n": n,
            "mape": round(float(np.mean(ape)) * 100, 1),
            "r2": round(1 - ss_res / ss_tot, 3),
            "interval": "80%",
        }
        return self

    # ── inference ───────────────────────────────────────────────────────
    @property
    def ready(self) -> bool:
        return self.weights is not None

    def _fallback(self, f: Features, listing: str) -> float:
        tier = BY_KEY[f.district].tier if f.district in BY_KEY else 1.0
        per_sqm = 900 * tier if listing == "sale" else 4.2 * tier
        return per_sqm * f.area_sqm

    def quick(self, f: Features, listing: str) -> float:
        """Point estimate only (no comparables), cheap enough to run on every search result."""
        if not self.ready:
            return self._fallback(f, listing)
        assert self.mean is not None and self.scale is not None
        z = (vectorize(f) - self.mean) / self.scale
        return math.exp(float(self.weights[0] + z @ self.weights[1:]))

    def estimate(self, f: Features, listing: str, exclude_id: int | None = None, k: int = 5) -> Estimate:
        comps = self.comparables(f, exclude_id=exclude_id, k=k)
        if not self.ready:
            value = self._fallback(f, listing)
            return Estimate(
                value=round(value, -1),
                low=round(value * 0.8, -1),
                high=round(value * 1.2, -1),
                price_per_sqm=round(value / max(f.area_sqm, 1), 1),
                confidence=35,
                baseline=value,
                drivers=[],
                comparables=comps,
                model=self.metrics,
            )
        assert self.mean is not None and self.scale is not None
        x = vectorize(f)
        z = (x - self.mean) / self.scale
        w = self.weights[1:]
        log_value = float(self.weights[0] + z @ w)
        value = math.exp(log_value)
        spread = 1.2816 * self.sigma  # 80% interval

        # Contribution of each group against the average property (z = 0 by construction).
        contrib: dict[str, float] = {}
        for (_, group), c in zip(COLUMNS, z * w, strict=True):
            contrib[group] = contrib.get(group, 0.0) + float(c)
        drivers = [
            Driver(key=g, label_en=GROUPS[g][0], label_ar=GROUPS[g][1], impact_pct=round((math.exp(c) - 1) * 100, 1))
            for g, c in contrib.items()
            if abs(c) > 0.004
        ]
        drivers.sort(key=lambda d: abs(d.impact_pct), reverse=True)

        nearby = sum(1 for c in comps if c.similarity >= 70)
        confidence = int(max(30, min(96, 100 - self.sigma * 120 + nearby * 3)))
        return Estimate(
            value=_round_price(value),
            low=_round_price(value * math.exp(-spread)),
            high=_round_price(value * math.exp(spread)),
            price_per_sqm=round(value / max(f.area_sqm, 1), 1),
            confidence=confidence,
            baseline=_round_price(math.exp(float(self.weights[0]))),
            drivers=drivers,
            comparables=comps,
            model=self.metrics,
        )

    def comparables(self, f: Features, exclude_id: int | None = None, k: int = 5) -> list[Comparable]:
        center = BY_KEY.get(f.district)
        lat = f.lat if f.lat is not None else (center.lat if center else 31.96)
        lng = f.lng if f.lng is not None else (center.lng if center else 35.87)
        scored: list[tuple[float, Sample, float]] = []
        for s in self.samples:
            if s.id == exclude_id:
                continue
            sf = s.features
            slat = sf.lat if sf.lat is not None else lat
            slng = sf.lng if sf.lng is not None else lng
            km = haversine_km(lat, lng, slat, slng)
            penalty = (
                km / 1.5
                + abs(math.log(max(sf.area_sqm, 10) / max(f.area_sqm, 10))) * 3
                + abs(sf.bedrooms - f.bedrooms) * 0.6
                + (0 if sf.kind == f.kind else 3)
                + (0 if sf.district == f.district else 0.8)
            )
            scored.append((penalty, s, km))
        scored.sort(key=lambda t: t[0])
        return [
            Comparable(
                id=s.id,
                title=s.title,
                price=s.price,
                area_sqm=s.features.area_sqm,
                district=s.features.district,
                kind=s.features.kind,
                bedrooms=s.features.bedrooms,
                distance_km=round(km, 2),
                similarity=int(max(0, min(100, 100 - penalty * 12))),
            )
            for penalty, s, km in scored[:k]
        ]


def _round_price(value: float) -> float:
    if value >= 100_000:
        return round(value, -3)
    if value >= 10_000:
        return round(value, -2)
    if value >= 1_000:
        return round(value, -1)
    return round(value)


class ModelRegistry:
    """Keeps one fitted model per listing type and refits lazily after listings change."""

    def __init__(self) -> None:
        self._models: dict[str, HedonicModel] = {}
        self._dirty = True
        self._lock = threading.Lock()

    def invalidate(self) -> None:
        self._dirty = True

    def get(self, listing: str, loader) -> HedonicModel:
        with self._lock:
            if self._dirty or listing not in self._models:
                for lt in ("sale", "rent"):
                    self._models[lt] = HedonicModel().fit(loader(lt))
                self._dirty = False
            return self._models[listing]


registry = ModelRegistry()
