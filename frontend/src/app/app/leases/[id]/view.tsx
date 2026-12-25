"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { AlertTriangle, Banknote, CalendarRange, CheckCircle2, CreditCard, FileX, Mail, Phone, ShieldCheck, Wallet } from "lucide-react";
import { Photo } from "@/components/property";
import { InstallmentBadge, RiskBadge } from "@/components/status";
import { Avatar, Button, Card, CardHeader, ErrorState, Field, Input, Modal, PageHeader, ProgressRing, Select, Skeleton, StatCard } from "@/components/ui";
import { api } from "@/lib/api";
import { districtName } from "@/lib/geo";
import type { DictKey } from "@/lib/i18n-dict";
import { useAuth, useLive, useLocale } from "@/lib/providers";
import type { Installment, LeaseDetail } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn, day, isoDate, money, num, pct, title } from "@/lib/utils";

const TENANT_METHODS = ["card", "cliq"] as const;
const STAFF_METHODS = ["transfer", "cash", "cheque", "card", "cliq"] as const;

export default function LeasePage() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useLocale();
  const { user } = useAuth();
  const { toast } = useLive();
  const { data: l, error, reload, setData } = useApi<LeaseDetail>(`/api/leases/${id}`);
  const [paying, setPaying] = useState<Installment | null>(null);
  const [form, setForm] = useState({ amount: "", method: "transfer", paid_at: isoDate(new Date()) });
  const [busy, setBusy] = useState(false);
  const manager = user?.role !== "tenant";

  if (error) return <ErrorState title={t("error_title")} message={error} onRetry={reload} retry={t("retry")} />;
  if (!l) return <div className="space-y-4"><Skeleton className="h-40" /><Skeleton className="h-96" /></div>;

  const open = (i: Installment) => {
    setPaying(i);
    setForm({ amount: String(Math.round((i.amount + i.late_fee - i.paid_amount) * 100) / 100), method: manager ? "transfer" : "card", paid_at: isoDate(new Date()) });
  };
  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paying) return;
    setBusy(true);
    try {
      setData(await api<LeaseDetail>(`/api/installments/${paying.id}/pay`, { method: "POST", json: { amount: Number(form.amount), method: form.method, paid_at: manager ? form.paid_at : null } }));
      toast({ title: t("payment_done"), body: money(Number(form.amount), locale), tone: "green" });
      setPaying(null);
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Error", tone: "red" });
    } finally {
      setBusy(false);
    }
  };
  const terminate = async () => {
    if (!window.confirm(t("terminate_confirm"))) return;
    setData(await api<LeaseDetail>(`/api/leases/${l.id}/terminate`, { method: "POST" }));
  };

  const rate = l.billed ? (l.paid / l.billed) * 100 : 100;
  const fees = l.installments.reduce((a, i) => a + i.late_fee, 0);

  return (
    <div className="space-y-6">
      <PageHeader title={`${t("lease")} ${l.ref}`} subtitle={`${title({ title_en: l.property_title_en, title_ar: l.property_title_ar }, locale)} · ${districtName(l.district, locale)}`}
        action={manager && l.status === "active" && <Button variant="danger" onClick={() => void terminate()}><FileX className="size-4" />{t("terminate")}</Button>} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("monthly_rent")} value={money(l.monthly_rent, locale)} icon={<Banknote className="size-5" />} hint={`${t("deposit")} ${money(l.deposit, locale)}`} />
        <StatCard label={t("collected")} value={money(l.paid, locale)} icon={<Wallet className="size-5" />} tone="green" hint={`${pct(rate, locale, 0)} ${t("of_billed")}`} />
        <StatCard label={t("arrears")} value={money(l.arrears, locale)} icon={<AlertTriangle className="size-5" />} tone="rose" hint={fees > 0 ? `${t("late_fees")} ${money(fees, locale)}` : undefined} />
        <StatCard label={t("days_left")} value={num(Math.max(0, l.days_left), locale)} icon={<CalendarRange className="size-5" />} tone="amber" hint={`${day(l.start_date, locale)} → ${day(l.end_date, locale)}`} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="overflow-hidden">
          <CardHeader title={t("payment_schedule")} subtitle={t("payment_schedule_sub")} icon={<CalendarRange className="size-5" />} />
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead className="bg-surface-2/60 text-xs uppercase tracking-wider text-muted">
                <tr>{(["due", "amount", "late_fee", "paid", "status", ""] as (DictKey | "")[]).map((h, i) => <th key={i} className="px-5 py-3 text-start font-semibold">{h && t(h)}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {l.installments.map((i) => (
                  <tr key={i.id} className={cn(i.state === "overdue" && "bg-rose-50/50 dark:bg-rose-500/5")}>
                    <td className="whitespace-nowrap px-5 py-3 font-medium">{day(i.due_date, locale)}</td>
                    <td className="px-5 py-3 tabular-nums">{money(i.amount, locale)}</td>
                    <td className={cn("px-5 py-3 tabular-nums", i.late_fee > 0 ? "text-rose-600" : "text-muted")}>{i.late_fee > 0 ? money(i.late_fee, locale, { digits: 2 }) : "—"}</td>
                    <td className="px-5 py-3 tabular-nums">{i.paid_amount > 0 ? <span>{money(i.paid_amount, locale)}<span className="block text-[11px] text-muted">{i.paid_at && day(i.paid_at, locale)}{i.method && ` · ${t(`method_${i.method}` as DictKey)}`}</span></span> : "—"}</td>
                    <td className="px-5 py-3"><InstallmentBadge value={i.state} /></td>
                    <td className="px-5 py-3 text-end">
                      {i.state !== "paid" && i.state !== "upcoming" && l.status === "active" && <Button size="sm" variant={i.state === "overdue" ? "primary" : "secondary"} onClick={() => open(i)}><CreditCard className="size-3.5" />{manager ? t("record_payment") : t("pay_now")}</Button>}
                      {i.state === "paid" && <CheckCircle2 className="ms-auto size-4 text-emerald-500" />}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="space-y-6">
          <Card className="overflow-hidden">
            <Photo src={l.photo} alt="" className="h-40 w-full" />
            <div className="space-y-4 p-5">
              <Link href={`/properties/${l.property_id}`} className="font-semibold hover:text-brand-600">{title({ title_en: l.property_title_en, title_ar: l.property_title_ar }, locale)}</Link>
              <div className="flex items-center gap-3">
                <Avatar name={l.tenant.name} />
                <div className="min-w-0 flex-1"><p className="font-medium">{l.tenant.name}</p><p className="text-xs text-muted">{t("role_tenant")}</p></div>
              </div>
              <div className="space-y-1.5 text-sm">
                <a href={`mailto:${l.tenant.email}`} className="flex items-center gap-2 text-muted hover:text-ink"><Mail className="size-4" />{l.tenant.email}</a>
                {l.tenant.phone && <a href={`tel:${l.tenant.phone}`} className="flex items-center gap-2 text-muted hover:text-ink"><Phone className="size-4" /><span dir="ltr">{l.tenant.phone}</span></a>}
              </div>
              <p className="text-xs text-muted">{t("landlord")}: {l.owner_name} · {t("payment_day")} {l.payment_day}</p>
            </div>
          </Card>
          {manager && (
            <Card className="p-5">
              <div className="flex items-center gap-4">
                <ProgressRing value={100 - l.risk.score} size={64} label={String(l.risk.score)} />
                <div><p className="flex items-center gap-1.5 font-semibold"><ShieldCheck className="size-4 text-brand-500" />{t("ai_risk")}</p><div className="mt-1"><RiskBadge risk={l.risk} /></div></div>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div><dt className="text-xs text-muted">{t("on_time")}</dt><dd className="font-semibold">{l.risk.on_time_rate != null ? `${l.risk.on_time_rate}%` : "—"}</dd></div>
                <div><dt className="text-xs text-muted">{t("avg_days_late")}</dt><dd className="font-semibold">{num(l.risk.avg_days_late, locale, 1)}</dd></div>
              </dl>
              {l.risk.reasons.length > 0 && <ul className="mt-4 space-y-1.5 text-sm text-muted">{l.risk.reasons.map((r) => <li key={r} className="flex gap-2"><span className="mt-2 size-1.5 shrink-0 rounded-full bg-amber-500" />{t(`risk_reason_${r}` as DictKey)}</li>)}</ul>}
            </Card>
          )}
        </div>
      </div>

      <Modal open={paying !== null} onClose={() => setPaying(null)} title={manager ? t("record_payment") : t("pay_rent")}>
        {paying && (
          <form onSubmit={pay} className="space-y-4">
            <div className="rounded-2xl bg-surface-2 p-4 text-sm">
              <div className="flex justify-between"><span className="text-muted">{t("due")}</span><span>{day(paying.due_date, locale)}</span></div>
              <div className="flex justify-between"><span className="text-muted">{t("amount")}</span><span>{money(paying.amount, locale)}</span></div>
              {paying.late_fee > 0 && <div className="flex justify-between text-rose-600"><span>{t("late_fee")}</span><span>{money(paying.late_fee, locale, { digits: 2 })}</span></div>}
              {paying.paid_amount > 0 && <div className="flex justify-between"><span className="text-muted">{t("paid")}</span><span>−{money(paying.paid_amount, locale)}</span></div>}
            </div>
            <Field label={t("amount")}><Input type="number" step="0.01" min={0.01} required value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} /></Field>
            <Field label={t("method")}>
              <Select className="h-11 w-full" value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value })}>
                {(manager ? STAFF_METHODS : TENANT_METHODS).map((m) => <option key={m} value={m}>{t(`method_${m}` as DictKey)}</option>)}
              </Select>
            </Field>
            {manager && <Field label={t("paid_on")}><Input type="date" max={isoDate(new Date())} value={form.paid_at} onChange={(e) => setForm({ ...form, paid_at: e.target.value })} /></Field>}
            <Button type="submit" loading={busy} className="w-full"><CreditCard className="size-4" />{t("confirm_payment")}</Button>
            {!manager && <p className="text-center text-xs text-muted">{t("demo_payment_note")}</p>}
          </form>
        )}
      </Modal>
    </div>
  );
}
