"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Bath, BedDouble, CalendarClock, Car, CheckCircle2, Eye, Hammer, Layers, MapPin, Maximize2, Phone, Send, Settings2, Sofa, X } from "lucide-react";
import { Map } from "@/components/map";
import { FavoriteButton, Photo, PriceSignal, PropertyCardView, priceLabel } from "@/components/property";
import { SiteFooter, SiteHeader } from "@/components/site";
import { Avatar, Badge, Button, Card, ErrorState, Field, Input, Skeleton, Textarea } from "@/components/ui";
import { ValuationCard } from "@/components/valuation";
import { api } from "@/lib/api";
import { AMENITIES, districtName } from "@/lib/geo";
import type { DictKey } from "@/lib/i18n-dict";
import { useAuth, useLocale } from "@/lib/providers";
import type { PropertyCard, PropertyDetail, Valuation } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { money, mortgage, num, pct, title } from "@/lib/utils";

export default function PropertyPage() {
  const { id } = useParams<{ id: string }>();
  const { t, locale } = useLocale();
  const { data: p, error, loading, reload } = useApi<PropertyDetail>(`/api/properties/${id}`);
  const valuation = useApi<Valuation>(`/api/properties/${id}/valuation`);
  const similar = useApi<PropertyCard[]>(`/api/properties/${id}/similar`);
  const [lightbox, setLightbox] = useState<number | null>(null);

  if (error) return <div className="min-h-screen"><SiteHeader /><div className="mx-auto max-w-3xl p-8"><ErrorState title={t("error_title")} message={error} onRetry={reload} retry={t("retry")} /></div></div>;
  if (loading || !p) {
    return (
      <div className="min-h-screen"><SiteHeader />
        <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6"><Skeleton className="h-[420px]" /><Skeleton className="h-10 w-1/2" /><Skeleton className="h-64" /></div>
      </div>
    );
  }

  const facts: { icon: React.ElementType; label: string; value: string }[] = [
    ...(p.bedrooms ? [{ icon: BedDouble, label: t("bedrooms"), value: num(p.bedrooms, locale) }] : []),
    ...(p.bathrooms ? [{ icon: Bath, label: t("bathrooms"), value: num(p.bathrooms, locale) }] : []),
    { icon: Maximize2, label: t("area"), value: `${num(p.area_sqm, locale)} ${t("sqm")}` },
    ...(p.kind === "apartment" || p.kind === "office" ? [{ icon: Layers, label: t("floor"), value: p.floor === 0 ? t("ground") : num(p.floor, locale) }] : []),
    ...(p.kind !== "land" ? [{ icon: Hammer, label: t("year_built"), value: String(p.year_built) }] : []),
    { icon: Car, label: t("parking"), value: num(p.parking, locale) },
    ...(p.kind !== "land" ? [{ icon: Sofa, label: t("furnishing"), value: p.furnished ? t("furnished") : t("unfurnished") }] : []),
  ];

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        <nav className="mb-4 flex items-center gap-2 text-sm text-muted">
          <Link href="/search" className="hover:text-ink">{t("nav_search")}</Link><span>/</span>
          <Link href={`/search?district=${p.district}`} className="hover:text-ink">{districtName(p.district, locale)}</Link><span>/</span>
          <span className="font-mono text-xs">{p.ref}</span>
        </nav>

        <div className="grid h-[300px] gap-2 overflow-hidden rounded-4xl sm:h-[460px] sm:grid-cols-4 sm:grid-rows-2">
          {p.photos.slice(0, 4).map((src, i) => (
            <button key={src + i} onClick={() => setLightbox(i)} className={i === 0 ? "relative sm:col-span-2 sm:row-span-2" : i === 3 ? "relative hidden sm:col-span-2 sm:block" : "relative hidden sm:block"}>
              <Photo src={src} alt={title(p, locale)} className="h-full w-full transition duration-500 hover:scale-[1.02]" />
            </button>
          ))}
        </div>

        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="space-y-8">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={p.listing === "rent" ? "violet" : "brand"}>{t(p.listing === "rent" ? "for_rent" : "for_sale")}</Badge>
                <Badge tone="gray">{t(`kind_${p.kind}` as DictKey)}</Badge>
                {p.status !== "active" && <Badge tone="amber">{t(`status_${p.status}` as DictKey)}</Badge>}
                <PriceSignal signal={p.price_signal} />
                <span className="ms-auto flex items-center gap-1 text-xs text-muted"><Eye className="size-3.5" />{num(p.views, locale)} {t("views")}</span>
              </div>
              <h1 className="mt-3 font-display text-3xl font-bold tracking-tight sm:text-4xl">{title(p, locale)}</h1>
              <p className="mt-2 flex items-center gap-1.5 text-muted"><MapPin className="size-4" />{districtName(p.district, locale)}, {t("amman")}</p>
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <p className="text-3xl font-bold text-brand-700 dark:text-brand-300">{priceLabel(p, locale, t)}</p>
                {p.listing === "sale" && <p className="text-sm text-muted">{money(p.price / p.area_sqm, locale)} / {t("sqm")}</p>}
                <div className="ms-auto flex gap-2">
                  <FavoriteButton id={p.id} initial={p.favorite} className="size-11 border border-line" />
                  {p.can_manage && <Button href={`/app/listings/${p.id}`} variant="secondary"><Settings2 className="size-4" />{t("manage")}</Button>}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {facts.map((f) => (
                <div key={f.label} className="rounded-2xl border border-line bg-surface p-4">
                  <f.icon className="size-5 text-brand-500" />
                  <p className="mt-2 text-xs text-muted">{f.label}</p>
                  <p className="font-semibold">{f.value}</p>
                </div>
              ))}
            </div>

            <section>
              <h2 className="text-xl font-bold">{t("about_home")}</h2>
              <p className="mt-3 leading-loose text-ink/85">{locale === "ar" ? p.description_ar : p.description_en}</p>
            </section>

            {p.amenities.length > 0 && (
              <section>
                <h2 className="text-xl font-bold">{t("amenities")}</h2>
                <ul className="mt-4 grid gap-3 sm:grid-cols-3">
                  {p.amenities.map((a) => (
                    <li key={a} className="flex items-center gap-2 text-sm"><CheckCircle2 className="size-4 text-emerald-500" />{AMENITIES[a]?.[locale === "ar" ? 1 : 0] ?? a}</li>
                  ))}
                </ul>
              </section>
            )}

            {valuation.data && <ValuationCard v={valuation.data} rent={p.listing === "rent"} />}
            {p.listing === "sale" && <MortgageCard price={p.price} />}

            <section>
              <h2 className="mb-4 text-xl font-bold">{t("location")}</h2>
              <div className="h-80 overflow-hidden rounded-3xl border border-line">
                <Map pins={[{ id: p.id, lat: p.lat, lng: p.lng, price: p.price }]} active={p.id} fit={false} zoom={14} center={[p.lat, p.lng]} />
              </div>
            </section>
          </div>

          <aside className="space-y-5 lg:sticky lg:top-24 lg:self-start">
            <InquiryCard p={p} />
          </aside>
        </div>

        {similar.data && similar.data.length > 0 && (
          <section className="mt-16">
            <h2 className="mb-5 font-display text-2xl font-bold">{t("similar")}</h2>
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{similar.data.map((s) => <PropertyCardView key={s.id} p={s} compact />)}</div>
          </section>
        )}
      </main>
      <SiteFooter />

      {lightbox !== null && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/90 p-4" onClick={() => setLightbox(null)}>
          <button className="absolute end-5 top-5 grid size-10 place-items-center rounded-full bg-white/10 text-white" aria-label={t("close")}><X className="size-5" /></button>
          <Photo src={p.photos[lightbox]} alt={title(p, locale)} className="max-h-[85vh] w-auto max-w-full rounded-2xl" />
        </div>
      )}
    </div>
  );
}

