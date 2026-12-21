"use client";

import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, BarChart3 } from "lucide-react";
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Map } from "@/components/map";
import { SiteFooter, SiteHeader } from "@/components/site";
import { Card, CardHeader, Segmented, Skeleton, StatCard } from "@/components/ui";
import type { DictKey } from "@/lib/i18n-dict";
import { useLocale } from "@/lib/providers";
import type { Market } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn, day, money, num, pct } from "@/lib/utils";
import { Building2, Home, KeyRound, MapPinned } from "lucide-react";

export default function MarketPage() {
  const { t, locale } = useLocale();
  const { data } = useApi<Market>("/api/market");
  const [metric, setMetric] = useState<"sale_ppsqm" | "gross_yield">("sale_ppsqm");

  const values = data?.districts.map((d) => d[metric] ?? 0) ?? [];
  const max = Math.max(...values, 1);
  const min = Math.min(...values.filter(Boolean), max);
  const bubbles = (data?.districts ?? []).map((d) => {
    const v = d[metric] ?? 0;
    const k = (v - min) / Math.max(max - min, 1e-6);
    return {
      key: d.district, lat: d.lat, lng: d.lng, value: v, radius: 14 + k * 22,
      color: metric === "sale_ppsqm" ? `hsl(${230 - k * 40} 85% ${60 - k * 18}%)` : `hsl(${150 - k * 30} 70% ${55 - k * 15}%)`,
      label: `${locale === "ar" ? d.name_ar : d.name_en} · ${metric === "sale_ppsqm" ? money(v, locale) : pct(v, locale)}`,
    };
  });

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-300">{t("nav_market")}</p>
        <h1 className="mt-2 font-display text-4xl font-bold tracking-tight">{t("market_page_title")}</h1>
        <p className="mt-3 max-w-2xl text-lg text-muted">{t("market_page_sub")}</p>

        {!data ? <Skeleton className="mt-8 h-96" /> : (
          <>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard label={t("stat_active")} value={num(data.totals.active, locale)} icon={<Building2 className="size-5" />} />
              <StatCard label={t("for_sale")} value={num(data.totals.for_sale, locale)} icon={<Home className="size-5" />} tone="amber" />
              <StatCard label={t("for_rent")} value={num(data.totals.for_rent, locale)} icon={<KeyRound className="size-5" />} tone="green" />
              <StatCard label={t("stat_districts")} value={num(data.totals.districts, locale)} icon={<MapPinned className="size-5" />} tone="rose" />
            </div>

            <div className="mt-6 grid gap-6 lg:grid-cols-5">
              <Card className="overflow-hidden lg:col-span-3">
                <div className="flex flex-wrap items-center justify-between gap-3 p-5">
                  <h3 className="font-semibold">{t("district_map")}</h3>
                  <Segmented value={metric} onChange={setMetric} options={[{ value: "sale_ppsqm", label: t("ppsqm") }, { value: "gross_yield", label: t("gross_yield") }]} />
                </div>
                <div className="h-[420px]"><Map bubbles={bubbles} fit={false} zoom={12} /></div>
              </Card>
              <Card className="flex flex-col lg:col-span-2">
                <CardHeader title={t("price_index")} subtitle={t("price_index_sub")} icon={<BarChart3 className="size-5" />} />
                <div className="min-h-80 flex-1 p-4">
                  <ResponsiveContainer>
                    <AreaChart data={data.index} margin={{ left: 0, right: 8, top: 10 }}>
                      <defs><linearGradient id="idx" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3b65f5" stopOpacity={0.35} /><stop offset="1" stopColor="#3b65f5" stopOpacity={0} /></linearGradient></defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                      <XAxis dataKey="month" tickFormatter={(m: string) => day(`${m}-01`, locale, { month: "short" })} tick={{ fontSize: 11, fill: "var(--muted)" }} axisLine={false} tickLine={false} reversed={locale === "ar"} />
                      <YAxis domain={["dataMin - 30", "dataMax + 30"]} tick={{ fontSize: 11, fill: "var(--muted)" }} axisLine={false} tickLine={false} width={44} orientation={locale === "ar" ? "right" : "left"} />
                      <Tooltip formatter={(v: number) => money(v, locale)} labelFormatter={(m: string) => day(`${m}-01`, locale, { month: "long", year: "numeric" })} contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12 }} />
                      <Area type="monotone" dataKey="sale_ppsqm" stroke="#2547ea" strokeWidth={2.5} fill="url(#idx)" connectNulls />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </Card>
            </div>

            <Card className="mt-6 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <thead className="bg-surface-2/60 text-xs uppercase tracking-wider text-muted">
                    <tr>{(["district", "ppsqm", "rent_ppsqm", "gross_yield", "trend_12m", "stat_active"] as DictKey[]).map((h) => <th key={h} className="px-5 py-3 text-start font-semibold">{t(h)}</th>)}</tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {data.districts.map((d) => (
                      <tr key={d.district} className="transition hover:bg-surface-2/50">
                        <td className="px-5 py-3 font-medium"><a href={`/search?district=${d.district}`} className="hover:text-brand-600">{locale === "ar" ? d.name_ar : d.name_en}</a></td>
                        <td className="px-5 py-3 tabular-nums">{d.sale_ppsqm ? money(d.sale_ppsqm, locale) : "—"}</td>
                        <td className="px-5 py-3 tabular-nums">{d.rent_ppsqm ? money(d.rent_ppsqm, locale, { digits: 2 }) : "—"}</td>
                        <td className="px-5 py-3 tabular-nums">{pct(d.gross_yield, locale, 2)}</td>
                        <td className="px-5 py-3">
                          <span className={cn("inline-flex items-center gap-1 font-semibold tabular-nums", (d.trend_pct ?? 0) >= 0 ? "text-emerald-600" : "text-rose-600")}>
                            {(d.trend_pct ?? 0) >= 0 ? <ArrowUpRight className="size-4" /> : <ArrowDownRight className="size-4" />}{pct(d.trend_pct, locale, 1, true)}
                          </span>
                        </td>
                        <td className="px-5 py-3 tabular-nums">{num(d.listings, locale)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="border-t border-line px-5 py-3 text-xs text-muted">{t("market_method")}</p>
            </Card>
          </>
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
