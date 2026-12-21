"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Brain, Calculator, PenLine, Save, Sparkles, Wand2 } from "lucide-react";
import { DEFAULT_SPEC, SpecForm, type Spec } from "@/components/spec-form";
import { Button, Card, CardHeader, Field, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { ValuationPanel } from "@/components/valuation";
import { api } from "@/lib/api";
import { useAuth, useLive, useLocale } from "@/lib/providers";
import type { Person, PropertyDetail, Valuation } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { money } from "@/lib/utils";

export default function NewListing() {
  const { t, locale } = useLocale();
  const { user } = useAuth();
  const { toast } = useLive();
  const router = useRouter();
  const [spec, setSpec] = useState<Spec>(DEFAULT_SPEC);
  const [price, setPrice] = useState("");
  const [copy, setCopy] = useState({ title_en: "", title_ar: "", description_en: "", description_ar: "" });
  const [ownerId, setOwnerId] = useState("");
  const [agentId, setAgentId] = useState("");
  const [status, setStatus] = useState<"active" | "draft">("active");
  const [valuation, setValuation] = useState<Valuation | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const staff = user?.role === "admin" || user?.role === "agent";
  const owners = useApi<Person[]>(staff ? "/api/people?role=owner" : null);
  const agents = useApi<Person[]>(user?.role !== "agent" ? "/api/people?role=agent" : null);

  const write = async () => {
    setBusy("copy");
    try {
      const out = await api<typeof copy & { engine: string }>("/api/ai/describe", { method: "POST", json: spec });
      setCopy({ title_en: out.title_en, title_ar: out.title_ar, description_en: out.description_en, description_ar: out.description_ar });
    } finally {
      setBusy(null);
    }
  };
  const value = async () => {
    setBusy("value");
    try {
      setValuation(await api<Valuation>("/api/ai/valuate", { method: "POST", json: { ...spec, asking_price: price ? Number(price) : null } }));
    } finally {
      setBusy(null);
    }
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("save");
    setError(null);
    try {
      const p = await api<PropertyDetail>("/api/manage/properties", {
        method: "POST",
        json: { ...spec, price: Number(price), status, owner_id: ownerId ? Number(ownerId) : null, agent_id: agentId ? Number(agentId) : null,
          ...Object.fromEntries(Object.entries(copy).filter(([, v]) => v.trim())) },
      });
      toast({ title: t("listing_published"), body: p.ref, tone: "green", link: `/properties/${p.id}` });
      router.push(`/app/listings/${p.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <form onSubmit={save}>
      <PageHeader title={t("new_listing")} subtitle={t("new_listing_sub")}
        action={<Button type="submit" loading={busy === "save"} disabled={!price || (staff && !ownerId)}><Save className="size-4" />{t("publish")}</Button>} />
      {error && <p className="mb-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">{error}</p>}
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_440px]">
        <div className="space-y-6">
          <Card className="p-6">
            <h3 className="mb-4 font-semibold">{t("property_details")}</h3>
            <SpecForm value={spec} onChange={(s) => { setSpec(s); setValuation(null); }} />
          </Card>
          <Card>
            <CardHeader title={t("listing_copy")} subtitle={t("listing_copy_sub")} icon={<PenLine className="size-5" />}
              action={<Button type="button" variant="secondary" size="sm" loading={busy === "copy"} onClick={() => void write()}><Wand2 className="size-4" />{t("ai_write")}</Button>} />
            <div className="grid gap-4 p-6 md:grid-cols-2">
              <Field label={t("title_en")}><Input dir="ltr" value={copy.title_en} onChange={(e) => setCopy({ ...copy, title_en: e.target.value })} placeholder={t("auto_if_empty")} /></Field>
              <Field label={t("title_ar")}><Input dir="rtl" value={copy.title_ar} onChange={(e) => setCopy({ ...copy, title_ar: e.target.value })} placeholder={t("auto_if_empty")} /></Field>
              <Field label={t("description_en")}><Textarea dir="ltr" rows={6} value={copy.description_en} onChange={(e) => setCopy({ ...copy, description_en: e.target.value })} /></Field>
              <Field label={t("description_ar")}><Textarea dir="rtl" rows={6} value={copy.description_ar} onChange={(e) => setCopy({ ...copy, description_ar: e.target.value })} /></Field>
            </div>
          </Card>
        </div>
        <div className="space-y-6">
          <Card className="p-6">
            <h3 className="mb-4 font-semibold">{t("pricing_publishing")}</h3>
            <div className="space-y-4">
              <Field label={spec.listing === "rent" ? t("monthly_rent") : t("price")}>
                <div className="flex gap-2">
                  <Input type="number" min={1} required value={price} onChange={(e) => setPrice(e.target.value)} />
                  <Button type="button" variant="secondary" className="shrink-0 whitespace-nowrap" loading={busy === "value"} onClick={() => void value()}><Calculator className="size-4" />{t("ai_price")}</Button>
                </div>
              </Field>
              {staff && (
                <Field label={t("owner")}>
                  <Select className="h-11 w-full" required value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                    <option value="">{t("choose")}</option>
                    {owners.data?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </Select>
                </Field>
              )}
              {user?.role !== "agent" && (
                <Field label={t("listing_agent")}>
                  <Select className="h-11 w-full" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
                    <option value="">{t("no_agent")}</option>
                    {agents.data?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </Select>
                </Field>
              )}
              <Field label={t("status")}>
                <Select className="h-11 w-full" value={status} onChange={(e) => setStatus(e.target.value as "active" | "draft")}>
                  <option value="active">{t("status_active")}</option><option value="draft">{t("status_draft")}</option>
                </Select>
              </Field>
            </div>
          </Card>
          <Card className="p-6">
            <div className="mb-4 flex items-center gap-2"><Brain className="size-5 text-brand-500" /><h3 className="font-semibold">{t("ai_valuation")}</h3></div>
            {valuation ? (
              <>
                <ValuationPanel v={valuation} rent={spec.listing === "rent"} compact />
                <Button type="button" variant="accent" className="mt-4 w-full" onClick={() => setPrice(String(valuation.value))}><Sparkles className="size-4" />{t("use_price")} {money(valuation.value, locale)}</Button>
              </>
            ) : <p className="text-sm text-muted">{t("ai_price_hint")}</p>}
          </Card>
        </div>
      </div>
    </form>
  );
}
