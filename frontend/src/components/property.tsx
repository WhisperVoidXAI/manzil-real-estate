"use client";

import Link from "next/link";
import { useState } from "react";
import { Bath, BedDouble, Building2, Heart, MapPin, Maximize2, Sparkles, TrendingDown, TrendingUp } from "lucide-react";
import { api } from "@/lib/api";
import { goTo } from "@/lib/demo";
import { districtName } from "@/lib/geo";
import type { DictKey } from "@/lib/i18n-dict";
import { useAuth, useLocale } from "@/lib/providers";
import type { PropertyCard as Card, Signal } from "@/lib/types";
import { cn, money, num, title } from "@/lib/utils";
import { Badge } from "./ui";

/** Image with a branded gradient fallback when the photo cannot load. */
export function Photo({ src, alt, className }: { src?: string | null; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className={cn("grid place-items-center bg-gradient-to-br from-brand-700 via-brand-900 to-brand-950 text-white/40", className)}>
        <Building2 className="size-10" />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt={alt} loading="lazy" onError={() => setFailed(true)} className={cn("object-cover", className)} />;
}

const signalTone = { below: "green", fair: "sky", above: "amber" } as const;
const signalKey: Record<Signal, DictKey> = { below: "signal_below", fair: "signal_fair", above: "signal_above" };

export function PriceSignal({ signal, className }: { signal: Signal | null; className?: string }) {
  const { t } = useLocale();
  if (!signal) return null;
  const Icon = signal === "below" ? TrendingDown : signal === "above" ? TrendingUp : Sparkles;
  return <Badge tone={signalTone[signal]} className={className}><Icon className="size-3" />{t(signalKey[signal])}</Badge>;
}

export function FavoriteButton({ id, initial, className }: { id: number; initial: boolean; className?: string }) {
  const { user } = useAuth();
  const { t } = useLocale();
  const [on, setOn] = useState(initial);
  const toggle = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      goTo("/login");
      return;
    }
    setOn(!on);
    try {
      await api(`/api/properties/${id}/favorite`, { method: on ? "DELETE" : "POST" });
    } catch {
      setOn(on);
    }
  };
  return (
    <button onClick={toggle} aria-pressed={on} aria-label={t("save")} title={t("save")}
      className={cn("grid size-9 place-items-center rounded-full bg-white/90 text-slate-700 shadow-sm backdrop-blur transition hover:scale-110", className)}>
      <Heart className={cn("size-4", on && "fill-rose-500 text-rose-500")} />
    </button>
  );
}

export function priceLabel(p: { price: number; listing: string }, locale: string, t: (k: DictKey) => string): string {
  return p.listing === "rent" ? `${money(p.price, locale)} ${t("per_month")}` : money(p.price, locale);
}

export function PropertyCardView({ p, active, onHover, compact }: { p: Card; active?: boolean; onHover?: (id: number | null) => void; compact?: boolean }) {
  const { t, locale } = useLocale();
  return (
    <Link href={`/properties/${p.id}`} onMouseEnter={() => onHover?.(p.id)} onMouseLeave={() => onHover?.(null)}
      className={cn("group block overflow-hidden rounded-3xl border bg-surface shadow-soft transition duration-300 hover:-translate-y-1 hover:shadow-lift",
        active ? "border-brand-400 ring-4 ring-brand-500/15" : "border-line")}>
      <div className="relative">
        <Photo src={p.photos[0]} alt={title(p, locale)} className={cn("w-full transition duration-700 group-hover:scale-105", compact ? "h-40" : "h-52")} />
        <div className="absolute inset-x-0 top-0 flex items-start justify-between p-3">
          <div className="flex flex-wrap gap-1.5">
            <span className={cn("rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white shadow-sm",
              p.listing === "rent" ? "bg-violet-600" : "bg-brand-600")}>{t(p.listing === "rent" ? "for_rent" : "for_sale")}</span>
            {p.status === "under_offer" && <span className="rounded-full bg-gold-500 px-2.5 py-1 text-[11px] font-bold text-slate-950 shadow-sm">{t("status_under_offer")}</span>}
            {p.featured && <span className="rounded-full bg-slate-950/70 px-2.5 py-1 text-[11px] font-semibold text-gold-300 backdrop-blur">★ {t("featured")}</span>}
          </div>
          <FavoriteButton id={p.id} initial={p.favorite} />
        </div>
      </div>
      <div className="p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="whitespace-nowrap text-lg font-bold tracking-tight text-ink">{money(p.price, locale)}{p.listing === "rent" && <span className="text-xs font-medium text-muted"> {t("per_month")}</span>}</p>
          <PriceSignal signal={p.price_signal} />
        </div>
        <p className="mt-1 line-clamp-1 text-sm font-medium text-ink/90">{title(p, locale)}</p>
        <p className="mt-1 flex items-center gap-1 text-xs text-muted"><MapPin className="size-3.5" />{districtName(p.district, locale)} · {t("amman")}</p>
        <div className="mt-3 flex items-center gap-4 border-t border-line pt-3 text-xs text-muted">
          {p.bedrooms > 0 && <span className="flex items-center gap-1"><BedDouble className="size-4" />{p.bedrooms}</span>}
          {p.bathrooms > 0 && <span className="flex items-center gap-1"><Bath className="size-4" />{p.bathrooms}</span>}
          <span className="flex items-center gap-1"><Maximize2 className="size-3.5" />{num(p.area_sqm, locale)} {t("sqm")}</span>
          <span className="ms-auto font-mono text-[10px] opacity-70">{p.ref}</span>
        </div>
      </div>
    </Link>
  );
}

export function CardSkeleton() {
  return (
    <div className="overflow-hidden rounded-3xl border border-line bg-surface">
      <div className="skeleton h-52 rounded-none" />
      <div className="space-y-2 p-4"><div className="skeleton h-5 w-1/2 rounded-lg" /><div className="skeleton h-4 w-3/4 rounded-lg" /><div className="skeleton h-4 w-1/3 rounded-lg" /></div>
    </div>
  );
}
