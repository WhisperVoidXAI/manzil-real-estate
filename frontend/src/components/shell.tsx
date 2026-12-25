"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  Bell, Building2, Calculator, CheckCheck, ExternalLink, Heart, Home, KanbanSquare, KeyRound, LayoutDashboard, LogOut,
  Menu, ScrollText, Search, ShieldCheck, Sparkles, Wrench, X,
} from "lucide-react";
import { usePagePath } from "@/lib/path";
import { useAuth, useLive, useLocale } from "@/lib/providers";
import type { DictKey } from "@/lib/i18n-dict";
import type { Role } from "@/lib/types";
import { ago, cn } from "@/lib/utils";
import { TopControls } from "./controls";
import { Logo } from "./logo";
import { Avatar } from "./ui";

interface NavItem { href: string; label: DictKey; icon: React.ComponentType<{ className?: string }>; roles: Role[] }
const MANAGERS: Role[] = ["admin", "agent", "owner"];
const NAV: { section: DictKey; items: NavItem[] }[] = [
  { section: "nav_main", items: [
    { href: "/app", label: "nav_overview", icon: LayoutDashboard, roles: ["admin", "agent", "owner", "tenant"] },
    { href: "/app/listings", label: "nav_listings", icon: Building2, roles: MANAGERS },
    { href: "/app/leads", label: "nav_pipeline", icon: KanbanSquare, roles: MANAGERS },
    { href: "/app/leases", label: "nav_leases", icon: KeyRound, roles: ["admin", "agent", "owner", "tenant"] },
    { href: "/app/maintenance", label: "nav_maintenance", icon: Wrench, roles: ["admin", "agent", "owner", "tenant"] },
    { href: "/app/favorites", label: "nav_saved", icon: Heart, roles: ["tenant"] },
  ] },
  { section: "nav_tools", items: [
    { href: "/valuation", label: "nav_valuation", icon: Calculator, roles: ["admin", "agent", "owner", "tenant"] },
    { href: "/search", label: "nav_search", icon: Search, roles: ["admin", "agent", "owner", "tenant"] },
  ] },
  { section: "nav_admin", items: [{ href: "/app/admin", label: "nav_users_audit", icon: ScrollText, roles: ["admin"] }] },
];

const roleKey: Record<Role, DictKey> = { admin: "role_admin", agent: "role_agent", owner: "role_owner", tenant: "role_tenant" };

