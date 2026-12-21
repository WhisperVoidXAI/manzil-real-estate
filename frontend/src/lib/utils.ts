import { clsx, type ClassValue } from "clsx";

export const cn = (...inputs: ClassValue[]) => clsx(inputs);

export function initials(name: string): string {
  return name.split(/\s+/).slice(0, 2).map((p) => p[0]?.toUpperCase() ?? "").join("");
}

const nf = (locale: string) => (locale === "ar" ? "ar-JO-u-nu-latn" : "en-JO");

export function money(value: number, locale: string, opts: { compact?: boolean; digits?: number } = {}): string {
  return new Intl.NumberFormat(nf(locale), {
    style: "currency", currency: "JOD", notation: opts.compact ? "compact" : "standard",
    maximumFractionDigits: opts.digits ?? (opts.compact ? 1 : 0), minimumFractionDigits: 0,
  }).format(value);
}

export function num(value: number, locale: string, digits = 0): string {
  return new Intl.NumberFormat(nf(locale), { maximumFractionDigits: digits }).format(value);
}

export function pct(value: number | null | undefined, locale: string, digits = 1, signed = false): string {
  if (value == null) return "—";
  const s = new Intl.NumberFormat(nf(locale), { maximumFractionDigits: digits, signDisplay: signed ? "exceptZero" : "auto" }).format(value);
  return `${s}%`;
}

export function day(iso: string, locale: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }): string {
  return new Intl.DateTimeFormat(locale === "ar" ? "ar" : "en-GB", opts).format(new Date(iso));
}

export function dateTime(iso: string, locale: string): string {
  return day(iso, locale, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function ago(iso: string, locale: string, now = Date.now()): string {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale === "ar" ? "ar" : "en", { numeric: "auto" });
  const steps: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [unit, size] of steps) if (Math.abs(seconds) >= size) return rtf.format(Math.round(seconds / size), unit);
  return rtf.format(seconds, "second");
}

export function isoDate(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Monthly mortgage payment (annuity formula). */
export function mortgage(principal: number, annualRatePct: number, years: number): number {
  const n = years * 12;
  const r = annualRatePct / 100 / 12;
  if (principal <= 0 || n <= 0) return 0;
  if (r === 0) return principal / n;
  return (principal * r) / (1 - Math.pow(1 + r, -n));
}

/** Compact price for map pins: 185k, 1.2M, 650. */
export function shortPrice(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1).replace(/\.0$/, "")}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}k`;
  return String(Math.round(value));
}

export const title = (p: { title_en: string; title_ar: string }, locale: string) => (locale === "ar" ? p.title_ar : p.title_en);
