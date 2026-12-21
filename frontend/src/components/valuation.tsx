"use client";

import Link from "next/link";
import { Brain, Gauge, MapPin, ShieldCheck } from "lucide-react";
import { districtName } from "@/lib/geo";
import { useLocale } from "@/lib/providers";
import type { Valuation } from "@/lib/types";
import { cn, money, num, pct } from "@/lib/utils";
import { PriceSignal } from "./property";
import { Card, ProgressRing } from "./ui";

/** Where the asking price falls inside the model's 80% interval. */
export function RangeBar({ v, rent }: { v: Valuation; rent?: boolean }) {
  const { t, locale } = useLocale();
  const lo = v.low * 0.85;
  const hi = v.high * 1.15;
  const pos = (x: number) => `${Math.min(100, Math.max(0, ((x - lo) / (hi - lo)) * 100))}%`;
  const fmt = (x: number) => money(x, locale, { compact: !rent });
  return (
    <div className="pt-8 pb-7">
      <div className="relative h-3 rounded-full bg-gradient-to-r from-emerald-400 via-sky-400 to-amber-400">
        <div className="absolute inset-y-0 rounded-full border-2 border-white/80 bg-white/25 dark:border-white/40" style={{ insetInlineStart: pos(v.low), width: `calc(${pos(v.high)} - ${pos(v.low)})` }} />
        <div className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-brand-600 shadow rtl:translate-x-1/2" style={{ insetInlineStart: pos(v.value) }} />
        {v.asking_price != null && (
          <div className="absolute -top-8 -translate-x-1/2 text-center rtl:translate-x-1/2" style={{ insetInlineStart: pos(v.asking_price) }}>
            <span className="whitespace-nowrap rounded-md bg-ink px-1.5 py-0.5 text-[10px] font-bold text-bg">{t("asking")} {fmt(v.asking_price)}</span>
            <div className="mx-auto mt-0.5 h-5 w-0.5 bg-ink" />
          </div>
        )}
      </div>
      <div className="mt-3 flex justify-between text-xs text-muted">
        <span>{t("low")} {fmt(v.low)}</span>
        <span className="font-semibold text-ink">{t("estimate")} {fmt(v.value)}</span>
        <span>{t("high")} {fmt(v.high)}</span>
      </div>
    </div>
  );
}

export function Drivers({ v }: { v: Valuation }) {
  const { locale } = useLocale();
  const max = Math.max(...v.drivers.map((d) => Math.abs(d.impact_pct)), 1);
  return (
    <ul className="space-y-2.5">
      {v.drivers.slice(0, 7).map((d) => {
        const positive = d.impact_pct >= 0;
        const width = `${(Math.abs(d.impact_pct) / max) * 50}%`;
        return (
          <li key={d.key} className="grid grid-cols-[120px_1fr_56px] items-center gap-3 text-sm">
            <span className="truncate text-muted">{locale === "ar" ? d.label_ar : d.label_en}</span>
            <div className="relative h-2.5 rounded-full bg-surface-2">
              <div className="absolute inset-y-0 start-1/2 w-px bg-line" />
              <div className={cn("absolute inset-y-0 rounded-full", positive ? "start-1/2 bg-emerald-500" : "end-1/2 bg-rose-500")} style={{ width }} />
            </div>
            <span className={cn("text-end font-semibold tabular-nums", positive ? "text-emerald-600" : "text-rose-600")}>{pct(d.impact_pct, locale, 1, true)}</span>
          </li>
        );
      })}
    </ul>
  );
}

export function ValuationPanel({ v, rent, compact }: { v: Valuation; rent?: boolean; compact?: boolean }) {
  const { t, locale } = useLocale();
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-5">
        <ProgressRing value={v.confidence} size={64} stroke={6} label={`${v.confidence}`} />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted">{t("ai_estimate")}</p>
          <p className="mt-0.5 text-3xl font-bold tracking-tight">{money(v.value, locale)}{rent && <span className="text-base font-medium text-muted"> {t("per_month")}</span>}</p>
          <p className="mt-0.5 text-sm text-muted">{money(v.price_per_sqm, locale, { digits: rent ? 1 : 0 })} / {t("sqm")} · {t("confidence")} {v.confidence}/100</p>
        </div>
        {v.verdict && (
          <div className="text-end">
            <PriceSignal signal={v.verdict} />
            {v.gap_pct != null && <p className="mt-1 text-xs text-muted">{t("asking_vs")} {pct(v.gap_pct, locale, 1, true)}</p>}
          </div>
        )}
      </div>
      <RangeBar v={v} rent={rent} />
      <div>
        <p className="mb-3 flex items-center gap-2 text-sm font-semibold"><Gauge className="size-4 text-brand-500" />{t("what_drives")}</p>
        <Drivers v={v} />
      </div>
      {!compact && v.comparables.length > 0 && (
        <div>
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold"><MapPin className="size-4 text-brand-500" />{t("comparables")}</p>
          <ul className="divide-y divide-line rounded-2xl border border-line">
            {v.comparables.map((c) => (
              <li key={c.id}>
                <Link href={`/properties/${c.id}`} className="flex items-center gap-3 px-4 py-3 text-sm transition hover:bg-surface-2">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{c.title}</p>
                    <p className="text-xs text-muted">{districtName(c.district, locale)} · {num(c.area_sqm, locale)} {t("sqm")} · {num(c.distance_km, locale, 1)} {t("km")}</p>
                  </div>
                  <div className="text-end">
                    <p className="font-semibold">{money(c.price, locale, { compact: !rent })}</p>
                    <p className="text-xs text-muted">{t("match")} {c.similarity}%</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl bg-surface-2/70 px-4 py-3 text-xs text-muted">
        <span className="flex items-center gap-1.5"><Brain className="size-3.5" />{t("model_note")}</span>
        {v.model.mape != null && <span>{t("model_error")} ±{num(v.model.mape, locale, 1)}%</span>}
        {v.model.r2 != null && <span>R² {num(v.model.r2, locale, 2)}</span>}
        <span>{num(v.model.n, locale)} {t("model_samples")}</span>
        {v.gross_yield_pct != null && <span className="flex items-center gap-1"><ShieldCheck className="size-3.5" />{t("gross_yield")} {pct(v.gross_yield_pct, locale, 2)}</span>}
      </div>
    </div>
  );
}

export function ValuationCard({ v, rent }: { v: Valuation; rent?: boolean }) {
  const { t } = useLocale();
  return (
    <Card className="p-6">
      <div className="mb-5 flex items-center gap-3">
        <div className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white"><Brain className="size-5" /></div>
        <div>
          <h3 className="font-semibold">{t("ai_valuation")}</h3>
          <p className="text-sm text-muted">{t("ai_valuation_sub")}</p>
        </div>
      </div>
      <ValuationPanel v={v} rent={rent} />
    </Card>
  );
}
