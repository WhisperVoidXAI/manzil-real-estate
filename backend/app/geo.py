"""Reference data for the Amman market: districts, their centres and Arabic names, and catalogue labels."""

from dataclasses import dataclass


@dataclass(frozen=True)
class District:
    key: str
    name_en: str
    name_ar: str
    lat: float
    lng: float
    tier: float  # relative land value used only by the demo-data generator
    aliases: tuple[str, ...] = ()


DISTRICTS: tuple[District, ...] = (
    District("abdoun", "Abdoun", "عبدون", 31.9465, 35.8830, 1.32, ("عبدون",)),
    District("dabouq", "Dabouq", "دابوق", 31.9960, 35.8180, 1.22, ("دابوق",)),
    District("deir-ghbar", "Deir Ghbar", "دير غبار", 31.9560, 35.8420, 1.16, ("دير غبار", "deir ghbar")),
    District("um-uthaina", "Um Uthaina", "أم أذينة", 31.9625, 35.8740, 1.12, ("ام اذينة", "أم أذينة", "um uthaina")),
    District("sweifieh", "Sweifieh", "الصويفية", 31.9550, 35.8620, 1.02, ("الصويفية", "صويفية")),
    District("rabieh", "Al-Rabieh", "الرابية", 31.9760, 35.8750, 1.01, ("الرابية", "rabieh", "rabia")),
    District("shmeisani", "Shmeisani", "الشميساني", 31.9690, 35.9000, 0.96, ("الشميساني", "شميساني")),
    District("khalda", "Khalda", "خلدا", 31.9990, 35.8380, 0.90, ("خلدا",)),
    District("jabal-amman", "Jabal Amman", "جبل عمان", 31.9510, 35.9120, 0.86, ("جبل عمان", "jabal amman")),
    District("weibdeh", "Al-Weibdeh", "اللويبدة", 31.9600, 35.9230, 0.78, ("اللويبدة", "weibdeh")),
    District("jandaweel", "Al-Jandaweel", "الجندويل", 31.9770, 35.8320, 0.88, ("الجندويل", "jandaweel")),
    District("tlaa-ali", "Tla' Al-Ali", "تلاع العلي", 31.9960, 35.8660, 0.80, ("تلاع العلي", "tla al ali", "tlaa ali")),
    District("marj-al-hamam", "Marj Al-Hamam", "مرج الحمام", 31.8930, 35.8400, 0.68, ("مرج الحمام", "marj")),
    District("jubeiha", "Jubeiha", "الجبيهة", 32.0200, 35.8690, 0.66, ("الجبيهة", "جبيهة")),
)

BY_KEY = {d.key: d for d in DISTRICTS}

KIND_AR = {
    "apartment": "شقة",
    "villa": "فيلا",
    "townhouse": "تاون هاوس",
    "office": "مكتب",
    "shop": "محل تجاري",
    "land": "أرض",
}

AMENITIES = {
    "elevator": ("Elevator", "مصعد"),
    "balcony": ("Balcony", "شرفة"),
    "garden": ("Private garden", "حديقة خاصة"),
    "pool": ("Swimming pool", "مسبح"),
    "central_heating": ("Central heating", "تدفئة مركزية"),
    "ac": ("Air conditioning", "تكييف"),
    "security": ("24/7 security", "حراسة على مدار الساعة"),
    "storage": ("Storage room", "مخزن"),
    "solar": ("Solar panels", "طاقة شمسية"),
    "maid_room": ("Maid's room", "غرفة خادمة"),
    "gym": ("Gym", "نادٍ رياضي"),
    "view": ("City view", "إطلالة على المدينة"),
}


def district_name(key: str, locale: str = "en") -> str:
    d = BY_KEY.get(key)
    if d is None:
        return key
    return d.name_ar if locale == "ar" else d.name_en
