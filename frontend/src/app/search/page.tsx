"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Brain, ChevronLeft, ChevronRight, List, Map as MapIcon, Search, SlidersHorizontal, X } from "lucide-react";
import { Map } from "@/components/map";
import { CardSkeleton, PropertyCardView } from "@/components/property";
import { SiteHeader } from "@/components/site";
import { Badge, Button, EmptyState, ErrorState, Input, Segmented, Select } from "@/components/ui";
import { qs } from "@/lib/api";
import { AMENITIES, DISTRICTS, KINDS } from "@/lib/geo";
import type { DictKey } from "@/lib/i18n-dict";
import { useLocale } from "@/lib/providers";
import type { SearchResult } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { cn, num } from "@/lib/utils";

const FILTER_KEYS = ["q", "listing", "kind", "district", "min_price", "max_price", "min_bedrooms", "furnished", "sort", "page", "bbox"] as const;

function SearchPage() {
  const { t, locale } = useLocale();
  const router = useRouter();
  const params = useSearchParams();
  const [hovered, setHovered] = useState<number | null>(null);
  const [view, setView] = useState<"list" | "map">("list");
  const [panel, setPanel] = useState(false);
  const [followMap, setFollowMap] = useState(false);
  const [text, setText] = useState(params.get("q") ?? "");

  const current = useMemo(() => {
    const out: Record<string, string | string[]> = {};
    for (const k of FILTER_KEYS) {
      const v = params.get(k);
      if (v) out[k] = v;
    }
    const amenities = params.getAll("amenities");
    if (amenities.length) out.amenities = amenities;
    return out;
  }, [params]);

  useEffect(() => {
    setText(params.get("q") ?? "");
  }, [params]);

  const path = `/api/properties${qs({ ...current, size: 18 })}`;
  const { data, error, loading, reload } = useApi<SearchResult>(path);

  const update = (patch: Record<string, string | string[] | null>, resetPage = true) => {
    const next = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      next.delete(k);
      if (Array.isArray(v)) v.forEach((x) => next.append(k, x));
      else if (v) next.set(k, v);
    }
    if (resetPage && !("page" in patch)) next.delete("page");
    router.replace(`/search?${next}`, { scroll: false });
  };

  const page = Number(current.page ?? 1);
  const pins = (data?.items ?? []).map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, price: p.price, signal: p.price_signal }));
  const amenities = (current.amenities as string[] | undefined) ?? [];
  const activeCount = ["kind", "district", "min_price", "max_price", "min_bedrooms", "furnished"].filter((k) => current[k]).length + amenities.length;

  const filters = (
    <div className="grid gap-4">
      <Segmented value={(current.listing as string) ?? ""} onChange={(v) => update({ listing: v || null })}
        options={[{ value: "", label: t("all") }, { value: "sale", label: t("nav_buy") }, { value: "rent", label: t("nav_rent") }]} />
      <div className="grid grid-cols-2 gap-3">
        <Select value={(current.kind as string) ?? ""} onChange={(e) => update({ kind: e.target.value || null })} aria-label={t("type")}>
          <option value="">{t("any_type")}</option>
          {KINDS.map((k) => <option key={k} value={k}>{t(`kind_${k}` as DictKey)}</option>)}
        </Select>
        <Select value={(current.district as string) ?? ""} onChange={(e) => update({ district: e.target.value || null })} aria-label={t("district")}>
          <option value="">{t("any_district")}</option>
          {DISTRICTS.map((d) => <option key={d.key} value={d.key}>{locale === "ar" ? d.ar : d.en}</option>)}
        </Select>
        <Input type="number" min={0} placeholder={t("min_price")} defaultValue={(current.min_price as string) ?? ""} key={`min${current.min_price}`}
          onBlur={(e) => update({ min_price: e.target.value || null })} className="h-10" />
        <Input type="number" min={0} placeholder={t("max_price")} defaultValue={(current.max_price as string) ?? ""} key={`max${current.max_price}`}
          onBlur={(e) => update({ max_price: e.target.value || null })} className="h-10" />
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{t("bedrooms")}</p>
        <div className="flex gap-1.5">
          {["", "1", "2", "3", "4", "5"].map((b) => (
            <button key={b} onClick={() => update({ min_bedrooms: b || null })}
              className={cn("h-9 flex-1 rounded-xl border text-sm font-medium transition",
                (current.min_bedrooms ?? "") === b ? "border-brand-500 bg-brand-600 text-white" : "border-line bg-surface hover:bg-surface-2")}>
              {b ? `${b}+` : t("any")}
            </button>
          ))}
        </div>
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">{t("amenities")}</p>
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => update({ furnished: current.furnished === "true" ? null : "true" })}
            className={cn("rounded-full border px-3 py-1 text-xs font-medium transition", current.furnished === "true" ? "border-brand-500 bg-brand-600 text-white" : "border-line hover:bg-surface-2")}>{t("furnished")}</button>
          {Object.entries(AMENITIES).map(([key, [en, ar]]) => {
            const on = amenities.includes(key);
            return (
              <button key={key} onClick={() => update({ amenities: on ? amenities.filter((a) => a !== key) : [...amenities, key] })}
                className={cn("rounded-full border px-3 py-1 text-xs font-medium transition", on ? "border-brand-500 bg-brand-600 text-white" : "border-line hover:bg-surface-2")}>
                {locale === "ar" ? ar : en}
              </button>
            );
          })}
        </div>
      </div>
      {activeCount > 0 && (
        <Button variant="ghost" size="sm" onClick={() => router.replace(`/search${current.listing ? `?listing=${current.listing}` : ""}`)}><X className="size-4" />{t("clear_filters")}</Button>
      )}
    </div>
  );

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <div className="mx-auto max-w-[1600px] px-4 py-5 sm:px-6">
        <form onSubmit={(e) => { e.preventDefault(); update({ q: text.trim() || null }); }} className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[260px] flex-1">
            <Brain className="pointer-events-none absolute start-4 top-1/2 size-5 -translate-y-1/2 text-brand-500" />
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("hero_placeholder")}
              className="h-12 w-full rounded-2xl border border-line bg-surface ps-12 pe-4 text-sm shadow-soft outline-none transition focus:border-brand-400 focus:ring-4 focus:ring-brand-500/15" />
          </div>
          <Button type="submit" className="h-12 rounded-2xl"><Search className="size-4" />{t("search")}</Button>
          <Button type="button" variant="secondary" className="h-12 rounded-2xl lg:hidden" onClick={() => setPanel(true)}>
            <SlidersHorizontal className="size-4" />{t("filters")}{activeCount > 0 && <Badge tone="brand">{activeCount}</Badge>}
          </Button>
          <Segmented className="lg:hidden" value={view} onChange={setView} options={[{ value: "list", label: <List className="size-4" /> }, { value: "map", label: <MapIcon className="size-4" /> }]} />
        </form>

        {data && data.understood.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <span className="flex items-center gap-1.5 text-muted"><Brain className="size-4 text-brand-500" />{t("understood")}</span>
            {data.understood.map((c) => <Badge key={`${c.key}${c.value}`} tone="brand">{locale === "ar" ? c.label_ar : c.label_en}</Badge>)}
            <button onClick={() => update({ q: null })} className="text-xs text-muted underline-offset-2 hover:underline">{t("clear")}</button>
          </div>
        )}

        <div className="mt-5 grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)_minmax(0,0.9fr)]">
          <aside className="hidden lg:block">
            <div className="sticky top-24 rounded-3xl border border-line bg-surface p-5 shadow-soft">
              <p className="mb-4 flex items-center gap-2 font-semibold"><SlidersHorizontal className="size-4" />{t("filters")}</p>
              {filters}
            </div>
          </aside>

          <section className={cn(view === "map" && "hidden lg:block")}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted">{data ? <><span className="font-semibold text-ink">{num(data.total, locale)}</span> {t("results")}</> : " "}</p>
              <Select value={(current.sort as string) ?? "newest"} onChange={(e) => update({ sort: e.target.value })} aria-label={t("sort")}>
                {["newest", "price_asc", "price_desc", "area_desc", "popular"].map((s) => <option key={s} value={s}>{t(`sort_${s}` as DictKey)}</option>)}
              </Select>
            </div>
            {error && <ErrorState title={t("error_title")} message={error} onRetry={reload} retry={t("retry")} />}
            <div className="grid gap-5 sm:grid-cols-2">
              {loading && !data && Array.from({ length: 6 }).map((_, i) => <CardSkeleton key={i} />)}
              {data?.items.map((p) => <PropertyCardView key={p.id} p={p} active={hovered === p.id} onHover={setHovered} />)}
            </div>
            {data && data.total === 0 && <EmptyState icon={<Search className="size-5" />} title={t("no_results")} />}
            {data && data.pages > 1 && (
              <div className="mt-8 flex items-center justify-center gap-2">
                <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => update({ page: String(page - 1) }, false)}><ChevronLeft className="size-4 rtl:rotate-180" /></Button>
                <span className="px-3 text-sm text-muted">{num(page, locale)} / {num(data.pages, locale)}</span>
                <Button variant="secondary" size="sm" disabled={page >= data.pages} onClick={() => update({ page: String(page + 1) }, false)}><ChevronRight className="size-4 rtl:rotate-180" /></Button>
              </div>
            )}
          </section>

          <section className={cn("lg:block", view === "list" && "hidden")}>
            <div className="sticky top-24 h-[calc(100vh-8rem)] overflow-hidden rounded-3xl border border-line shadow-soft">
              <Map pins={pins} active={hovered} onHover={setHovered} onSelect={(id) => router.push(`/properties/${id}`)} fit={!followMap}
                onMove={followMap ? (bbox) => update({ bbox }) : undefined} />
              <label className="glass absolute start-3 top-3 z-[500] flex cursor-pointer items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs font-medium shadow-soft">
                <input type="checkbox" checked={followMap} onChange={(e) => { setFollowMap(e.target.checked); if (!e.target.checked) update({ bbox: null }); }} className="accent-brand-600" />
                {t("search_as_move")}
              </label>
            </div>
          </section>
        </div>
      </div>

      {panel && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/40" onClick={() => setPanel(false)} />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] animate-fade-up overflow-y-auto rounded-t-3xl bg-surface p-5">
            <div className="mb-4 flex items-center justify-between"><p className="font-semibold">{t("filters")}</p><button onClick={() => setPanel(false)} aria-label={t("close")}><X className="size-5" /></button></div>
            {filters}
            <Button className="mt-5 w-full" onClick={() => setPanel(false)}>{t("show_results")}</Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Page() {
  return <Suspense><SearchPage /></Suspense>;
}
