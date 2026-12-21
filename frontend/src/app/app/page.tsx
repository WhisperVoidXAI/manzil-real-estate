"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle, ArrowRight, Banknote, Brain, Building2, CalendarClock, CreditCard, Download, Gauge, KeyRound, Lightbulb,
  PieChart, Plus, Sparkles, Target, TrendingUp, Users, Wallet, Wrench,
} from "lucide-react";
import { AGING_COLORS, AgingDonut, CollectionsChart, OccupancyBars } from "@/components/charts";
import { Photo } from "@/components/property";
import { InstallmentBadge, MStatusBadge, PriorityBadge, RiskBadge } from "@/components/status";
import { Avatar, Button, Card, CardHeader, EmptyState, ErrorState, Modal, PageHeader, ProgressBar, Segmented, Skeleton, StatCard } from "@/components/ui";
import { api, download } from "@/lib/api";
import { districtName } from "@/lib/geo";
import type { DictKey } from "@/lib/i18n-dict";
import { useAuth, useLive, useLocale } from "@/lib/providers";
import type { Insight, ManagerDashboard, TenantDashboard } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { ago, cn, day, money, num, pct, title } from "@/lib/utils";

function greeting(t: (k: DictKey) => string): string {
  const h = new Date().getHours();
  return t(h < 12 ? "good_morning" : h < 18 ? "good_afternoon" : "good_evening");
}

export default function Overview() {
  const { user } = useAuth();
  const { data, error, loading, reload } = useApi<ManagerDashboard | TenantDashboard>("/api/dashboard");
  const { t } = useLocale();
  if (error) return <ErrorState title={t("error_title")} message={error} onRetry={reload} retry={t("retry")} />;
  if (loading || !data || !user) {
    return <div className="space-y-6"><Skeleton className="h-12 w-72" /><div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-36" />)}</div><Skeleton className="h-80" /></div>;
  }
  return data.role === "tenant" ? <TenantHome data={data as TenantDashboard} reload={reload} /> : <ManagerHome data={data as ManagerDashboard} />;
}

const insightIcon: Record<string, React.ElementType> = { pricing: TrendingUp, risk: AlertTriangle, leads: Target, renewals: CalendarClock, sla: Wrench };
const insightTone: Record<Insight["tone"], string> = {
  amber: "from-gold-400 to-gold-600", red: "from-rose-500 to-pink-600", brand: "from-brand-500 to-indigo-600", green: "from-emerald-500 to-teal-600",
};
const insightLink: Record<string, string> = { pricing: "/app/listings", risk: "/app/leases", leads: "/app/leads", renewals: "/app/leases", sla: "/app/maintenance" };

