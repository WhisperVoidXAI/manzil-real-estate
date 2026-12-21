"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { AlertOctagon, Brain, Clock, Plus, Timer, Wrench } from "lucide-react";
import { MStatusBadge, PriorityBadge } from "@/components/status";
import { Badge, Button, Card, Drawer, EmptyState, ErrorState, Field, Input, Modal, PageHeader, Segmented, Select, Skeleton, Textarea } from "@/components/ui";
import { api } from "@/lib/api";
import type { DictKey } from "@/lib/i18n-dict";
import { useAuth, useLive, useLocale } from "@/lib/providers";
import type { Lease, Maintenance, MStatus, Priority, Triage } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { ago, cn, dateTime, money, title } from "@/lib/utils";

const COLUMNS: MStatus[] = ["open", "assigned", "in_progress", "resolved"];
const NEXT: Record<MStatus, MStatus[]> = { open: ["assigned", "in_progress", "resolved"], assigned: ["in_progress", "resolved", "open"], in_progress: ["resolved", "assigned"], resolved: ["open"] };

function TriagePreview({ tri }: { tri: Triage }) {
  const { t, locale } = useLocale();
  return (
    <div className="rounded-2xl border border-brand-200 bg-brand-50/60 p-4 dark:border-brand-500/30 dark:bg-brand-500/10">
      <p className="flex items-center gap-2 text-sm font-semibold"><Brain className="size-4 text-brand-500" />{t("ai_triage")}<span className="ms-auto text-xs font-normal text-muted">{t("confidence")} {tri.confidence}%</span></p>
      <div className="mt-3 flex flex-wrap gap-2"><Badge tone="violet">{t(`cat_${tri.category}` as DictKey)}</Badge><PriorityBadge value={tri.priority} />{tri.safety && <Badge tone="red"><AlertOctagon className="size-3" />{t("safety_risk")}</Badge>}</div>
      <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
        <div><dt className="text-muted">{t("vendor")}</dt><dd className="font-medium">{tri.vendor}</dd></div>
        <div><dt className="text-muted">{t("sla")}</dt><dd className="font-medium">{tri.sla_hours} {t("hours")}</dd></div>
        <div><dt className="text-muted">{t("est_cost")}</dt><dd className="font-medium">{money(tri.cost_low, locale)}–{money(tri.cost_high, locale)}</dd></div>
      </dl>
    </div>
  );
}

