"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { CalendarClock, CalendarPlus, CheckCircle2, Mail, Phone, Search, UserX, Wallet } from "lucide-react";
import { LeadHeat } from "@/components/status";
import { Badge, Button, Drawer, ErrorState, Field, Input, Modal, PageHeader, Segmented, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import type { DictKey } from "@/lib/i18n-dict";
import { useLive, useLocale } from "@/lib/providers";
import type { Lead, Stage, Viewing } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { ago, cn, dateTime, money } from "@/lib/utils";

const STAGES: Stage[] = ["new", "contacted", "viewing", "offer", "won", "lost"];
const stageColor: Record<Stage, string> = {
  new: "bg-sky-500", contacted: "bg-indigo-500", viewing: "bg-violet-500", offer: "bg-gold-500", won: "bg-emerald-500", lost: "bg-rose-400",
};

function Pipeline() {
  const { t, locale } = useLocale();
  const { toast } = useLive();
  const router = useRouter();
  const params = useSearchParams();
  const { data, error, loading, reload, setData } = useApi<Lead[]>("/api/leads");
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const [band, setBand] = useState<"" | "hot" | "warm" | "cold">("");
  const [q, setQ] = useState("");
  const [losing, setLosing] = useState<Lead | null>(null);
  const openId = Number(params.get("open")) || null;
  const open = data?.find((l) => l.id === openId) ?? null;

  const leads = useMemo(() => (data ?? []).filter((l) => (!band || l.band === band) &&
    (!q || `${l.name} ${l.property_title_en} ${l.property_title_ar}`.toLowerCase().includes(q.toLowerCase()))), [data, band, q]);

  const replace = (lead: Lead) => setData((list) => (list ?? []).map((l) => (l.id === lead.id ? lead : l)));
  const move = async (lead: Lead, stage: Stage, lostReason?: string) => {
    if (lead.stage === stage) return;
    if (stage === "lost" && !lostReason) {
      setLosing(lead);
      return;
    }
    const previous = lead;
    replace({ ...lead, stage });
    try {
      replace(await api<Lead>(`/api/leads/${lead.id}`, { method: "PATCH", json: { stage, lost_reason: lostReason } }));
      if (stage === "won") toast({ title: t("deal_won"), body: lead.name, tone: "green" });
    } catch (e) {
      replace(previous);
      toast({ title: e instanceof Error ? e.message : "Error", tone: "red" });
    }
  };

  if (error) return <ErrorState title={t("error_title")} message={error} onRetry={reload} retry={t("retry")} />;

  return (
    <div>
      <PageHeader title={t("nav_pipeline")} subtitle={t("pipeline_sub")}
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative"><Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search_leads")} className="h-10 w-56 ps-9" /></div>
            <Segmented value={band} onChange={setBand} options={[{ value: "", label: t("all") }, { value: "hot", label: t("band_hot") }, { value: "warm", label: t("band_warm") }, { value: "cold", label: t("band_cold") }]} />
          </div>
        } />
      {loading && !data ? <Skeleton className="h-[560px]" /> : (
        <div className="flex gap-4 overflow-x-auto pb-4 scrollbar-thin">
          {STAGES.map((stage) => {
            const items = leads.filter((l) => l.stage === stage).sort((a, b) => b.score - a.score);
            const value = items.reduce((a, l) => a + (l.property_listing === "sale" ? l.property_price : 0), 0);
            return (
              <section key={stage} onDragOver={(e) => { e.preventDefault(); setOver(stage); }} onDragLeave={() => setOver(null)}
                onDrop={() => { const lead = data?.find((l) => l.id === dragging); setOver(null); setDragging(null); if (lead) void move(lead, stage); }}
                className={cn("flex w-[290px] shrink-0 flex-col rounded-3xl border bg-surface-2/50 transition", over === stage ? "border-brand-400 bg-brand-50/60 dark:bg-brand-500/10" : "border-line")}>
                <header className="flex items-center gap-2 px-4 pb-2 pt-4">
                  <span className={cn("size-2.5 rounded-full", stageColor[stage])} />
                  <h3 className="text-sm font-semibold">{t(`stage_${stage}` as DictKey)}</h3>
                  <span className="rounded-full bg-surface px-2 text-xs font-semibold text-muted">{items.length}</span>
                  {value > 0 && <span className="ms-auto text-[11px] text-muted">{money(value, locale, { compact: true })}</span>}
                </header>
                <div className="flex max-h-[calc(100vh-260px)] min-h-40 flex-col gap-2.5 overflow-y-auto p-3 scrollbar-thin">
                  {items.map((l) => {
                    const next = l.viewings.find((v) => v.status === "scheduled");
                    return (
                      <article key={l.id} draggable onDragStart={() => setDragging(l.id)} onDragEnd={() => setDragging(null)}
                        onClick={() => router.replace(`/app/leads?open=${l.id}`, { scroll: false })}
                        className={cn("cursor-grab rounded-2xl border border-line bg-surface p-3.5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-soft active:cursor-grabbing", dragging === l.id && "opacity-40")}>
                        <div className="flex items-start justify-between gap-2">
                          <p className="font-semibold leading-tight">{l.name}</p>
                          <LeadHeat lead={l} />
                        </div>
                        <p className="mt-1 line-clamp-1 text-xs text-muted">{locale === "ar" ? l.property_title_ar : l.property_title_en}</p>
                        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                          {l.budget && <span className="flex items-center gap-1"><Wallet className="size-3" />{money(l.budget, locale, { compact: true })}</span>}
                          {next && <span className="flex items-center gap-1 font-medium text-violet-600 dark:text-violet-300"><CalendarClock className="size-3" />{dateTime(next.starts_at, locale)}</span>}
                          <span className="ms-auto">{ago(l.updated_at, locale)}</span>
                        </div>
                      </article>
                    );
                  })}
                  {items.length === 0 && <p className="py-8 text-center text-xs text-muted">{t("drop_here")}</p>}
                </div>
              </section>
            );
          })}
        </div>
      )}
      {open && <LeadDrawer lead={open} onClose={() => router.replace("/app/leads", { scroll: false })} onChange={replace} onMove={move} />}
      <LostModal lead={losing} onClose={() => setLosing(null)} onConfirm={(reason) => { if (losing) void move(losing, "lost", reason); setLosing(null); }} />
    </div>
  );
}

