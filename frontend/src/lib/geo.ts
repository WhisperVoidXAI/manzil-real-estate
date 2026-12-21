/** Mirrors backend/app/geo.py — district keys, names and map centres. */
export const DISTRICTS = [
  { key: "abdoun", en: "Abdoun", ar: "عبدون", lat: 31.9465, lng: 35.883 },
  { key: "dabouq", en: "Dabouq", ar: "دابوق", lat: 31.996, lng: 35.818 },
  { key: "deir-ghbar", en: "Deir Ghbar", ar: "دير غبار", lat: 31.956, lng: 35.842 },
  { key: "um-uthaina", en: "Um Uthaina", ar: "أم أذينة", lat: 31.9625, lng: 35.874 },
  { key: "sweifieh", en: "Sweifieh", ar: "الصويفية", lat: 31.955, lng: 35.862 },
  { key: "rabieh", en: "Al-Rabieh", ar: "الرابية", lat: 31.976, lng: 35.875 },
  { key: "shmeisani", en: "Shmeisani", ar: "الشميساني", lat: 31.969, lng: 35.9 },
  { key: "khalda", en: "Khalda", ar: "خلدا", lat: 31.999, lng: 35.838 },
  { key: "jabal-amman", en: "Jabal Amman", ar: "جبل عمان", lat: 31.951, lng: 35.912 },
  { key: "weibdeh", en: "Al-Weibdeh", ar: "اللويبدة", lat: 31.96, lng: 35.923 },
  { key: "jandaweel", en: "Al-Jandaweel", ar: "الجندويل", lat: 31.977, lng: 35.832 },
  { key: "tlaa-ali", en: "Tla' Al-Ali", ar: "تلاع العلي", lat: 31.996, lng: 35.866 },
  { key: "marj-al-hamam", en: "Marj Al-Hamam", ar: "مرج الحمام", lat: 31.893, lng: 35.84 },
  { key: "jubeiha", en: "Jubeiha", ar: "الجبيهة", lat: 32.02, lng: 35.869 },
] as const;

export const AMENITIES: Record<string, [string, string]> = {
  elevator: ["Elevator", "مصعد"], balcony: ["Balcony", "شرفة"], garden: ["Private garden", "حديقة خاصة"],
  pool: ["Swimming pool", "مسبح"], central_heating: ["Central heating", "تدفئة مركزية"], ac: ["Air conditioning", "تكييف"],
  security: ["24/7 security", "حراسة على مدار الساعة"], storage: ["Storage room", "مخزن"], solar: ["Solar panels", "طاقة شمسية"],
  maid_room: ["Maid's room", "غرفة خادمة"], gym: ["Gym", "نادٍ رياضي"], view: ["City view", "إطلالة على المدينة"],
};

export const KINDS = ["apartment", "villa", "townhouse", "office", "shop", "land"] as const;

export function districtName(key: string, locale: string): string {
  const d = DISTRICTS.find((x) => x.key === key);
  return d ? (locale === "ar" ? d.ar : d.en) : key;
}

export const AMMAN_CENTER: [number, number] = [31.968, 35.87];
