"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Download, KeyRound, Search } from "lucide-react";
import { Photo } from "@/components/property";
import { RiskBadge } from "@/components/status";
import { Avatar, Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, ProgressBar, Segmented, Skeleton, StatCard } from "@/components/ui";
import { download } from "@/lib/api";
import { districtName } from "@/lib/geo";
import type { DictKey } from "@/lib/i18n-dict";
import { useAuth, useLocale } from "@/lib/providers";
import type { Lease } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn, day, money, num, pct, title } from "@/lib/utils";
import { AlertTriangle, Banknote, Gauge } from "lucide-react";

export default function LeasesPage() {
  const { t, locale } = useLocale();
  const { user } = useAuth();
  const [status, setStatus] = useState<"active" | "ended" | "">("active");
  const [risk, setRisk] = useState<"" | "high" | "medium" | "low">("");
  const [q, setQ] = useState("");
  const { data, error, loading, reload } = useApi<Lease[]>(`/api/leases${status ? `?status=${status}` : ""}`);
  const rows = useMemo(() => (data ?? []).filter((l) => (!risk || l.risk.band === risk) &&
    (!q || `${l.tenant.name} ${l.ref} ${l.property_title_en} ${l.property_title_ar}`.toLowerCase().includes(q.toLowerCase()))), [data, risk, q]);
  const totals = useMemo(() => {
    const list = data ?? [];
    const billed = list.reduce((a, l) => a + l.billed, 0);
    return {
      rent: list.filter((l) => l.status === "active").reduce((a, l) => a + l.monthly_rent, 0),
      arrears: list.reduce((a, l) => a + l.arrears, 0),
      collection: billed ? (list.reduce((a, l) => a + l.paid, 0) / billed) * 100 : null,
      high: list.filter((l) => l.risk.band === "high").length,
    };
  }, [data]);
  const manager = user?.role !== "tenant";

  return (
    <div className="space-y-6">
      <PageHeader title={t("nav_leases")} subtitle={t(manager ? "leases_sub" : "leases_sub_tenant")}
        action={manager && <Button variant="secondary" onClick={() => void download("/api/leases/rent-roll.csv", "rent-roll.csv")}><Download className="size-4" />{t("rent_roll")}</Button>} />
      {manager && data && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label={t("kpi_rent_roll")} value={money(totals.rent, locale)} icon={<Banknote className="size-5" />} />
          <StatCard label={t("kpi_collection")} value={pct(totals.collection, locale)} icon={<Gauge className="size-5" />} tone="green" />
          <StatCard label={t("arrears")} value={money(totals.arrears, locale)} icon={<AlertTriangle className="size-5" />} tone="rose" />
          <StatCard label={t("high_risk")} value={num(totals.high, locale)} icon={<KeyRound className="size-5" />} tone="amber" />
        </div>
      )}
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="relative min-w-[220px] flex-1"><Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search_leases")} className="h-10 ps-10" /></div>
        <Segmented value={status} onChange={setStatus} options={[{ value: "active", label: t("lease_active") }, { value: "ended", label: t("lease_ended") }, { value: "", label: t("all") }]} />
        {manager && <Segmented value={risk} onChange={setRisk} options={[{ value: "", label: t("any_risk") }, { value: "high", label: t("risk_high") }, { value: "medium", label: t("risk_medium") }, { value: "low", label: t("risk_low") }]} />}
      </Card>
      {error && <ErrorState title={t("error_title")} message={error} onRetry={reload} retry={t("retry")} />}
      {loading && !data && <Skeleton className="h-96" />}
      {data && (rows.length === 0 ? <EmptyState icon={<KeyRound className="size-5" />} title={t("no_leases")} /> : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm">
              <thead className="bg-surface-2/60 text-xs uppercase tracking-wider text-muted">
                <tr>{(["property", "tenant", "monthly_rent", "term", "collected", "arrears", "ai_risk"] as DictKey[]).map((h) => <th key={h} className="whitespace-nowrap px-5 py-3 text-start font-semibold">{t(h)}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((l) => {
                  const rate = l.billed ? (l.paid / l.billed) * 100 : 100;
                  return (
                    <tr key={l.id} className="transition hover:bg-surface-2/50">
                      <td className="px-5 py-3">
                        <Link href={`/app/leases/${l.id}`} className="flex items-center gap-3">
                          <Photo src={l.photo} alt="" className="size-11 shrink-0 rounded-xl" />
                          <div className="min-w-0"><p className="max-w-[260px] truncate font-medium">{title({ title_en: l.property_title_en, title_ar: l.property_title_ar }, locale)}</p><p className="text-xs text-muted"><span className="font-mono">{l.ref}</span> · {districtName(l.district, locale)}</p></div>
                        </Link>
                      </td>
                      <td className="px-5 py-3"><div className="flex items-center gap-2"><Avatar name={l.tenant.name} size="sm" /><span className="whitespace-nowrap">{l.tenant.name}</span></div></td>
                      <td className="whitespace-nowrap px-5 py-3 font-semibold">{money(l.monthly_rent, locale)}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-xs text-muted">{day(l.start_date, locale)} → {day(l.end_date, locale)}{l.status !== "active" && <Badge tone="gray" className="ms-2">{t(`lease_${l.status}` as DictKey)}</Badge>}</td>
                      <td className="px-5 py-3"><div className="w-28"><ProgressBar value={rate} className="h-1.5" /><p className="mt-1 text-xs text-muted">{pct(rate, locale, 0)}</p></div></td>
                      <td className={cn("whitespace-nowrap px-5 py-3 font-semibold tabular-nums", l.arrears > 0 ? "text-rose-600" : "text-muted")}>{money(l.arrears, locale)}</td>
                      <td className="px-5 py-3"><RiskBadge risk={l.risk} /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      ))}
    </div>
  );
}
