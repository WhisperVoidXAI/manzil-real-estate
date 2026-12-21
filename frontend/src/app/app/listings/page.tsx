"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Building2, ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import { Photo, PriceSignal, priceLabel } from "@/components/property";
import { Badge, Button, Card, EmptyState, ErrorState, Input, PageHeader, Segmented, Select, Skeleton } from "@/components/ui";
import { qs } from "@/lib/api";
import { districtName } from "@/lib/geo";
import type { DictKey } from "@/lib/i18n-dict";
import { useLocale } from "@/lib/providers";
import type { Page, PropertyCard } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { day, num, title } from "@/lib/utils";

const statusTone = { active: "green", under_offer: "amber", sold: "violet", rented: "sky", draft: "gray", archived: "gray" } as const;

function Listings() {
  const { t, locale } = useLocale();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [status, setStatus] = useState("");
  const [listing, setListing] = useState<"" | "sale" | "rent">("");
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useApi<Page<PropertyCard>>(`/api/manage/properties${qs({ q: query, status, listing, page, size: 15 })}`);

  return (
    <div>
      <PageHeader title={t("nav_listings")} subtitle={t("listings_sub")} action={<Button href="/app/listings/new"><Plus className="size-4" />{t("new_listing")}</Button>} />
      <Card className="mb-5 flex flex-wrap items-center gap-3 p-4">
        <form className="relative min-w-[220px] flex-1" onSubmit={(e) => { e.preventDefault(); setPage(1); setQuery(q); }}>
          <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("search_listings")} className="h-10 ps-10" />
        </form>
        <Segmented value={listing} onChange={(v) => { setListing(v); setPage(1); }} options={[{ value: "", label: t("all") }, { value: "sale", label: t("for_sale") }, { value: "rent", label: t("for_rent") }]} />
        <Select value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} aria-label={t("status")}>
          <option value="">{t("all_statuses")}</option>
          {["active", "under_offer", "sold", "rented", "draft", "archived"].map((s) => <option key={s} value={s}>{t(`status_${s}` as DictKey)}</option>)}
        </Select>
      </Card>

      {error && <ErrorState title={t("error_title")} message={error} onRetry={reload} retry={t("retry")} />}
      {loading && !data && <Skeleton className="h-96" />}
      {data && (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-sm">
              <thead className="bg-surface-2/60 text-xs uppercase tracking-wider text-muted">
                <tr>{(["property", "district", "price", "ai_signal", "status", "listed"] as DictKey[]).map((h) => <th key={h} className="whitespace-nowrap px-5 py-3 text-start font-semibold">{t(h)}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.items.map((p) => (
                  <tr key={p.id} className="transition hover:bg-surface-2/50">
                    <td className="px-5 py-3">
                      <Link href={`/app/listings/${p.id}`} className="flex items-center gap-3">
                        <Photo src={p.photos[0]} alt="" className="h-12 w-16 shrink-0 rounded-xl" />
                        <div className="min-w-0"><p className="max-w-[320px] truncate font-medium">{title(p, locale)}</p><p className="font-mono text-xs text-muted">{p.ref} · {t(`kind_${p.kind}` as DictKey)}</p></div>
                      </Link>
                    </td>
                    <td className="whitespace-nowrap px-5 py-3">{districtName(p.district, locale)}</td>
                    <td className="whitespace-nowrap px-5 py-3 font-semibold">{priceLabel(p, locale, t)}</td>
                    <td className="px-5 py-3"><PriceSignal signal={p.price_signal} /></td>
                    <td className="px-5 py-3"><Badge tone={statusTone[p.status]}>{t(`status_${p.status}` as DictKey)}</Badge></td>
                    <td className="whitespace-nowrap px-5 py-3 text-muted">{day(p.created_at, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.total === 0 && <div className="p-6"><EmptyState icon={<Building2 className="size-5" />} title={t("no_listings")} /></div>}
          <div className="flex items-center justify-between border-t border-line px-5 py-3 text-sm text-muted">
            <span>{num(data.total, locale)} {t("results")}</span>
            <div className="flex items-center gap-2">
              <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft className="size-4 rtl:rotate-180" /></Button>
              <span>{num(page, locale)} / {num(data.pages, locale)}</span>
              <Button variant="secondary" size="sm" disabled={page >= data.pages} onClick={() => setPage(page + 1)}><ChevronRight className="size-4 rtl:rotate-180" /></Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

export default function Page() {
  return <Suspense><Listings /></Suspense>;
}
