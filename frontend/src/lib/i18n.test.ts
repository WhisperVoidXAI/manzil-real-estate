import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dictionaries } from "./i18n-dict";

const en = dictionaries.en as Record<string, string>;
const ar = dictionaries.ar as Record<string, string>;

/** Keys built at runtime from API enums, e.g. t(`stage_${lead.stage}`). */
const FAMILIES: Record<string, string[]> = {
  kind: ["apartment", "villa", "townhouse", "office", "shop", "land"],
  status: ["draft", "active", "under_offer", "sold", "rented", "archived"],
  stage: ["new", "contacted", "viewing", "offer", "won", "lost"],
  band: ["hot", "warm", "cold"],
  priority: ["low", "normal", "high", "urgent"],
  mstatus: ["open", "assigned", "in_progress", "resolved"],
  inst: ["paid", "partial", "overdue", "due", "upcoming"],
  risk: ["low", "medium", "high"],
  risk_reason: ["late_payments", "open_arrears", "long_delays", "reliable_payer"],
  role: ["admin", "agent", "owner", "tenant"],
  method: ["cash", "card", "transfer", "cheque", "cliq"],
  lease: ["active", "ended", "terminated"],
  viewing: ["scheduled", "done", "cancelled", "no_show"],
  source: ["website", "social", "phone", "referral", "walk_in"],
  reason: ["has_phone", "has_email", "strong_intent", "wants_viewing", "browsing_only", "detailed_message", "budget_fits",
    "budget_close", "budget_low", "attended_viewing", "source_website", "source_social", "source_phone", "source_referral", "source_walk_in"],
  cat: ["plumbing", "electrical", "hvac", "appliance", "structural", "pest", "elevator", "general"],
  aging: ["0_30", "31_60", "61_90", "90_plus"],
  sort: ["newest", "price_asc", "price_desc", "area_desc", "popular"],
  dash_sub: ["admin", "agent", "owner"],
  act: ["create", "update", "register", "stage", "schedule", "viewing", "terminate", "payment", "inquiry", "archive"],
  ent: ["user", "lead", "viewing", "lease", "installment", "maintenance", "property"],
};

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? sources(path) : /\.tsx?$/.test(name) && !name.includes(".test.") ? [path] : [];
  });
}

describe("i18n dictionary", () => {
  it("has a non-empty English and Arabic string for every key", () => {
    expect(Object.keys(ar).sort()).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en)) {
      expect(en[key].trim(), key).not.toBe("");
      expect(ar[key].trim(), key).not.toBe("");
    }
  });

  it("covers every dynamically-built key", () => {
    const missing = Object.entries(FAMILIES).flatMap(([prefix, values]) => values.map((v) => `${prefix}_${v}`).filter((k) => !(k in en)));
    expect(missing).toEqual([]);
  });

  it("covers every key literal referenced in the source", () => {
    const missing = new Set<string>();
    for (const file of sources(join(__dirname, ".."))) {
      const code = readFileSync(file, "utf8");
      for (const m of code.matchAll(/\bt\("([a-z0-9_]+)"\)/g)) if (!(m[1] in en)) missing.add(m[1]);
      for (const arr of code.matchAll(/\[([^\]]*)\] as \(?DictKey/g)) {
        for (const m of arr[1].matchAll(/"([a-z0-9_]+)"/g)) if (!(m[1] in en)) missing.add(m[1]);
      }
    }
    expect([...missing]).toEqual([]);
  });
});