function MortgageCard({ price }: { price: number }) {
  const { t, locale } = useLocale();
  const [down, setDown] = useState(25);
  const [rate, setRate] = useState(7.5);
  const [years, setYears] = useState(20);
  const monthly = useMemo(() => mortgage(price * (1 - down / 100), rate, years), [price, down, rate, years]);
  const total = monthly * years * 12;
  return (
    <Card className="p-6">
      <h3 className="font-semibold">{t("mortgage")}</h3>
      <p className="text-sm text-muted">{t("mortgage_sub")}</p>
      <div className="mt-5 grid gap-6 md:grid-cols-[1fr_220px]">
        <div className="space-y-5">
          {[
            { label: t("down_payment"), value: down, set: setDown, min: 10, max: 60, step: 5, fmt: `${down}% · ${money(price * down / 100, locale)}` },
            { label: t("interest_rate"), value: rate, set: setRate, min: 3, max: 12, step: 0.25, fmt: `${rate}%` },
            { label: t("term_years"), value: years, set: setYears, min: 5, max: 30, step: 1, fmt: `${years} ${t("years")}` },
          ].map((s) => (
            <label key={s.label} className="block">
              <span className="flex justify-between text-sm"><span className="text-muted">{s.label}</span><span className="font-semibold">{s.fmt}</span></span>
              <input type="range" min={s.min} max={s.max} step={s.step} value={s.value} onChange={(e) => s.set(Number(e.target.value))} className="mt-2 w-full accent-brand-600" />
            </label>
          ))}
        </div>
        <div className="rounded-2xl bg-gradient-to-br from-brand-600 to-brand-900 p-5 text-white">
          <p className="text-sm text-white/70">{t("monthly_payment")}</p>
          <p className="mt-1 text-3xl font-bold">{money(monthly, locale)}</p>
          <p className="mt-4 text-xs text-white/60">{t("total_paid")}</p>
          <p className="font-semibold">{money(total, locale)}</p>
          <p className="mt-2 text-xs text-white/60">{t("interest")} {pct(((total - price * (1 - down / 100)) / total) * 100, locale, 0)}</p>
        </div>
      </div>
    </Card>
  );
}

