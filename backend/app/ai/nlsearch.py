"""Natural-language property search in Arabic and English.

Turns "3 bedroom furnished apartment for rent in Abdoun under 900" or
"فيلا للبيع في دابوق مع مسبح بأقل من 600 ألف" into structured filters, plus a list of
"chips" that explain what was understood. Deterministic and fast; when an LLM is configured
it may refine the result, but the rule-based parse is always the safety net.
"""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field

from ..geo import AMENITIES, DISTRICTS, KIND_AR

_AR_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩٫٬", "0123456789.,")

KIND_WORDS = {
    "apartment": ("apartment", "apartments", "flat", "flats", "شقة", "شقه", "شقق"),
    "villa": ("villa", "villas", "فيلا", "فلة", "فلل", "فيلل"),
    "townhouse": ("townhouse", "town house", "تاون هاوس", "تاون"),
    "office": ("office", "offices", "مكتب", "مكاتب"),
    "shop": ("shop", "store", "retail", "محل", "محلات"),
    "land": ("land", "plot", "أرض", "ارض", "أراضي", "اراضي"),
}
RENT_WORDS = ("for rent", "rent", "rental", "lease", "monthly", "للإيجار", "للايجار", "إيجار", "ايجار", "شهري")
SALE_WORDS = ("for sale", "sale", "buy", "purchase", "للبيع", "بيع", "شراء", "تمليك")
AMENITY_WORDS = {
    "pool": ("pool", "swimming", "مسبح", "بركة"),
    "garden": ("garden", "yard", "حديقة", "حديقه", "حوش"),
    "elevator": ("elevator", "lift", "مصعد"),
    "view": ("view", "إطلالة", "اطلالة", "إطلاله"),
    "gym": ("gym", "نادي", "جيم"),
    "solar": ("solar", "طاقة شمسية"),
    "central_heating": ("central heating", "تدفئة مركزية", "تدفئه مركزيه"),
}
AR_NUMBERS = {
    "واحدة": 1,
    "واحد": 1,
    "غرفتين": 2,
    "غرفتان": 2,
    "اثنتين": 2,
    "اثنين": 2,
    "ثلاث": 3,
    "ثلاثة": 3,
    "أربع": 4,
    "اربع": 4,
    "أربعة": 4,
    "خمس": 5,
    "خمسة": 5,
    "ست": 6,
    "ستة": 6,
}
EN_NUMBERS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "studio": 0}

UNDER_WORDS = (
    r"under|below|less than|max(?:imum)?|up to|budget|<|تحت|أقل من|اقل من|بأقل من|باقل من|حد أقصى|ميزانية"
    r"|لا يزيد عن"
)
_NUM = r"(\d+(?:[.,]\d+)?)\s*(k|K|ألف|الف|آلاف|الاف|thousand|m|M|million|مليون)?"


@dataclass
class Chip:
    key: str
    value: str
    label_en: str
    label_ar: str


@dataclass
class ParsedQuery:
    listing: str | None = None
    kind: str | None = None
    district: str | None = None
    min_price: float | None = None
    max_price: float | None = None
    min_bedrooms: int | None = None
    min_area: float | None = None
    furnished: bool | None = None
    amenities: list[str] = field(default_factory=list)
    min_parking: int | None = None
    min_year: int | None = None
    sort: str | None = None
    keywords: str = ""
    chips: list[Chip] = field(default_factory=list)

    def filters(self) -> dict:
        data = asdict(self)
        data.pop("chips")
        return {k: v for k, v in data.items() if v not in (None, [], "")}


def _amount(number: str, unit: str | None) -> float:
    value = float(number.replace(",", ""))
    if unit:
        u = unit.lower()
        if u in ("k", "ألف", "الف", "آلاف", "الاف", "thousand"):
            value *= 1_000
        elif u in ("m", "million", "مليون"):
            value *= 1_000_000
    return value


def _has(text: str, words: tuple[str, ...]) -> bool:
    pattern = r"(?<![\w\u0600-\u06FF])(?:وبال|وال|بال|لل|ال|و|ب)?{}(?![\w\u0600-\u06FF])"
    return any(re.search(pattern.format(re.escape(w)), text) for w in words)


def _money(value: float) -> str:
    if value >= 1_000_000:
        return f"{value / 1_000_000:g}M"
    if value >= 1_000:
        return f"{value / 1_000:g}k"
    return f"{value:g}"


