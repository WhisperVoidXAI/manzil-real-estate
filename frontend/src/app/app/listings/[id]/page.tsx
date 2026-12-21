"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Archive, Eye, ExternalLink, FileSignature, Heart, Save, Timer, Users } from "lucide-react";
import { Photo, PriceSignal } from "@/components/property";
import { LeadHeat } from "@/components/status";
import { Badge, Button, Card, CardHeader, ErrorState, Field, Input, Modal, PageHeader, Select, Skeleton, StatCard, Textarea } from "@/components/ui";
import { ValuationPanel } from "@/components/valuation";
import { api } from "@/lib/api";
import { districtName } from "@/lib/geo";
import type { DictKey } from "@/lib/i18n-dict";
import { useAuth, useLive, useLocale } from "@/lib/providers";
import type { Lead, LeaseDetail, PropertyDetail, Valuation } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { ago, isoDate, money, num, title } from "@/lib/utils";

interface Stats { views: number; favorites: number; leads: number; leads_30d: number; days_on_market: number }

export default function ManageListing() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useLocale();
  const { user } = useAuth();
  const { toast } = useLive();
  const router = useRouter();
  const { data: p, error, reload, setData } = useApi<PropertyDetail>(`/api/properties/${id}`);
  const stats = useApi<Stats>(`/api/manage/properties/${id}/stats`);
  const valuation = useApi<Valuation>(`/api/properties/${id}/valuation`);
  const leads = useApi<Lead[]>(`/api/leads?property_id=${id}`);
  const [form, setForm] = useState({ price: "", status: "", title_en: "", title_ar: "", description_en: "", description_ar: "" });
  const [saving, setSaving] = useState(false);
  const [leaseOpen, setLeaseOpen] = useState(false);

  useEffect(() => {
    if (p) setForm({ price: String(p.price), status: p.status, title_en: p.title_en, title_ar: p.title_ar, description_en: p.description_en, description_ar: p.description_ar });
  }, [p]);

  if (error) return <ErrorState title={t("error_title")} message={error} onRetry={reload} retry={t("retry")} />;
  if (!p) return <div className="space-y-4"><Skeleton className="h-40" /><Skeleton className="h-96" /></div>;

  const save = async () => {
    setSaving(true);
    try {
      const updated = await api<PropertyDetail>(`/api/manage/properties/${p.id}`, { method: "PATCH", json: { ...form, price: Number(form.price) } });
      setData(updated);
      valuation.reload();
      toast({ title: t("saved"), body: p.ref, tone: "green" });
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Error", tone: "red" });
    } finally {
      setSaving(false);
    }
  };
  const archive = async () => {
    if (!window.confirm(t("archive_confirm"))) return;
    await api(`/api/manage/properties/${p.id}`, { method: "DELETE" });
    router.push("/app/listings");
  };
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });

  return (
    <div className="space-y-6">
      <PageHeader title={title(p, locale)} subtitle={`${p.ref} · ${districtName(p.district, locale)} · ${t(`kind_${p.kind}` as DictKey)}`}
        action={
          <div className="flex flex-wrap gap-2">
            <Button href={`/properties/${p.id}`} variant="secondary"><ExternalLink className="size-4" />{t("view_public")}</Button>
            {p.listing === "rent" && ["active", "under_offer"].includes(p.status) && <Button variant="accent" onClick={() => setLeaseOpen(true)}><FileSignature className="size-4" />{t("create_lease")}</Button>}
            {p.status !== "archived" && <Button variant="ghost" onClick={() => void archive()}><Archive className="size-4" />{t("archive")}</Button>}
          </div>
        } />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label={t("views")} value={num(stats.data?.views ?? p.views, locale)} icon={<Eye className="size-5" />} />
        <StatCard label={t("saves")} value={num(stats.data?.favorites ?? 0, locale)} icon={<Heart className="size-5" />} tone="rose" />
        <StatCard label={t("leads")} value={num(stats.data?.leads ?? 0, locale)} icon={<Users className="size-5" />} tone="amber" hint={`${num(stats.data?.leads_30d ?? 0, locale)} ${t("last_30d")}`} />
        <StatCard label={t("days_on_market")} value={num(stats.data?.days_on_market ?? 0, locale)} icon={<Timer className="size-5" />} tone="green" />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="space-y-6">
          <Card className="overflow-hidden">
            <div className="grid sm:grid-cols-[220px_1fr]">
              <Photo src={p.photos[0]} alt="" className="h-48 w-full sm:h-full" />
              <div className="grid gap-4 p-6 sm:grid-cols-2">
                <Field label={p.listing === "rent" ? t("monthly_rent") : t("price")}><Input type="number" value={form.price} onChange={set("price")} /></Field>
                <Field label={t("status")}>
                  <Select className="h-11 w-full" value={form.status} onChange={set("status")}>
                    {["active", "under_offer", "sold", "rented", "draft"].map((s) => <option key={s} value={s}>{t(`status_${s}` as DictKey)}</option>)}
                  </Select>
                </Field>
                <div className="flex items-center gap-2 sm:col-span-2"><span className="text-sm text-muted">{t("ai_signal")}:</span><PriceSignal signal={p.price_signal} />{p.featured && <Badge tone="amber">★ {t("featured")}</Badge>}</div>
              </div>
            </div>
          </Card>
          <Card className="p-6">
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={t("title_en")}><Input dir="ltr" value={form.title_en} onChange={set("title_en")} /></Field>
              <Field label={t("title_ar")}><Input dir="rtl" value={form.title_ar} onChange={set("title_ar")} /></Field>
              <Field label={t("description_en")}><Textarea dir="ltr" rows={6} value={form.description_en} onChange={set("description_en")} /></Field>
              <Field label={t("description_ar")}><Textarea dir="rtl" rows={6} value={form.description_ar} onChange={set("description_ar")} /></Field>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              {user?.role === "admin" && (
                <Button variant="secondary" onClick={async () => setData(await api<PropertyDetail>(`/api/manage/properties/${p.id}`, { method: "PATCH", json: { featured: !p.featured } }))}>
                  ★ {p.featured ? t("unfeature") : t("feature")}
                </Button>
              )}
              <Button loading={saving} onClick={() => void save()}><Save className="size-4" />{t("save_changes")}</Button>
            </div>
          </Card>
          <Card>
            <CardHeader title={t("leads_for_listing")} icon={<Users className="size-5" />} action={<Button href="/app/leads" variant="ghost" size="sm">{t("nav_pipeline")}</Button>} />
            <ul className="divide-y divide-line p-2">
              {leads.data?.map((l) => (
                <li key={l.id}>
                  <Link href={`/app/leads?open=${l.id}`} className="flex items-center gap-3 rounded-xl px-4 py-3 text-sm hover:bg-surface-2">
                    <div className="min-w-0 flex-1"><p className="font-medium">{l.name}</p><p className="truncate text-xs text-muted">{l.message || "—"}</p></div>
                    <Badge tone="gray">{t(`stage_${l.stage}` as DictKey)}</Badge>
                    <LeadHeat lead={l} />
                    <span className="hidden w-24 text-end text-xs text-muted sm:block">{ago(l.created_at, locale)}</span>
                  </Link>
                </li>
              ))}
              {leads.data?.length === 0 && <li className="p-6 text-center text-sm text-muted">{t("no_leads_yet")}</li>}
            </ul>
          </Card>
        </div>
        <Card className="h-fit p-6">
          <h3 className="mb-4 font-semibold">{t("ai_valuation")}</h3>
          {valuation.data ? <ValuationPanel v={valuation.data} rent={p.listing === "rent"} /> : <Skeleton className="h-80" />}
        </Card>
      </div>
      <LeaseModal open={leaseOpen} onClose={() => setLeaseOpen(false)} p={p} onDone={(l) => router.push(`/app/leases/${l.id}`)} />
    </div>
  );
}