function InquiryCard({ p }: { p: PropertyDetail }) {
  const { t } = useLocale();
  const { user } = useAuth();
  const [form, setForm] = useState({ name: user?.name ?? "", email: user?.email ?? "", phone: user?.phone ?? "", budget: "", message: "", viewing_at: "" });
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      await api(`/api/properties/${p.id}/inquiries`, {
        method: "POST",
        json: { name: form.name, email: form.email || null, phone: form.phone || null, message: form.message,
          budget: form.budget ? Number(form.budget) : null, viewing_at: form.viewing_at || null },
      });
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setSending(false);
    }
  };

  const contact = p.agent ?? p.owner;
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 border-b border-line bg-surface-2/50 p-5">
        <Avatar name={contact.name} size="lg" />
        <div className="min-w-0">
          <p className="truncate font-semibold">{contact.name}</p>
          <p className="text-xs text-muted">{p.agent ? t("listing_agent") : t("owner")}</p>
        </div>
        {p.agent?.phone && <a href={`tel:${p.agent.phone}`} className="ms-auto grid size-10 place-items-center rounded-xl bg-emerald-500 text-white" aria-label={t("call")}><Phone className="size-4" /></a>}
      </div>
      {sent ? (
        <div className="grid place-items-center gap-3 p-8 text-center">
          <div className="grid size-14 place-items-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15"><CheckCircle2 className="size-7" /></div>
          <p className="font-semibold">{t("inquiry_sent")}</p>
          <p className="text-sm text-muted">{t("inquiry_sent_body")}</p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3 p-5">
          <Field label={t("full_name")}><Input required minLength={2} value={form.name} onChange={set("name")} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("email")}><Input type="email" value={form.email} onChange={set("email")} /></Field>
            <Field label={t("phone")}><Input value={form.phone} onChange={set("phone")} dir="ltr" /></Field>
          </div>
          <Field label={t("budget")}><Input type="number" min={0} value={form.budget} onChange={set("budget")} placeholder={money(p.price, "en")} /></Field>
          <Field label={t("viewing_time")} hint={t("optional")}>
            <div className="relative"><CalendarClock className="pointer-events-none absolute end-3 top-1/2 size-4 -translate-y-1/2 text-muted" /><Input type="datetime-local" value={form.viewing_at} onChange={set("viewing_at")} /></div>
          </Field>
          <Field label={t("message")}><Textarea rows={3} value={form.message} onChange={set("message")} placeholder={t("message_ph")} /></Field>
          {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">{error}</p>}
          <Button type="submit" loading={sending} className="w-full"><Send className="size-4 rtl:-scale-x-100" />{t("send_inquiry")}</Button>
        </form>
      )}
    </Card>
  );
}
