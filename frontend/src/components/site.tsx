"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LayoutDashboard, Menu, X } from "lucide-react";
import { useAuth, useLocale } from "@/lib/providers";
import type { DictKey } from "@/lib/i18n-dict";
import { cn } from "@/lib/utils";
import { TopControls } from "./controls";
import { Logo } from "./logo";
import { Button } from "./ui";

const LINKS: { href: string; label: DictKey }[] = [
  { href: "/search?listing=sale", label: "nav_buy" },
  { href: "/search?listing=rent", label: "nav_rent" },
  { href: "/valuation", label: "nav_valuation" },
  { href: "/market", label: "nav_market" },
];

export function SiteHeader({ overlay }: { overlay?: boolean }) {
  const { t } = useLocale();
  const { user } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const light = overlay && !scrolled;
  return (
    <header className={cn("sticky top-0 z-40 transition-colors duration-300", light ? "bg-transparent" : "glass border-b border-line")}>
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" aria-label="Manzil"><Logo label={t("brand")} light={light} /></Link>
        <nav className="hidden items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={cn("rounded-xl px-3 py-2 text-sm font-medium transition",
              light ? "text-white/80 hover:bg-white/10 hover:text-white" : "text-muted hover:bg-surface-2 hover:text-ink")}>{t(l.label)}</Link>
          ))}
        </nav>
        <div className="ms-auto flex items-center gap-2">
          <TopControls compact light={light} />
          {user ? (
            <Button href="/app" size="sm" variant={light ? "accent" : "primary"}><LayoutDashboard className="size-4" />{t("nav_dashboard")}</Button>
          ) : (
            <Button href="/login" size="sm" variant={light ? "accent" : "primary"}>{t("sign_in")}</Button>
          )}
          <button className={cn("grid size-9 place-items-center rounded-xl md:hidden", light ? "text-white" : "text-muted")} onClick={() => setOpen((o) => !o)} aria-label="Menu">
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </div>
      {open && (
        <nav className="glass border-t border-line px-4 py-3 md:hidden">
          {LINKS.map((l) => <Link key={l.href} href={l.href} className="block rounded-xl px-3 py-2.5 text-sm font-medium text-ink hover:bg-surface-2">{t(l.label)}</Link>)}
        </nav>
      )}
    </header>
  );
}

export function SiteFooter() {
  const { t } = useLocale();
  return (
    <footer className="mt-24 border-t border-line bg-surface">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-4">
        <div className="md:col-span-2">
          <Logo label={t("brand")} />
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-muted">{t("footer_about")}</p>
        </div>
        <div>
          <p className="text-sm font-semibold">{t("footer_explore")}</p>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            {LINKS.map((l) => <li key={l.href}><Link className="hover:text-ink" href={l.href}>{t(l.label)}</Link></li>)}
          </ul>
        </div>
        <div>
          <p className="text-sm font-semibold">{t("footer_pros")}</p>
          <ul className="mt-3 space-y-2 text-sm text-muted">
            <li><Link className="hover:text-ink" href="/login">{t("footer_owners")}</Link></li>
            <li><Link className="hover:text-ink" href="/login">{t("footer_agents")}</Link></li>
            <li><Link className="hover:text-ink" href="/login">{t("footer_tenants")}</Link></li>
          </ul>
        </div>
      </div>
      <div className="border-t border-line py-5 text-center text-xs text-muted">© 2026 Manzil · {t("footer_rights")}</div>
    </footer>
  );
}