function LeaseModal({ open, onClose, p, onDone }: { open: boolean; onClose: () => void; p: PropertyDetail; onDone: (l: LeaseDetail) => void }) {
  const { t, locale } = useLocale();
  const [form, setForm] = useState({ tenant_name: "", tenant_email: "", tenant_phone: "", start_date: isoDate(new Date()), months: "12", monthly_rent: String(p.price), deposit: String(p.price), payment_day: "1" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onDone(await api<LeaseDetail>("/api/leases", { method: "POST", json: { property_id: p.id, ...form, tenant_phone: form.tenant_phone || null,
        months: Number(form.months), monthly_rent: Number(form.monthly_rent), deposit: Number(form.deposit), payment_day: Number(form.payment_day) } }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={t("create_lease")}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label={t("tenant_name")}><Input required minLength={2} value={form.tenant_name} onChange={set("tenant_name")} /></Field>
        <Field label={t("email")}><Input type="email" required value={form.tenant_email} onChange={set("tenant_email")} /></Field>
        <Field label={t("phone")}><Input dir="ltr" value={form.tenant_phone} onChange={set("tenant_phone")} /></Field>
        <Field label={t("start_date")}><Input type="date" required value={form.start_date} onChange={set("start_date")} /></Field>
        <Field label={t("months")}><Input type="number" min={1} max={60} value={form.months} onChange={set("months")} /></Field>
        <Field label={t("payment_day")}><Input type="number" min={1} max={28} value={form.payment_day} onChange={set("payment_day")} /></Field>
        <Field label={t("monthly_rent")}><Input type="number" min={1} value={form.monthly_rent} onChange={set("monthly_rent")} /></Field>
        <Field label={t("deposit")}><Input type="number" min={0} value={form.deposit} onChange={set("deposit")} /></Field>
        <p className="text-xs text-muted sm:col-span-2">{t("lease_schedule_note")} {money(Number(form.monthly_rent) || 0, locale)} × {form.months}</p>
        {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 sm:col-span-2 dark:bg-rose-500/15 dark:text-rose-300">{error}</p>}
        <Button type="submit" loading={busy} className="sm:col-span-2"><FileSignature className="size-4" />{t("create_lease")}</Button>
      </form>
    </Modal>
  );
}