function NotificationBell() {
  const { t, locale } = useLocale();
  const { notifications, unread, markAllRead, connected } = useLive();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className="relative grid size-9 place-items-center rounded-xl text-muted transition hover:bg-surface-2 hover:text-ink" aria-label={t("notifications")}>
        <Bell className="size-[18px]" />
        {unread > 0 && <span className="absolute -end-0.5 -top-0.5 grid min-w-[18px] place-items-center rounded-full bg-rose-500 px-1 text-[10px] font-bold text-white">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="absolute end-0 top-11 z-50 w-[360px] max-w-[calc(100vw-2rem)] animate-pop overflow-hidden rounded-2xl border border-line bg-surface shadow-lift">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <div className="flex items-center gap-2">
              <p className="font-semibold">{t("notifications")}</p>
              <span className={cn("flex items-center gap-1 text-[11px]", connected ? "text-emerald-600" : "text-muted")}>
                <span className={cn("size-1.5 rounded-full", connected ? "animate-pulse bg-emerald-500" : "bg-muted")} />{connected ? t("live") : t("offline")}
              </span>
            </div>
            {unread > 0 && <button onClick={() => void markAllRead()} className="flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline dark:text-brand-300"><CheckCheck className="size-3.5" />{t("mark_all_read")}</button>}
          </div>
          <ul className="max-h-[420px] divide-y divide-line overflow-y-auto">
            {notifications.length === 0 && <li className="p-6 text-center text-sm text-muted">{t("no_notifications")}</li>}
            {notifications.map((n) => (
              <li key={n.id}>
                <Link href={n.link ?? "/app"} onClick={() => setOpen(false)} className={cn("flex gap-3 px-4 py-3 transition hover:bg-surface-2", !n.read && "bg-brand-50/50 dark:bg-brand-500/5")}>
                  <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", n.read ? "bg-transparent" : "bg-brand-500")} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{n.title}</p>
                    {n.body && <p className="truncate text-xs text-muted">{n.body}</p>}
                    <p className="mt-0.5 text-[11px] text-muted">{ago(n.created_at, locale)}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, ready, logout } = useAuth();
  const { t } = useLocale();
  const pathname = usePagePath();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (ready && !user) router.replace("/login");
  }, [ready, user, router]);
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  if (!ready || !user) return <div className="grid min-h-screen place-items-center"><Logo className="animate-pulse" /></div>;
  const manager = user.role !== "tenant";

  const sidebar = (
    <aside className="flex h-full flex-col gap-6 p-5">
      <Link href="/app"><Logo label={t("brand")} /></Link>
      <nav className="flex-1 space-y-6 overflow-y-auto scrollbar-none">
        {NAV.map((group) => {
          const items = group.items.filter((i) => i.roles.includes(user.role));
          if (!items.length) return null;
          return (
            <div key={group.section}>
              <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-muted/80">{t(group.section)}</p>
              <ul className="space-y-1">
                {items.map(({ href, label, icon: Icon }) => {
                  const active = href === "/app" ? pathname === "/app" : pathname.startsWith(href);
                  return (
                    <li key={href}>
                      <Link href={href} className={cn("group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
                        active ? "bg-brand-600 text-white shadow-glow" : "text-muted hover:bg-surface-2 hover:text-ink")}>
                        <Icon className={cn("size-[18px]", active ? "text-white" : "text-muted group-hover:text-brand-500")} />{t(label)}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="rounded-2xl bg-gradient-to-br from-brand-700 to-brand-950 p-4 text-white">
        <Sparkles className="size-5 text-gold-300" />
        <p className="mt-2 text-sm font-semibold">{t("ai_copilot")}</p>
        <p className="mt-1 text-xs leading-relaxed text-white/70">{t(manager ? "ai_copilot_mgr" : "ai_copilot_tenant")}</p>
      </div>
      <div className="flex items-center gap-3 rounded-2xl border border-line p-3">
        <Avatar name={user.name} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{user.name}</p>
          <p className="flex items-center gap-1 truncate text-xs text-muted"><ShieldCheck className="size-3" />{t(roleKey[user.role])}</p>
        </div>
        <button onClick={logout} className="grid size-8 place-items-center rounded-lg text-muted hover:bg-surface-2 hover:text-rose-500" aria-label={t("nav_logout")} title={t("nav_logout")}>
          <LogOut className="size-4 rtl:rotate-180" />
        </button>
      </div>
    </aside>
  );

  return (
    <div className="min-h-screen">
      <div className="fixed inset-y-0 start-0 z-30 hidden w-72 border-e border-line bg-surface lg:block">{sidebar}</div>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-950/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 start-0 w-72 animate-fade-up bg-surface">
            <button className="absolute end-3 top-5 grid size-9 place-items-center rounded-xl text-muted" onClick={() => setOpen(false)} aria-label={t("close")}><X className="size-5" /></button>
            {sidebar}
          </div>
        </div>
      )}
      <div className="lg:ps-72">
        <header className="glass sticky top-0 z-20 border-b border-line">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-8">
            <button className="grid size-9 place-items-center rounded-xl text-muted hover:bg-surface-2 lg:hidden" onClick={() => setOpen(true)} aria-label="Menu"><Menu className="size-5" /></button>
            <form className="relative max-w-md flex-1" onSubmit={(e) => {
              e.preventDefault();
              router.push(manager ? `/app/listings?q=${encodeURIComponent(query)}` : `/search?q=${encodeURIComponent(query)}`);
            }}>
              <Search className="pointer-events-none absolute start-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
              <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t(manager ? "app_search_mgr" : "app_search_tenant")}
                className="h-10 w-full rounded-xl border border-line bg-surface-2/60 ps-10 pe-3 text-sm outline-none transition focus:border-brand-400 focus:bg-surface focus:ring-4 focus:ring-brand-500/15" />
            </form>
            <div className="ms-auto flex items-center gap-1">
              <Link href="/" className="hidden h-9 items-center gap-1.5 rounded-xl px-2.5 text-sm font-medium text-muted transition hover:bg-surface-2 hover:text-ink md:flex"><Home className="size-4" />{t("public_site")}<ExternalLink className="size-3" /></Link>
              <NotificationBell />
              <TopControls compact />
            </div>
          </div>
        </header>
        <main className="mx-auto max-w-[1440px] animate-fade-up px-4 py-8 sm:px-8">{children}</main>
      </div>
    </div>
  );
}