def parse_query(raw: str) -> ParsedQuery:
    q = ParsedQuery()
    text = " " + raw.translate(_AR_DIGITS).lower().strip() + " "
    text = re.sub(r"(?<=\d),(?=\d{3})", "", text)  # 120,000 → 120000

    # listing type
    if _has(text, RENT_WORDS):
        q.listing = "rent"
        q.chips.append(Chip("listing", "rent", "For rent", "للإيجار"))
    elif _has(text, SALE_WORDS):
        q.listing = "sale"
        q.chips.append(Chip("listing", "sale", "For sale", "للبيع"))

    # property type
    for kind, words in KIND_WORDS.items():
        if _has(text, words):
            q.kind = kind
            q.chips.append(Chip("kind", kind, kind.capitalize(), KIND_AR[kind]))
            break

    # district (longest alias first so "jabal amman" wins over "amman")
    candidates = []
    for d in DISTRICTS:
        for alias in (d.name_en.lower(), d.key.replace("-", " "), *d.aliases):
            candidates.append((alias.lower(), d))
    for alias, d in sorted(candidates, key=lambda c: -len(c[0])):
        if alias in text:
            q.district = d.key
            q.chips.append(Chip("district", d.key, d.name_en, d.name_ar))
            break

    # bedrooms: "3 bed", "3br", "3 غرف", "ثلاث غرف", "غرفتين"
    m = re.search(r"(\d+)\s*(?:\+\s*)?(?:bed(?:room)?s?|br|bhk|غرف|غرفة|غرفه|نوم)", text)
    if m:
        q.min_bedrooms = int(m.group(1))
        text = text.replace(m.group(0), " ")
    else:
        for word, n in {**AR_NUMBERS, **EN_NUMBERS}.items():
            if re.search(rf"{word}\s*(?:bed(?:room)?s?|غرف|غرفة|غرف نوم)", text) or (word == "غرفتين" and word in text):
                q.min_bedrooms = n
                break
    if q.min_bedrooms is not None:
        q.chips.append(
            Chip("min_bedrooms", str(q.min_bedrooms), f"{q.min_bedrooms}+ bedrooms", f"{q.min_bedrooms}+ غرف")
        )

    # area: "200 sqm", "200 m2", "200 متر"
    m = re.search(r"(\d+)\s*(?:sqm|sq\.?\s*m|m2|m²|square meters?|متر مربع|متر|م2|م²)", text)
    if m:
        q.min_area = float(m.group(1))
        text = text.replace(m.group(0), " ")
        q.chips.append(Chip("min_area", m.group(1), f"≥ {m.group(1)} m²", f"≥ {m.group(1)} م²"))

    # price: between X and Y / under X / over X / budget X
    m = re.search(rf"(?:between|من|بين)\s*{_NUM}\s*(?:and|to|-|و|الى|إلى)\s*{_NUM}", text)
    if m:
        q.min_price = _amount(m.group(1), m.group(2) or m.group(4))
        q.max_price = _amount(m.group(3), m.group(4))
    else:
        under = re.search(
            rf"(?:{UNDER_WORDS})\s*{_NUM}",
            text,
        )
        over = re.search(rf"(?:over|above|more than|min(?:imum)?|>|فوق|أكثر من|اكثر من|لا يقل عن)\s*{_NUM}", text)
        if under:
            q.max_price = _amount(under.group(1), under.group(2))
        if over:
            q.min_price = _amount(over.group(1), over.group(2))
    if q.max_price is not None:
        q.chips.append(
            Chip("max_price", str(q.max_price), f"≤ {_money(q.max_price)} JOD", f"≤ {_money(q.max_price)} د.أ")
        )
    if q.min_price is not None:
        q.chips.append(
            Chip("min_price", str(q.min_price), f"≥ {_money(q.min_price)} JOD", f"≥ {_money(q.min_price)} د.أ")
        )
    # a budget alone implies the listing type when it was not stated
    if q.listing is None and q.max_price is not None:
        q.listing = "rent" if q.max_price < 5_000 else "sale"

    # furnishing, parking, amenities, age
    if re.search(r"unfurnished|غير مفروش", text):
        q.furnished = False
        q.chips.append(Chip("furnished", "false", "Unfurnished", "غير مفروشة"))
    elif re.search(r"furnished|مفروش", text):
        q.furnished = True
        q.chips.append(Chip("furnished", "true", "Furnished", "مفروشة"))
    if re.search(r"parking|garage|موقف|كراج|مواقف", text):
        q.min_parking = 1
        q.chips.append(Chip("min_parking", "1", "With parking", "مع موقف"))
    for amenity, words in AMENITY_WORDS.items():
        if _has(text, words):
            q.amenities.append(amenity)
            en, ar = AMENITIES[amenity]
            q.chips.append(Chip("amenity", amenity, en, ar))
    if re.search(r"new build|newly built|brand new|new building|جديد|حديث", text):
        q.min_year = 2019
        q.chips.append(Chip("min_year", "2019", "Built 2019+", "بناء حديث (2019+)"))

    # ordering hints
    if re.search(r"cheapest|lowest price|الأرخص|الارخص|أرخص|ارخص", text):
        q.sort = "price_asc"
    elif re.search(r"largest|biggest|الأكبر|الاكبر|أكبر", text):
        q.sort = "area_desc"
    elif re.search(r"newest|latest|الأحدث|الاحدث", text):
        q.sort = "newest"
    return q