function Board() {
  const { t, locale } = useLocale();
  const { user } = useAuth();
  const { toast, notifications } = useLive();
  const params = useSearchParams();
  const { data, error, loading, reload, setData } = useApi<Maintenance[]>("/api/maintenance");
  const latest = notifications[0];
  useEffect(() => {
    // A maintenance notification means the board changed somewhere else: refresh it.
    if (latest?.kind === "maintenance") void reload();
  }, [latest?.id, latest?.kind, reload]);
  const [priority, setPriority] = useState<"" | Priority>("");
  const [selected, setSelected] = useState<Maintenance | null>(null);
  const [creating, setCreating] = useState(params.get("new") === "1");
  const manager = user?.role !== "tenant";
  const list = useMemo(() => (data ?? []).filter((m) => !priority || m.priority === priority), [data, priority]);

  const patch = async (m: Maintenance, body: Record<string, unknown>) => {
    try {
      const updated = await api<Maintenance>(`/api/maintenance/${m.id}`, { method: "PATCH", json: body });
      setData((d) => (d ?? []).map((x) => (x.id === m.id ? updated : x)));
      setSelected((s) => (s?.id === m.id ? updated : s));
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Error", tone: "red" });
    }
  };

  if (error) return <ErrorState title={t("error_title")} message={error} onRetry={reload} retry={t("retry")} />;
  return (
    <div>
      <PageHeader title={t("nav_maintenance")} subtitle={t(manager ? "maintenance_sub" : "maintenance_sub_tenant")}
        action={
          <div className="flex flex-wrap gap-2">
            <Segmented value={priority} onChange={setPriority} options={[{ value: "", label: t("all") }, { value: "urgent", label: t("priority_urgent") }, { value: "high", label: t("priority_high") }, { value: "normal", label: t("priority_normal") }]} />
            {user?.role === "tenant" && <Button onClick={() => setCreating(true)}><Plus className="size-4" />{t("report_issue")}</Button>}
          </div>
        } />
      {loading && !data ? <Skeleton className="h-[520px]" /> : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {COLUMNS.map((col) => {
            const items = list.filter((m) => m.status === col);
            return (
              <section key={col} className="rounded-3xl border border-line bg-surface-2/50">
                <header className="flex items-center gap-2 px-4 pb-2 pt-4"><MStatusBadge value={col} /><span className="text-xs font-semibold text-muted">{items.length}</span></header>
                <div className="flex max-h-[calc(100vh-240px)] flex-col gap-2.5 overflow-y-auto p-3 scrollbar-thin">
                  {items.map((m) => (
                    <button key={m.id} onClick={() => setSelected(m)} className={cn("rounded-2xl border bg-surface p-3.5 text-start shadow-sm transition hover:-translate-y-0.5 hover:shadow-soft", m.overdue ? "border-rose-300 dark:border-rose-500/40" : "border-line")}>
                      <div className="flex items-start justify-between gap-2"><p className="font-semibold leading-tight">{m.title}</p><PriorityBadge value={m.priority} /></div>
                      <p className="mt-1 line-clamp-1 text-xs text-muted">{title({ title_en: m.property_title_en, title_ar: m.property_title_ar }, locale)}</p>
                      <div className="mt-3 flex items-center justify-between gap-2 whitespace-nowrap text-[11px] text-muted">
                        <span className="flex min-w-0 items-center gap-1 truncate"><Wrench className="size-3 shrink-0" />{t(`cat_${m.category}` as DictKey)}</span>
                        <span className="shrink-0">{ago(m.created_at, locale)}</span>
                      </div>
                      {m.status !== "resolved" && (
                        <div className={cn("mt-2 flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11px]", m.overdue ? "bg-rose-500/10 font-semibold text-rose-600" : "bg-surface-2 text-muted")}>
                          <Timer className="size-3" />{m.overdue ? t("sla_breached") : <>{t("sla_label")} · {ago(m.sla_due, locale)}</>}
                        </div>
                      )}
                    </button>
                  ))}
                  {items.length === 0 && <p className="py-8 text-center text-xs text-muted">{t("nothing_here")}</p>}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {data?.length === 0 && <div className="mt-6"><EmptyState icon={<Wrench className="size-5" />} title={t("no_requests")} /></div>}

      {selected && (
        <Drawer open onClose={() => setSelected(null)} title={selected.title}>
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2"><MStatusBadge value={selected.status} /><PriorityBadge value={selected.priority} /><span className="ms-auto text-xs text-muted">{dateTime(selected.created_at, locale)}</span></div>
            <div className="rounded-2xl border border-line p-4 text-sm">
              <p className="font-medium">{title({ title_en: selected.property_title_en, title_ar: selected.property_title_ar }, locale)}</p>
              <p className="text-xs text-muted">{t("reported_by")} {selected.reporter_name}</p>
              {selected.description && <p className="mt-3 leading-relaxed">{selected.description}</p>}
            </div>
            <TriagePreview tri={selected.triage} />
            <div className="flex items-center gap-2 text-sm"><Clock className="size-4 text-muted" />{t("sla_due")}: <span className={cn("font-medium", selected.overdue && "text-rose-600")}>{dateTime(selected.sla_due, locale)}</span></div>
            {manager ? (
              <>
                <div>
                  <p className="mb-2 text-sm font-semibold">{t("move_to")}</p>
                  <div className="flex flex-wrap gap-1.5">{NEXT[selected.status].map((s) => <Button key={s} size="sm" variant={s === "resolved" ? "primary" : "secondary"} onClick={() => void patch(selected, { status: s })}>{t(`mstatus_${s}` as DictKey)}</Button>)}</div>
                </div>
                <VendorForm m={selected} onSave={(body) => void patch(selected, body)} />
              </>
            ) : (
              <p className="text-sm text-muted">{t("vendor")}: {selected.vendor ?? t("awaiting_vendor")}</p>
            )}
          </div>
        </Drawer>
      )}
      <NewRequest open={creating} onClose={() => setCreating(false)} onCreated={(m) => { setData((d) => [m, ...(d ?? [])]); setCreating(false); toast({ title: t("request_sent"), body: m.title, tone: "green" }); }} />
    </div>
  );
}

function VendorForm({ m, onSave }: { m: Maintenance; onSave: (body: Record<string, unknown>) => void }) {
  const { t } = useLocale();
  const [vendor, setVendor] = useState(m.vendor ?? "");
  const [cost, setCost] = useState(m.cost != null ? String(m.cost) : "");
  const [prio, setPrio] = useState<Priority>(m.priority);
  useEffect(() => { setVendor(m.vendor ?? ""); setCost(m.cost != null ? String(m.cost) : ""); setPrio(m.priority); }, [m]);
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label={t("vendor")}><Input value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder={m.triage.vendor} /></Field>
      <Field label={t("cost")}><Input type="number" min={0} value={cost} onChange={(e) => setCost(e.target.value)} /></Field>
      <Field label={t("priority")}>
        <Select className="h-11 w-full" value={prio} onChange={(e) => setPrio(e.target.value as Priority)}>
          {(["urgent", "high", "normal", "low"] as Priority[]).map((p) => <option key={p} value={p}>{t(`priority_${p}` as DictKey)}</option>)}
        </Select>
      </Field>
      <Button className="sm:col-span-3" variant="secondary" onClick={() => onSave({ vendor: vendor || null, cost: cost ? Number(cost) : null, priority: prio })}>{t("save_changes")}</Button>
    </div>
  );
}

function NewRequest({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (m: Maintenance) => void }) {
  const { t, locale } = useLocale();
  const leases = useApi<Lease[]>(open ? "/api/leases?status=active" : null);
  const [form, setForm] = useState({ property_id: "", title: "", description: "" });
  const [preview, setPreview] = useState<Triage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!form.property_id && leases.data?.[0]) setForm((f) => ({ ...f, property_id: String(leases.data![0].property_id) }));
  }, [leases.data, form.property_id]);
  useEffect(() => {
    if (form.title.trim().length < 3) { setPreview(null); return; }
    const timer = setTimeout(() => {
      api<Triage>("/api/ai/triage", { method: "POST", json: { title: form.title, description: form.description } }).then(setPreview).catch(() => setPreview(null));
    }, 350);
    return () => clearTimeout(timer);
  }, [form.title, form.description]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCreated(await api<Maintenance>("/api/maintenance", { method: "POST", json: { property_id: Number(form.property_id), title: form.title, description: form.description } }));
      setForm({ property_id: form.property_id, title: "", description: "" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open={open} onClose={onClose} title={t("report_issue")}>
      <form onSubmit={submit} className="space-y-4">
        <Field label={t("property")}>
          <Select className="h-11 w-full" required value={form.property_id} onChange={(e) => setForm({ ...form, property_id: e.target.value })}>
            {leases.data?.map((l) => <option key={l.id} value={l.property_id}>{title({ title_en: l.property_title_en, title_ar: l.property_title_ar }, locale)}</option>)}
          </Select>
        </Field>
        <Field label={t("issue_title")}><Input required minLength={3} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={t("issue_ph")} /></Field>
        <Field label={t("details")}><Textarea rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
        {preview && <TriagePreview tri={preview} />}
        {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">{error}</p>}
        <Button type="submit" loading={busy} className="w-full" disabled={!form.property_id}><Wrench className="size-4" />{t("submit_request")}</Button>
      </form>
    </Modal>
  );
}

export default function Page() {
  return <Suspense><Board /></Suspense>;
}
