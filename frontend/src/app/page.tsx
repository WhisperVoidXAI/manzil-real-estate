"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight, BarChart3, Brain, Calculator, KeyRound, MapPinned, MessageSquareText, Search, ShieldCheck, Sparkles, TrendingUp, Wrench } from "lucide-react";
import { SiteFooter, SiteHeader } from "@/components/site";
import { CardSkeleton, Photo, PriceSignal, PropertyCardView } from "@/components/property";
import { Button, Card, Segmented } from "@/components/ui";
import { useLocale } from "@/lib/providers";
import type { Market, PropertyCard, Valuation } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn, money, num, pct, title } from "@/lib/utils";
import { districtName } from "@/lib/geo";

const EXAMPLES = {
  en: ["3 bedroom apartment in Abdoun under 250k", "furnished flat for rent in Sweifieh", "villa with pool in Dabouq", "office for rent with parking"],
  ar: ["شقة 3 غرف في عبدون تحت 250 ألف", "شقة مفروشة للإيجار في الصويفية", "فيلا مع مسبح في دابوق", "مكتب للإيجار مع موقف"],
};

export default function Home() {
  const { t, locale } = useLocale();
  const router = useRouter();
  const [mode, setMode] = useState<"sale" | "rent">("sale");
  const [query, setQuery] = useState("");
  const featured = useApi<PropertyCard[]>("/api/properties/featured?limit=8");
  const market = useApi<Market>("/api/market");
  const model = useApi<{ sale: { mape: number; n: number }; rent: { mape: number } }>("/api/ai/model");

  const go = (q: string) => {
    const params = new URLSearchParams({ listing: mode });
    if (q.trim()) params.set("q", q.trim());
    router.push(`/search?${params}`);
  };

  const accuracy = model.data?.sale.mape != null ? 100 - model.data.sale.mape : null;
  const avgYield = market.data ? market.data.districts.filter((d) => d.gross_yield).reduce((a, d, _, all) => a + (d.gross_yield ?? 0) / all.length, 0) : null;

  return (
    <div className="min-h-screen">
      <section className="hero-mesh relative -mb-16 overflow-hidden pb-28 text-white">
        <div className="dot-grid absolute inset-0 opacity-40" />
        <div className="absolute -end-24 top-24 size-[420px] rounded-full bg-brand-500/30 blur-3xl" />
        <div className="relative"><SiteHeader overlay /></div>
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 pt-14 sm:px-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:pt-20">
          <div>
          <div className="max-w-3xl animate-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-white/85 backdrop-blur">
              <Sparkles className="size-3.5 text-gold-300" />{t("hero_badge")}
            </span>
            <h1 className="mt-6 font-display text-4xl font-bold leading-[1.15] tracking-tight sm:text-6xl">
              {t("hero_title_1")} <span className="bg-gradient-to-r from-gold-300 to-gold-500 bg-clip-text text-transparent">{t("hero_title_2")}</span>
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-white/75">{t("hero_sub")}</p>
          </div>

          <div className="mt-10 max-w-3xl animate-fade-up rounded-3xl border border-white/10 bg-white/10 p-3 shadow-lift backdrop-blur-xl [animation-delay:120ms]">
            <div className="mb-3 flex items-center justify-between px-1">
              <Segmented value={mode} onChange={setMode} className="border-white/10 bg-slate-950/30 [&_button]:text-white/70 [&_button[aria-selected=true]]:bg-white [&_button[aria-selected=true]]:text-slate-900"
                options={[{ value: "sale", label: t("nav_buy") }, { value: "rent", label: t("nav_rent") }]} />
              <span className="hidden items-center gap-1.5 text-xs text-white/60 sm:flex"><Brain className="size-3.5" />{t("hero_ai_hint")}</span>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); go(query); }} className="flex gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-slate-400" />
                <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("hero_placeholder")} aria-label={t("hero_placeholder")}
                  className="h-14 w-full rounded-2xl bg-white ps-12 pe-4 text-base text-slate-900 outline-none ring-brand-400/40 placeholder:text-slate-400 focus:ring-4" />
              </div>
              <Button type="submit" size="lg" variant="accent" className="h-14 rounded-2xl px-6"><span className="hidden sm:inline">{t("search")}</span><ArrowRight className="size-5 rtl:rotate-180" /></Button>
            </form>
            <div className="mt-3 flex flex-wrap gap-2 px-1">
              {EXAMPLES[locale].map((ex) => (
                <button key={ex} onClick={() => go(ex)} className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs text-white/80 transition hover:bg-white/15">{ex}</button>
              ))}
            </div>
          </div>

          <dl className="mt-12 grid max-w-3xl grid-cols-2 gap-6 sm:grid-cols-4">
            {[
              { k: t("stat_active"), v: market.data ? num(market.data.totals.active, locale) : "—" },
              { k: t("stat_districts"), v: market.data ? num(market.data.totals.districts, locale) : "—" },
              { k: t("stat_accuracy"), v: accuracy != null ? pct(accuracy, locale, 0) : "—" },
              { k: t("stat_yield"), v: avgYield ? pct(avgYield, locale, 1) : "—" },
            ].map((s) => (
              <div key={s.k}><dt className="text-xs text-white/55">{s.k}</dt><dd className="mt-1 text-2xl font-bold">{s.v}</dd></div>
            ))}
          </dl>
          </div>
          <HeroShowcase p={featured.data?.find((x) => x.listing === "sale" && x.kind === "villa") ?? featured.data?.[0]} index={market.data?.index} />
        </div>
      </section>

      <main className="relative mx-auto max-w-7xl px-4 sm:px-6">
        <section className="pt-28">
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-300">{t("featured")}</p>
              <h2 className="mt-1 font-display text-3xl font-bold tracking-tight">{t("featured_title")}</h2>
            </div>
            <Link href="/search" className="flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline dark:text-brand-300">{t("view_all")}<ArrowRight className="size-4 rtl:rotate-180" /></Link>
          </div>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {featured.loading && Array.from({ length: 8 }).map((_, i) => <CardSkeleton key={i} />)}
            {featured.data?.map((p) => <PropertyCardView key={p.id} p={p} />)}
          </div>
        </section>

        <section className="mt-24">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-300">{t("ai_kicker")}</p>
            <h2 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">{t("ai_title")}</h2>
            <p className="mt-3 text-muted">{t("ai_sub")}</p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {[
              { icon: MessageSquareText, title: t("ai_f1"), body: t("ai_f1_b"), tone: "from-brand-500 to-indigo-500" },
              { icon: Calculator, title: t("ai_f2"), body: t("ai_f2_b"), tone: "from-gold-400 to-gold-600" },
              { icon: TrendingUp, title: t("ai_f3"), body: t("ai_f3_b"), tone: "from-emerald-500 to-teal-500" },
              { icon: Wrench, title: t("ai_f4"), body: t("ai_f4_b"), tone: "from-rose-500 to-pink-500" },
            ].map((f) => (
              <Card key={f.title} className="group p-6 transition hover:-translate-y-1 hover:shadow-lift">
                <div className={cn("grid size-12 place-items-center rounded-2xl bg-gradient-to-br text-white shadow-sm transition group-hover:scale-110", f.tone)}><f.icon className="size-6" /></div>
                <h3 className="mt-5 font-semibold">{f.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{f.body}</p>
              </Card>
            ))}
          </div>
        </section>

        <section className="mt-24">
          <div className="mb-6 flex items-end justify-between gap-4">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-300">{t("nav_market")}</p>
              <h2 className="mt-1 font-display text-3xl font-bold tracking-tight">{t("market_title")}</h2>
            </div>
            <Link href="/market" className="flex items-center gap-1 text-sm font-semibold text-brand-600 hover:underline dark:text-brand-300">{t("market_full")}<ArrowRight className="size-4 rtl:rotate-180" /></Link>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {market.data?.districts.slice(0, 6).map((d, i) => (
              <Link key={d.district} href={`/search?district=${d.district}`} className="group relative overflow-hidden rounded-3xl border border-line bg-surface p-5 shadow-soft transition hover:-translate-y-1 hover:shadow-lift">
                <span className="absolute -end-3 -top-6 font-display text-8xl font-bold text-surface-2 transition group-hover:text-brand-50 dark:group-hover:text-brand-500/10">{i + 1}</span>
                <div className="relative">
                  <p className="flex items-center gap-1.5 text-sm text-muted"><MapPinned className="size-4" />{t("amman")}</p>
                  <p className="mt-1 text-xl font-bold">{locale === "ar" ? d.name_ar : d.name_en}</p>
                  <div className="mt-5 grid grid-cols-3 gap-3 text-sm">
                    <div><p className="text-xs text-muted">{t("ppsqm")}</p><p className="mt-0.5 font-semibold">{d.sale_ppsqm ? money(d.sale_ppsqm, locale) : "—"}</p></div>
                    <div><p className="text-xs text-muted">{t("gross_yield")}</p><p className="mt-0.5 font-semibold">{pct(d.gross_yield, locale)}</p></div>
                    <div><p className="text-xs text-muted">{t("trend_12m")}</p><p className={cn("mt-0.5 font-semibold", (d.trend_pct ?? 0) >= 0 ? "text-emerald-600" : "text-rose-600")}>{pct(d.trend_pct, locale, 1, true)}</p></div>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section className="mt-24 grid gap-5 lg:grid-cols-2">
          <div className="relative overflow-hidden rounded-4xl bg-gradient-to-br from-brand-700 to-brand-950 p-8 text-white shadow-lift sm:p-10">
            <div className="dot-grid absolute inset-0 opacity-30" />
            <div className="relative">
              <BarChart3 className="size-8 text-gold-300" />
              <h3 className="mt-5 font-display text-2xl font-bold">{t("cta_owner_title")}</h3>
              <p className="mt-2 max-w-md text-white/75">{t("cta_owner_body")}</p>
              <Button href="/valuation" variant="accent" className="mt-6">{t("cta_owner_btn")}<ArrowRight className="size-4 rtl:rotate-180" /></Button>
            </div>
          </div>
          <div className="relative overflow-hidden rounded-4xl border border-line bg-surface p-8 shadow-soft sm:p-10">
            <KeyRound className="size-8 text-brand-600" />
            <h3 className="mt-5 font-display text-2xl font-bold">{t("cta_pm_title")}</h3>
            <p className="mt-2 max-w-md text-muted">{t("cta_pm_body")}</p>
            <ul className="mt-5 grid gap-2 text-sm sm:grid-cols-2">
              {[t("cta_pm_1"), t("cta_pm_2"), t("cta_pm_3"), t("cta_pm_4")].map((x) => (
                <li key={x} className="flex items-center gap-2"><ShieldCheck className="size-4 text-emerald-500" />{x}</li>
              ))}
            </ul>
            <Button href="/login" className="mt-6">{t("cta_pm_btn")}<ArrowRight className="size-4 rtl:rotate-180" /></Button>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

/** A live listing with its AI read-outs, floating beside the hero copy on large screens. */
function HeroShowcase({ p, index }: { p?: PropertyCard; index?: Market["index"] }) {
  const { t, locale } = useLocale();
  const points = (index ?? []).map((x) => x.sale_ppsqm).filter((v): v is number => v != null);
  const lo = Math.min(...points);
  const hi = Math.max(...points);
  const change = points.length > 1 ? (points[points.length - 1] / points[0] - 1) * 100 : null;
  const valuation = useApi<Valuation>(p ? `/api/properties/${p.id}/valuation` : null);
  if (!p) return <div className="hidden h-[460px] rounded-[2rem] bg-white/5 lg:block" />;
  return (
    <Link href={`/properties/${p.id}`} className="group relative hidden animate-fade-up [animation-delay:200ms] lg:block">
      <div className="absolute -inset-3 rounded-[2.25rem] bg-gradient-to-br from-gold-300/30 via-brand-400/20 to-transparent blur-xl" />
      <div className="relative overflow-hidden rounded-[2rem] border border-white/15 shadow-lift">
        <Photo src={p.photos[0]} alt={title(p, locale)} className="h-[460px] w-full transition duration-700 group-hover:scale-105" />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/10 to-transparent" />
        <div className="absolute inset-x-5 bottom-5">
          <p className="text-xs font-medium uppercase tracking-wider text-white/60">{districtName(p.district, locale)} · {t("amman")}</p>
          <p className="mt-1 text-lg font-semibold leading-snug">{title(p, locale)}</p>
          <p className="mt-1 text-2xl font-bold text-gold-300">{money(p.price, locale)}</p>
        </div>
      </div>
      <div className="glass absolute -start-10 top-10 w-56 rounded-2xl border border-white/20 p-4 text-ink shadow-lift">
        <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted"><Brain className="size-3.5 text-brand-500" />{t("ai_estimate")}</p>
        <p className="mt-1 text-xl font-bold">{valuation.data ? money(valuation.data.value, locale, { compact: true }) : "…"}</p>
        {valuation.data && <p className="text-[11px] text-muted">{money(valuation.data.low, locale, { compact: true })} – {money(valuation.data.high, locale, { compact: true })}</p>}
        <div className="mt-2"><PriceSignal signal={valuation.data?.verdict ?? p.price_signal} /></div>
      </div>
      <div className="glass absolute -end-6 top-1/2 w-48 rounded-2xl border border-white/20 p-4 text-ink shadow-lift">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">{t("price_index")}</p>
        <div className="mt-2 flex h-10 items-end gap-1 rtl:flex-row-reverse">
          {points.map((v, i) => <span key={i} className="flex-1 rounded-sm bg-gradient-to-t from-brand-600 to-brand-400" style={{ height: `${25 + ((v - lo) / Math.max(hi - lo, 1)) * 75}%` }} />)}
        </div>
        {change != null && <p className="mt-2 flex items-center gap-1 text-xs font-semibold text-emerald-600"><TrendingUp className="size-3.5" />{pct(change, locale, 1, true)} · {t("trend_12m")}</p>}
      </div>
    </Link>
  );
}
