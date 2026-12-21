export type Role = "admin" | "agent" | "owner" | "tenant";
export type Kind = "apartment" | "villa" | "townhouse" | "office" | "shop" | "land";
export type Listing = "sale" | "rent";
export type PropertyStatus = "draft" | "active" | "under_offer" | "sold" | "rented" | "archived";
export type Stage = "new" | "contacted" | "viewing" | "offer" | "won" | "lost";
export type Priority = "low" | "normal" | "high" | "urgent";
export type MStatus = "open" | "assigned" | "in_progress" | "resolved";
export type Signal = "below" | "fair" | "above";

export interface User { id: number; name: string; email: string; phone: string | null; role: Role; active: boolean; created_at: string }
export interface Person { id: number; name: string; email: string; phone: string | null }

export interface PropertyCard {
  id: number; ref: string; title_en: string; title_ar: string; kind: Kind; listing: Listing; status: PropertyStatus;
  district: string; lat: number; lng: number; price: number; area_sqm: number; bedrooms: number; bathrooms: number;
  furnished: boolean; parking: number; photos: string[]; featured: boolean; created_at: string;
  price_signal: Signal | null; favorite: boolean;
}

export interface PropertyDetail extends PropertyCard {
  description_en: string; description_ar: string; floor: number; year_built: number; amenities: string[]; views: number;
  owner: Person; agent: Person | null; closed_price: number | null; can_manage: boolean;
}

export interface Chip { key: string; value: string; label_en: string; label_ar: string }
export interface Page<T> { items: T[]; total: number; page: number; pages: number }
export interface SearchResult extends Page<PropertyCard> { understood: Chip[]; filters: Record<string, unknown> }

export interface Driver { key: string; label_en: string; label_ar: string; impact_pct: number }
export interface Comparable { id: number; title: string; price: number; area_sqm: number; district: string; kind: Kind; bedrooms: number; distance_km: number; similarity: number }
export interface Valuation {
  value: number; low: number; high: number; price_per_sqm: number; confidence: number; baseline: number;
  drivers: Driver[]; comparables: Comparable[]; model: { n: number; mape: number | null; r2: number | null };
  asking_price: number | null; verdict: Signal | null; gap_pct: number | null; gross_yield_pct: number | null;
}

export interface Viewing { id: number; lead_id: number; property_id: number; starts_at: string; status: "scheduled" | "done" | "cancelled" | "no_show"; feedback: string | null; property_title: string; lead_name: string }
export interface Lead {
  id: number; property_id: number; property_title_en: string; property_title_ar: string; property_price: number; property_listing: Listing;
  agent_id: number | null; agent_name: string | null; name: string; email: string | null; phone: string | null; message: string;
  budget: number | null; source: string; stage: Stage; score: number; band: "hot" | "warm" | "cold"; score_reasons: string[];
  lost_reason: string | null; created_at: string; updated_at: string; viewings: Viewing[];
}

export interface Risk { score: number; band: "low" | "medium" | "high"; on_time_rate: number | null; avg_days_late: number; arrears: number; reasons: string[] }
export interface Installment { id: number; due_date: string; amount: number; late_fee: number; paid_amount: number; paid_at: string | null; method: string | null; state: "paid" | "partial" | "overdue" | "due" | "upcoming" }
export interface Lease {
  id: number; ref: string; property_id: number; property_title_en: string; property_title_ar: string; district: string; photo: string | null;
  tenant: Person; owner_name: string; start_date: string; end_date: string; monthly_rent: number; deposit: number; payment_day: number;
  status: "active" | "ended" | "terminated"; notes: string | null; billed: number; paid: number; arrears: number;
  next_due: string | null; next_amount: number | null; days_left: number; risk: Risk;
}
export interface LeaseDetail extends Lease { installments: Installment[] }

export interface Triage { category: string; priority: Priority; vendor: string; sla_hours: number; cost_low: number; cost_high: number; confidence: number; reasons: string[]; safety: boolean }
export interface Maintenance {
  id: number; property_id: number; property_title_en: string; property_title_ar: string; district: string; reporter_name: string;
  title: string; description: string; category: string; priority: Priority; status: MStatus; vendor: string | null; cost: number | null;
  triage: Triage; created_at: string; resolved_at: string | null; sla_due: string; overdue: boolean;
}

export interface Notification { id: number; kind: string; title: string; body: string; link: string | null; read: boolean; created_at: string }

export interface Insight { kind: string; tone: "amber" | "red" | "brand" | "green"; count: number; title_en: string; title_ar: string; body_en: string; body_ar: string; property_id?: number }
export interface ManagerDashboard {
  role: Role;
  kpis: { listings: number; portfolio_value: number; occupancy: number | null; rent_roll: number; collection_rate: number | null; arrears: number; open_maintenance: number; urgent_maintenance: number; new_leads_7d: number; conversion: number | null; pipeline_value: number; active_leases: number };
  collections: { month: string; billed: number; collected: number }[];
  aging: Record<"0_30" | "31_60" | "61_90" | "90_plus", number>;
  funnel: { stage: Stage; count: number }[];
  occupancy_by_district: { district: string; leased: number; vacant: number }[];
  top_listings: { id: number; title_en: string; title_ar: string; views: number; price: number; listing: Listing; photo: string | null }[];
  watchlist: Lease[];
  maintenance: Maintenance[];
  insights: Insight[];
  activity: { id: number; user: string | null; action: string; entity: string; entity_id: number; detail: string | null; at: string }[];
}
export interface TenantDashboard {
  role: "tenant";
  leases: LeaseDetail[];
  upcoming: { id: number; lease_id: number; due_date: string; state: Installment["state"]; amount: number }[];
  requests: Maintenance[];
}

export interface DistrictStat { district: string; name_en: string; name_ar: string; lat: number; lng: number; listings: number; sale_ppsqm: number | null; rent_ppsqm: number | null; gross_yield: number | null; trend_pct: number | null }
export interface Market { districts: DistrictStat[]; index: { month: string; sale_ppsqm: number | null }[]; mix: { kind: Kind; count: number }[]; totals: { active: number; for_sale: number; for_rent: number; districts: number } }
