"use client";

import { AMENITIES, DISTRICTS, KINDS } from "@/lib/geo";
import type { DictKey } from "@/lib/i18n-dict";
import { useLocale } from "@/lib/providers";
import type { Kind, Listing } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Field, Input, Segmented, Select } from "./ui";

export interface Spec {
  kind: Kind; listing: Listing; district: string; area_sqm: number; bedrooms: number; bathrooms: number;
  floor: number; year_built: number; furnished: boolean; parking: number; amenities: string[];
}

export const DEFAULT_SPEC: Spec = {
  kind: "apartment", listing: "sale", district: "khalda", area_sqm: 160, bedrooms: 3, bathrooms: 2,
  floor: 2, year_built: 2018, furnished: false, parking: 1, amenities: ["elevator", "central_heating"],
};

/** The property attributes shared by the valuation tool and the listing editor. */
export function SpecForm({ value, onChange, lockListing }: { value: Spec; onChange: (s: Spec) => void; lockListing?: boolean }) {
  const { t, locale } = useLocale();
  const set = <K extends keyof Spec>(k: K, v: Spec[K]) => onChange({ ...value, [k]: v });
  const numeric = (k: keyof Spec) => (e: React.ChangeEvent<HTMLInputElement>) => set(k, Number(e.target.value) as never);
  const land = value.kind === "land";
  return (
    <div className="space-y-4">
      {!lockListing && (
        <Segmented value={value.listing} onChange={(v) => set("listing", v)} options={[{ value: "sale", label: t("for_sale") }, { value: "rent", label: t("for_rent") }]} />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t("type")}>
          <Select className="h-11 w-full" value={value.kind} onChange={(e) => set("kind", e.target.value as Kind)}>
            {KINDS.map((k) => <option key={k} value={k}>{t(`kind_${k}` as DictKey)}</option>)}
          </Select>
        </Field>
        <Field label={t("district")}>
          <Select className="h-11 w-full" value={value.district} onChange={(e) => set("district", e.target.value)}>
            {DISTRICTS.map((d) => <option key={d.key} value={d.key}>{locale === "ar" ? d.ar : d.en}</option>)}
          </Select>
        </Field>
        <Field label={`${t("area")} (${t("sqm")})`}><Input type="number" min={10} value={value.area_sqm} onChange={numeric("area_sqm")} /></Field>
        {!land && <Field label={t("year_built")}><Input type="number" min={1950} max={2030} value={value.year_built} onChange={numeric("year_built")} /></Field>}
        {!land && <Field label={t("bedrooms")}><Input type="number" min={0} max={20} value={value.bedrooms} onChange={numeric("bedrooms")} /></Field>}
        {!land && <Field label={t("bathrooms")}><Input type="number" min={0} max={20} value={value.bathrooms} onChange={numeric("bathrooms")} /></Field>}
        {(value.kind === "apartment" || value.kind === "office") && <Field label={t("floor")}><Input type="number" min={-3} max={60} value={value.floor} onChange={numeric("floor")} /></Field>}
        {!land && <Field label={t("parking")}><Input type="number" min={0} max={20} value={value.parking} onChange={numeric("parking")} /></Field>}
      </div>
      {!land && (
        <div>
          <p className="mb-2 text-sm font-medium">{t("amenities")}</p>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => set("furnished", !value.furnished)}
              className={cn("rounded-full border px-3 py-1 text-xs font-medium transition", value.furnished ? "border-brand-500 bg-brand-600 text-white" : "border-line hover:bg-surface-2")}>{t("furnished")}</button>
            {Object.entries(AMENITIES).map(([key, [en, ar]]) => {
              const on = value.amenities.includes(key);
              return (
                <button type="button" key={key} onClick={() => set("amenities", on ? value.amenities.filter((a) => a !== key) : [...value.amenities, key])}
                  className={cn("rounded-full border px-3 py-1 text-xs font-medium transition", on ? "border-brand-500 bg-brand-600 text-white" : "border-line hover:bg-surface-2")}>
                  {locale === "ar" ? ar : en}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
