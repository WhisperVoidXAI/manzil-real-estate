"use client";

import { useState } from "react";
import { Brain, Calculator, Sparkles } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site";
import { DEFAULT_SPEC, SpecForm, type Spec } from "@/components/spec-form";
import { Button, Card, EmptyState, Field, Input } from "@/components/ui";
import { ValuationPanel } from "@/components/valuation";
import { api } from "@/lib/api";
import { useLocale } from "@/lib/providers";
import type { Valuation } from "@/lib/types";

export default function ValuationPage() {
  const { t } = useLocale();
  const [spec, setSpec] = useState<Spec>(DEFAULT_SPEC);
  const [asking, setAsking] = useState("");
  const [result, setResult] = useState<Valuation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    try {
      setResult(await api<Valuation>("/api/ai/valuate", { method: "POST", json: { ...spec, asking_price: asking ? Number(asking) : null } }));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-2 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700 dark:bg-brand-500/15 dark:text-brand-200"><Sparkles className="size-3.5" />{t("valuation_kicker")}</span>
          <h1 className="mt-4 font-display text-4xl font-bold tracking-tight">{t("valuation_title")}</h1>
          <p className="mt-3 text-lg text-muted">{t("valuation_sub")}</p>
        </div>
        <div className="mt-10 grid gap-6 lg:grid-cols-[420px_minmax(0,1fr)]">
          <Card className="h-fit p-6">
            <form onSubmit={run} className="space-y-5">
              <SpecForm value={spec} onChange={setSpec} />
              <Field label={t("asking_optional")}><Input type="number" min={0} value={asking} onChange={(e) => setAsking(e.target.value)} /></Field>
              {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">{error}</p>}
              <Button type="submit" loading={loading} className="w-full" size="lg"><Calculator className="size-5" />{t("get_valuation")}</Button>
            </form>
          </Card>
          <div>
            {result ? (
              <Card className="animate-pop p-6"><ValuationPanel v={result} rent={spec.listing === "rent"} /></Card>
            ) : (
              <EmptyState icon={<Brain className="size-5" />} title={t("valuation_empty")} />
            )}
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