function ManagerHome({ data }: { data: ManagerDashboard }) {
  const { t, locale } = useLocale();
  const { user } = useAuth();
  const k = data.kpis;
  const [chart, setChart] = useState<"collections" | "occupancy">("collections");
  const funnelMax = Math.max(...data.funnel.map((f) => f.count), 1);
  const aging = (["0_30", "31_60", "61_90", "90_plus"] as const).map((key) => ({ name: t(`aging_${key}` as DictKey), value: data.aging[key] }));

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${greeting(t)}${locale === "ar" ? "،" : ","} ${user?.name.split(" ")[0]}`}
        subtitle={t(`dash_sub_${data.role}` as DictKey)}
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => void download("/api/leases/rent-roll.csv", "rent-roll.csv")}><Download className="size-4" />{t("rent_roll")}</Button>
            <Button href="/app/listings/new"><Plus className="size-4" />{t("new_listing")}</Button>
          </div>
        }
      />

      {data.insights.length > 0 && (
        <section>
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold"><Sparkles className="size-4 text-gold-500" />{t("ai_insights")}</p>
          <div className="flex snap-x gap-4 overflow-x-auto pb-2 scrollbar-thin">
            {data.insights.map((ins) => {
              const Icon = insightIcon[ins.kind] ?? Lightbulb;
              return (
                <Link key={ins.kind} href={ins.property_id ? `/properties/${ins.property_id}` : insightLink[ins.kind] ?? "/app"}
                  className="group relative min-w-[300px] max-w-[340px] snap-start overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift">
                  <div className={cn("absolute -end-10 -top-10 size-28 rounded-full bg-gradient-to-br opacity-15", insightTone[ins.tone])} />
                  <div className="flex items-start gap-3">
                    <div className={cn("grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white", insightTone[ins.tone])}><Icon className="size-5" /></div>
                    <div>
                      <p className="font-semibold leading-snug">{locale === "ar" ? ins.title_ar : ins.title_en}</p>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted">{locale === "ar" ? ins.body_ar : ins.body_en}</p>
                    </div>
                  </div>
                  <span className="mt-3 flex items-center gap-1 text-xs font-semibold text-brand-600 dark:text-brand-300">{t("take_action")}<ArrowRight className="size-3.5 rtl:rotate-180" /></span>
                </Link>
              );
            })}
          </div>
        </section>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("kpi_portfolio")} value={money(k.portfolio_value, locale, { compact: true })} icon={<Building2 className="size-5" />} hint={`${num(k.listings, locale)} ${t("active_listings")}`} />
        <StatCard label={t("kpi_occupancy")} value={pct(k.occupancy, locale)} icon={<KeyRound className="size-5" />} tone="green" hint={<ProgressBar value={k.occupancy ?? 0} className="mt-2 h-1.5" />} />
        <StatCard label={t("kpi_rent_roll")} value={money(k.rent_roll, locale)} icon={<Banknote className="size-5" />} tone="amber" hint={`${num(k.active_leases, locale)} ${t("active_leases")}`} />
        <StatCard label={t("kpi_collection")} value={pct(k.collection_rate, locale)} icon={<Gauge className="size-5" />} tone="rose" hint={<span className={cn((k.arrears ?? 0) > 0 && "font-medium text-rose-600")}>{t("arrears")} {money(k.arrears, locale)}</span>} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { icon: Users, label: t("kpi_new_leads"), value: num(k.new_leads_7d, locale), href: "/app/leads" },
          { icon: Target, label: t("kpi_conversion"), value: pct(k.conversion, locale), href: "/app/leads" },
          { icon: Wallet, label: t("kpi_pipeline"), value: money(k.pipeline_value, locale, { compact: true }), href: "/app/leads" },
          { icon: Wrench, label: t("kpi_maintenance"), value: `${num(k.open_maintenance, locale)}${k.urgent_maintenance ? ` · ${num(k.urgent_maintenance, locale)} ${t("urgent")}` : ""}`, href: "/app/maintenance", alert: k.urgent_maintenance > 0 },
        ].map((s) => (
          <Link key={s.label} href={s.href} className="flex items-center gap-4 rounded-2xl border border-line bg-surface px-5 py-4 transition hover:border-brand-300 hover:shadow-soft">
            <div className={cn("grid size-10 place-items-center rounded-xl", s.alert ? "bg-rose-50 text-rose-600 dark:bg-rose-500/15" : "bg-surface-2 text-brand-600 dark:text-brand-300")}><s.icon className="size-5" /></div>
            <div><p className="text-xs text-muted">{s.label}</p><p className="text-lg font-bold">{s.value}</p></div>
          </Link>
        ))}
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title={chart === "collections" ? t("collections_12m") : t("occupancy_district")} subtitle={chart === "collections" ? t("collections_sub") : t("occupancy_sub")} icon={<CreditCard className="size-5" />}
            action={<Segmented value={chart} onChange={setChart} options={[{ value: "collections", label: t("collections") }, { value: "occupancy", label: t("kpi_occupancy") }]} />} />
          <div className="h-80 p-4">
            {chart === "collections" ? <CollectionsChart data={data.collections} /> : (
              <OccupancyBars data={data.occupancy_by_district.map((d) => ({ ...d, name: districtName(d.district, locale) }))} label={{ leased: t("leased"), vacant: t("vacant") }} />
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title={t("arrears_aging")} subtitle={t("arrears_aging_sub")} icon={<PieChart className="size-5" />} />
          <div className="h-48 p-2"><AgingDonut data={aging} /></div>
          <ul className="grid grid-cols-2 gap-2 px-6 pb-6 text-sm">
            {aging.map((a, i) => (
              <li key={a.name} className="flex items-center gap-2"><span className="size-2.5 rounded-full" style={{ background: AGING_COLORS[i] }} /><span className="text-muted">{a.name}</span><span className="ms-auto font-semibold tabular-nums">{money(a.value, locale, { compact: true })}</span></li>
            ))}
          </ul>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title={t("lead_funnel")} subtitle={t("lead_funnel_sub")} icon={<Target className="size-5" />} />
          <ul className="space-y-3 p-6">
            {data.funnel.map((f) => (
              <li key={f.stage}>
                <div className="mb-1 flex justify-between text-sm"><span>{t(`stage_${f.stage}` as DictKey)}</span><span className="font-semibold tabular-nums">{num(f.count, locale)}</span></div>
                <div className="h-2.5 overflow-hidden rounded-full bg-surface-2">
                  <div className={cn("h-full rounded-full", f.stage === "won" ? "bg-emerald-500" : f.stage === "lost" ? "bg-rose-400" : "bg-brand-500")} style={{ width: `${(f.count / funnelMax) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title={t("tenant_watchlist")} subtitle={t("tenant_watchlist_sub")} icon={<AlertTriangle className="size-5" />} action={<Button href="/app/leases" variant="ghost" size="sm">{t("view_all")}</Button>} />
          <div className="overflow-x-auto p-2">
            <table className="w-full min-w-[560px] text-sm">
              <tbody className="divide-y divide-line">
                {data.watchlist.map((l) => (
                  <tr key={l.id} className="transition hover:bg-surface-2/60">
                    <td className="px-4 py-3"><Link href={`/app/leases/${l.id}`} className="flex items-center gap-3"><Avatar name={l.tenant.name} size="sm" /><div className="min-w-0"><p className="truncate font-medium">{l.tenant.name}</p><p className="truncate text-xs text-muted">{title({ title_en: l.property_title_en, title_ar: l.property_title_ar }, locale)}</p></div></Link></td>
                    <td className="px-4 py-3"><RiskBadge risk={l.risk} /></td>
                    <td className="px-4 py-3 text-end"><p className={cn("font-semibold tabular-nums", l.arrears > 0 && "text-rose-600")}>{money(l.arrears, locale)}</p><p className="text-xs text-muted">{t("arrears")}</p></td>
                    <td className="px-4 py-3 text-end text-xs text-muted">{l.risk.on_time_rate != null ? `${l.risk.on_time_rate}% ${t("on_time")}` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.watchlist.length === 0 && <EmptyState icon={<KeyRound className="size-5" />} title={t("no_leases")} />}
          </div>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title={t("maintenance_queue")} icon={<Wrench className="size-5" />} action={<Button href="/app/maintenance" variant="ghost" size="sm">{t("view_all")}</Button>} />
          <ul className="divide-y divide-line p-2">
            {data.maintenance.map((m) => (
              <li key={m.id} className="flex items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{m.title}</p><p className="truncate text-xs text-muted">{title({ title_en: m.property_title_en, title_ar: m.property_title_ar }, locale)}</p></div>
                <div className="flex flex-col items-end gap-1"><PriorityBadge value={m.priority} />{m.overdue && <span className="text-[11px] font-semibold text-rose-600">{t("sla_breached")}</span>}</div>
              </li>
            ))}
            {data.maintenance.length === 0 && <li className="p-6 text-center text-sm text-muted">{t("all_clear")}</li>}
          </ul>
        </Card>
        <Card>
          <CardHeader title={t("top_listings")} icon={<TrendingUp className="size-5" />} />
          <ul className="space-y-1 p-3">
            {data.top_listings.map((p) => (
              <li key={p.id}>
                <Link href={`/properties/${p.id}`} className="flex items-center gap-3 rounded-2xl p-2 transition hover:bg-surface-2">
                  <Photo src={p.photo} alt="" className="size-12 shrink-0 rounded-xl" />
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{title(p, locale)}</p><p className="text-xs text-muted">{money(p.price, locale, { compact: p.listing === "sale" })}{p.listing === "rent" ? ` ${t("per_month")}` : ""}</p></div>
                  <span className="text-xs text-muted">{num(p.views, locale)} {t("views")}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHeader title={t("recent_activity")} icon={<Brain className="size-5" />} />
          <ol className="relative space-y-4 p-6 before:absolute before:inset-y-6 before:start-[33px] before:w-px before:bg-line">
            {data.activity.map((a) => (
              <li key={a.id} className="relative flex gap-3 ps-1">
                <span className="relative z-10 mt-1 size-3 shrink-0 rounded-full border-2 border-surface bg-brand-500" />
                <div className="min-w-0 text-sm">
                  <p><span className="font-medium">{a.user ?? t("system")}</span> <span className="text-muted">{t(`act_${a.action.split(":")[0]}` as DictKey)} {t(`ent_${a.entity}` as DictKey)}</span> {a.detail && <span className="font-mono text-xs">{a.detail}</span>}</p>
                  <p className="text-xs text-muted">{ago(a.at, locale)}</p>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}

function TenantHome({ data, reload }: { data: TenantDashboard; reload: () => void }) {
  const { t, locale } = useLocale();
  const { user } = useAuth();
  const { toast } = useLive();
  const [paying, setPaying] = useState<TenantDashboard["upcoming"][number] | null>(null);
  const [busy, setBusy] = useState(false);
  const lease = data.leases[0];
  const next = data.upcoming[0];

  const pay = async (method: "card" | "cliq") => {
    if (!paying) return;
    setBusy(true);
    try {
      await api(`/api/installments/${paying.id}/pay`, { method: "POST", json: { amount: paying.amount, method } });
      toast({ title: t("payment_done"), body: money(paying.amount, locale), tone: "green" });
      setPaying(null);
      reload();
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Error", tone: "red" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={`${greeting(t)}${locale === "ar" ? "،" : ","} ${user?.name.split(" ")[0]}`} subtitle={t("tenant_sub")} action={<Button href="/app/maintenance?new=1"><Wrench className="size-4" />{t("report_issue")}</Button>} />
      {!lease ? <EmptyState icon={<KeyRound className="size-5" />} title={t("no_active_lease")} action={<Button href="/search?listing=rent">{t("find_home")}</Button>} /> : (
        <>
          <div className="grid gap-6 lg:grid-cols-3">
            <Card className="overflow-hidden lg:col-span-2">
              <div className="grid sm:grid-cols-[240px_1fr]">
                <Photo src={lease.photo} alt="" className="h-52 w-full sm:h-full" />
                <div className="p-6">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted">{t("your_home")} · {lease.ref}</p>
                  <h2 className="mt-1 text-xl font-bold">{title({ title_en: lease.property_title_en, title_ar: lease.property_title_ar }, locale)}</h2>
                  <p className="text-sm text-muted">{districtName(lease.district, locale)} · {t("landlord")}: {lease.owner_name}</p>
                  <div className="mt-5 grid grid-cols-3 gap-4 text-sm">
                    <div><p className="text-xs text-muted">{t("monthly_rent")}</p><p className="font-semibold">{money(lease.monthly_rent, locale)}</p></div>
                    <div><p className="text-xs text-muted">{t("lease_ends")}</p><p className="font-semibold">{day(lease.end_date, locale)}</p></div>
                    <div><p className="text-xs text-muted">{t("days_left")}</p><p className="font-semibold">{num(lease.days_left, locale)}</p></div>
                  </div>
                  <ProgressBar className="mt-5" value={100 - (lease.days_left / Math.max(1, (new Date(lease.end_date).getTime() - new Date(lease.start_date).getTime()) / 864e5)) * 100} />
                  <Button href={`/app/leases/${lease.id}`} variant="secondary" size="sm" className="mt-5">{t("view_lease")}<ArrowRight className="size-4 rtl:rotate-180" /></Button>
                </div>
              </div>
            </Card>
            <Card className="relative overflow-hidden bg-gradient-to-br from-brand-600 to-brand-950 p-6 text-white">
              <div className="dot-grid absolute inset-0 opacity-25" />
              <div className="relative">
                <p className="text-sm text-white/70">{t("next_payment")}</p>
                {next ? (
                  <>
                    <p className="mt-2 text-4xl font-bold">{money(next.amount, locale)}</p>
                    <p className="mt-1 text-sm text-white/70">{t("due")} {day(next.due_date, locale)}</p>
                    <div className="mt-3"><InstallmentBadge value={next.state} /></div>
                    <Button variant="accent" className="mt-6 w-full" onClick={() => setPaying(next)}><CreditCard className="size-4" />{t("pay_now")}</Button>
                  </>
                ) : <p className="mt-2 text-lg font-semibold">{t("all_paid")}</p>}
              </div>
            </Card>
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title={t("payment_schedule")} icon={<CalendarClock className="size-5" />} />
              <ul className="divide-y divide-line p-2">
                {data.upcoming.map((u) => (
                  <li key={u.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                    <div className="flex-1"><p className="font-medium">{day(u.due_date, locale, { month: "long", year: "numeric" })}</p><p className="text-xs text-muted">{t("due")} {day(u.due_date, locale)}</p></div>
                    <InstallmentBadge value={u.state} />
                    <span className="w-24 text-end font-semibold tabular-nums">{money(u.amount, locale)}</span>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <CardHeader title={t("my_requests")} icon={<Wrench className="size-5" />} action={<Button href="/app/maintenance" variant="ghost" size="sm">{t("view_all")}</Button>} />
              <ul className="divide-y divide-line p-2">
                {data.requests.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 px-4 py-3 text-sm">
                    <div className="min-w-0 flex-1"><p className="truncate font-medium">{m.title}</p><p className="text-xs text-muted">{ago(m.created_at, locale)} · {m.vendor ?? t("awaiting_vendor")}</p></div>
                    <MStatusBadge value={m.status} />
                  </li>
                ))}
                {data.requests.length === 0 && <li className="p-6 text-center text-sm text-muted">{t("no_requests")}</li>}
              </ul>
            </Card>
          </div>
        </>
      )}
      <Modal open={paying !== null} onClose={() => setPaying(null)} title={t("pay_rent")}>
        {paying && (
          <div className="space-y-5">
            <div className="rounded-2xl bg-surface-2 p-5 text-center"><p className="text-sm text-muted">{t("amount_due")}</p><p className="mt-1 text-3xl font-bold">{money(paying.amount, locale)}</p><p className="mt-1 text-xs text-muted">{t("due")} {day(paying.due_date, locale)}</p></div>
            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" size="lg" loading={busy} onClick={() => void pay("card")}><CreditCard className="size-5" />{t("method_card")}</Button>
              <Button size="lg" loading={busy} onClick={() => void pay("cliq")}><Banknote className="size-5" />CliQ</Button>
            </div>
            <p className="text-center text-xs text-muted">{t("demo_payment_note")}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
