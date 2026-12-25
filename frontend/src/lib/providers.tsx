"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { api, tokenStore } from "./api";
import { goTo, openSocket } from "./demo";
import { dictionaries, type DictKey, type Locale } from "./i18n-dict";
import type { Notification, User } from "./types";

interface LocaleCtx { locale: Locale; dir: "rtl" | "ltr"; t: (key: DictKey) => string; toggle: () => void }
interface ThemeCtx { dark: boolean; toggle: () => void }
interface AuthCtx {
  user: User | null; ready: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (name: string, email: string, password: string) => Promise<User>;
  logout: () => void;
}
export interface Toast { id: number; title: string; body?: string; tone: "brand" | "green" | "red"; link?: string | null }
interface LiveCtx {
  connected: boolean; notifications: Notification[]; unread: number; toasts: Toast[];
  markAllRead: () => Promise<void>; refresh: () => Promise<void>;
  toast: (t: Omit<Toast, "id">) => void; dismiss: (id: number) => void;
}

const LocaleContext = createContext<LocaleCtx | null>(null);
const ThemeContext = createContext<ThemeCtx | null>(null);
const AuthContext = createContext<AuthCtx | null>(null);
const LiveContext = createContext<LiveCtx | null>(null);

export function Providers({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<Locale>("en");
  const [dark, setDark] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem("manzil.locale") as Locale | null;
    setLocale(saved ?? (navigator.language.startsWith("ar") ? "ar" : "en"));
    const theme = window.localStorage.getItem("manzil.theme");
    setDark(theme ? theme === "dark" : window.matchMedia("(prefers-color-scheme: dark)").matches);
    if (tokenStore.get()) {
      api<User>("/api/auth/me").then(setUser).catch(() => tokenStore.clear()).finally(() => setReady(true));
    } else {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = locale === "ar" ? "rtl" : "ltr";
  }, [locale]);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  const toggleLocale = useCallback(() => {
    setLocale((current) => {
      const next = current === "ar" ? "en" : "ar";
      window.localStorage.setItem("manzil.locale", next);
      return next;
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setDark((current) => {
      window.localStorage.setItem("manzil.theme", current ? "light" : "dark");
      return !current;
    });
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const data = await api<{ access_token: string; user: User }>("/api/auth/login", { method: "POST", json: { email, password } });
    tokenStore.set(data.access_token);
    setUser(data.user);
    return data.user;
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    const data = await api<{ access_token: string; user: User }>("/api/auth/register", { method: "POST", json: { name, email, password } });
    tokenStore.set(data.access_token);
    setUser(data.user);
    return data.user;
  }, []);

  const logout = useCallback(() => {
    tokenStore.clear();
    setUser(null);
    goTo("/login");
  }, []);

  const localeValue = useMemo<LocaleCtx>(() => ({
    locale, dir: locale === "ar" ? "rtl" : "ltr", t: (key) => dictionaries[locale][key] ?? key, toggle: toggleLocale,
  }), [locale, toggleLocale]);

  return (
    <LocaleContext.Provider value={localeValue}>
      <ThemeContext.Provider value={{ dark, toggle: toggleTheme }}>
        <AuthContext.Provider value={{ user, ready, login, register, logout }}>
          <LiveProvider user={user}>{children}</LiveProvider>
        </AuthContext.Provider>
      </ThemeContext.Provider>
    </LocaleContext.Provider>
  );
}

/** Keeps a WebSocket open while signed in: new notifications arrive instantly and pop a toast. */
function LiveProvider({ user, children }: { user: User | null; children: React.ReactNode }) {
  const [connected, setConnected] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((list) => list.filter((t) => t.id !== id)), []);
  const toast = useCallback((t: Omit<Toast, "id">) => {
    const id = nextId.current++;
    setToasts((list) => [...list.slice(-3), { ...t, id }]);
    setTimeout(() => dismiss(id), 6000);
  }, [dismiss]);

  const refresh = useCallback(async () => {
    if (!tokenStore.get()) return;
    const data = await api<{ items: Notification[]; unread: number }>("/api/notifications");
    setNotifications(data.items);
    setUnread(data.unread);
  }, []);

  const markAllRead = useCallback(async () => {
    await api("/api/notifications/read", { method: "POST" });
    setNotifications((list) => list.map((n) => ({ ...n, read: true })));
    setUnread(0);
  }, []);

  useEffect(() => {
    if (!user) {
      setNotifications([]);
      setUnread(0);
      return;
    }
    void refresh().catch(() => undefined);
    let socket: WebSocket | null = null;
    let closed = false;
    let retry = 0;
    let ping: ReturnType<typeof setInterval> | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      const token = tokenStore.get();
      if (!token || closed) return;
      socket = openSocket(`/api/ws?token=${encodeURIComponent(token)}`);
      socket.onopen = () => {
        retry = 0;
        setConnected(true);
        ping = setInterval(() => socket?.readyState === WebSocket.OPEN && socket.send("ping"), 25_000);
      };
      socket.onmessage = (event) => {
        const msg = JSON.parse(event.data) as { type: string; notification?: Notification };
        if (msg.type === "notification" && msg.notification) {
          const n = msg.notification;
          setNotifications((list) => [n, ...list].slice(0, 30));
          setUnread((u) => u + 1);
          toast({ title: n.title, body: n.body, link: n.link, tone: n.kind === "maintenance" && n.title.startsWith("URGENT") ? "red" : n.kind === "payment" ? "green" : "brand" });
        }
      };
      socket.onclose = () => {
        setConnected(false);
        if (ping) clearInterval(ping);
        if (!closed) timer = setTimeout(open, Math.min(30_000, 1000 * 2 ** retry++));
      };
    };
    open();
    return () => {
      closed = true;
      if (ping) clearInterval(ping);
      if (timer) clearTimeout(timer);
      socket?.close();
    };
  }, [user, refresh, toast]);

  return (
    <LiveContext.Provider value={{ connected, notifications, unread, toasts, markAllRead, refresh, toast, dismiss }}>
      {children}
    </LiveContext.Provider>
  );
}

function use<T>(ctx: React.Context<T | null>, name: string): T {
  const value = useContext(ctx);
  if (!value) throw new Error(`${name} must be used inside <Providers>`);
  return value;
}

export const useLocale = () => use(LocaleContext, "useLocale");
export const useTheme = () => use(ThemeContext, "useTheme");
export const useAuth = () => use(AuthContext, "useAuth");
export const useLive = () => use(LiveContext, "useLive");