function LostModal({ lead, onClose, onConfirm }: { lead: Lead | null; onClose: () => void; onConfirm: (reason: string) => void }) {
  const { t } = useLocale();
  const [reason, setReason] = useState("");
  const presets = [t("lost_budget"), t("lost_other_property"), t("lost_no_response")];
  return (
    <Modal open={lead !== null} onClose={onClose} title={t("mark_lost")}>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">{presets.map((p) => <button key={p} onClick={() => setReason(p)} className={cn("rounded-full border px-3 py-1 text-sm", reason === p ? "border-brand-500 bg-brand-600 text-white" : "border-line hover:bg-surface-2")}>{p}</button>)}</div>
        <Field label={t("reason")}><Input value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <Button variant="danger" className="w-full" disabled={!reason.trim()} onClick={() => onConfirm(reason.trim())}><UserX className="size-4" />{t("mark_lost")}</Button>
      </div>
    </Modal>
  );
}

function LeadDrawer({ lead, onClose, onChange, onMove }: { lead: Lead; onClose: () => void; onChange: (l: Lead) => void; onMove: (l: Lead, s: Stage) => Promise<void> }) {
  const { t, locale } = useLocale();
  const { toast } = useLive();
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setWhen(""), [lead.id]);

  const book = async () => {
    setBusy(true);
    try {
      const v = await api<Viewing>(`/api/leads/${lead.id}/viewings`, { method: "POST", json: { starts_at: when } });
      onChange({ ...lead, stage: lead.stage === "new" || lead.stage === "contacted" ? "viewing" : lead.stage, viewings: [...lead.viewings, v] });
      toast({ title: t("viewing_booked"), body: dateTime(v.starts_at, locale), tone: "green" });
      setWhen("");
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Error", tone: "red" });
    } finally {
      setBusy(false);
    }
  };
  const markViewing = async (v: Viewing, status: Viewing["status"]) => {
    const updated = await api<Viewing>(`/api/viewings/${v.id}`, { method: "PATCH", json: { status } });
    onChange({ ...lead, viewings: lead.viewings.map((x) => (x.id === v.id ? updated : x)) });
  };

  return (
    <Drawer open onClose={onClose} title={lead.name}>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-2"><LeadHeat lead={lead} /><Badge tone="gray">{t(`stage_${lead.stage}` as DictKey)}</Badge><Badge tone="violet">{t(`source_${lead.source}` as DictKey)}</Badge><span className="ms-auto text-xs text-muted">{ago(lead.created_at, locale)}</span></div>
        <Link href={`/properties/${lead.property_id}`} className="block rounded-2xl border border-line p-4 transition hover:bg-surface-2">
          <p className="text-xs text-muted">{t("interested_in")}</p>
          <p className="font-semibold">{locale === "ar" ? lead.property_title_ar : lead.property_title_en}</p>
          <p className="text-sm text-muted">{money(lead.property_price, locale)}{lead.property_listing === "rent" ? ` ${t("per_month")}` : ""}{lead.budget ? ` · ${t("budget")} ${money(lead.budget, locale)}` : ""}</p>
        </Link>
        <div className="grid gap-2 sm:grid-cols-2">
          {lead.phone && <a href={`tel:${lead.phone}`} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-sm hover:bg-surface-2"><Phone className="size-4 text-emerald-500" /><span dir="ltr">{lead.phone}</span></a>}
          {lead.email && <a href={`mailto:${lead.email}`} className="flex items-center gap-2 rounded-xl border border-line px-3 py-2.5 text-sm hover:bg-surface-2"><Mail className="size-4 text-brand-500" /><span className="truncate">{lead.email}</span></a>}
        </div>
        {lead.message && <blockquote className="rounded-2xl bg-surface-2 p-4 text-sm leading-relaxed">“{lead.message}”</blockquote>}
        <div>
          <p className="mb-2 text-sm font-semibold">{t("why_score")}</p>
          <div className="flex flex-wrap gap-1.5">{lead.score_reasons.map((r) => <Badge key={r} tone={r.startsWith("budget_low") || r === "browsing_only" ? "red" : "green"}>{t(`reason_${r}` as DictKey)}</Badge>)}</div>
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold">{t("move_to")}</p>
          <div className="flex flex-wrap gap-1.5">
            {STAGES.filter((s) => s !== lead.stage).map((s) => <Button key={s} size="sm" variant={s === "won" ? "primary" : s === "lost" ? "danger" : "secondary"} onClick={() => void onMove(lead, s)}>{t(`stage_${s}` as DictKey)}</Button>)}
          </div>
          {lead.lost_reason && <p className="mt-2 text-xs text-muted">{t("reason")}: {lead.lost_reason}</p>}
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold">{t("viewings")}</p>
          <ul className="space-y-2">
            {lead.viewings.map((v) => (
              <li key={v.id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 text-sm">
                <CalendarClock className="size-4 text-violet-500" /><span className="flex-1">{dateTime(v.starts_at, locale)}</span>
                {v.status === "scheduled" ? (
                  <>
                    <Button size="sm" variant="secondary" onClick={() => void markViewing(v, "done")}><CheckCircle2 className="size-3.5" />{t("done")}</Button>
                    <Button size="sm" variant="ghost" onClick={() => void markViewing(v, "no_show")}>{t("no_show")}</Button>
                  </>
                ) : <Badge tone={v.status === "done" ? "green" : "gray"}>{t(`viewing_${v.status}` as DictKey)}</Badge>}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className="h-10" />
            <Button disabled={!when} loading={busy} onClick={() => void book()}><CalendarPlus className="size-4" />{t("book")}</Button>
          </div>
        </div>
      </div>
    </Drawer>
  );
}

export default function Page() {
  return <Suspense><Pipeline /></Suspense>;
}
