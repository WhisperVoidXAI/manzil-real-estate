"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Building2, KeyRound, LogIn, ShieldCheck, UserRound, Users } from "lucide-react";
import { TopControls } from "@/components/controls";
import { Logo } from "@/components/logo";
import { Photo } from "@/components/property";
import { Button, Field, Input, Segmented } from "@/components/ui";
import { useAuth, useLocale } from "@/lib/providers";
import type { DictKey } from "@/lib/i18n-dict";

const DEMO: { email: string; role: DictKey; icon: React.ElementType }[] = [
  { email: "admin@manzil.dev", role: "role_admin", icon: ShieldCheck },
  { email: "agent@manzil.dev", role: "role_agent", icon: Users },
  { email: "owner@manzil.dev", role: "role_owner", icon: Building2 },
  { email: "tenant@manzil.dev", role: "role_tenant", icon: KeyRound },
];
const DEMO_PASSWORD = "manzil12345";

export default function LoginPage() {
  const { t } = useLocale();
  const { login, register, user, ready } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (ready && user) router.replace("/app");
  }, [ready, user, router]);

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setLoading(key);
    setError(null);
    try {
      await fn();
      router.push("/app");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setLoading(null);
    }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden lg:block">
        <Photo src="https://images.unsplash.com/photo-1600596542815-ffad4c1539a9?auto=format&fit=crop&w=1600&q=70" alt="" className="absolute inset-0 h-full w-full" />
        <div className="absolute inset-0 bg-gradient-to-t from-brand-950 via-brand-950/60 to-brand-950/10" />
        <div className="relative flex h-full flex-col justify-between p-10 text-white">
          <Link href="/"><Logo label={t("brand")} light /></Link>
          <div>
            <h2 className="max-w-md font-display text-4xl font-bold leading-tight">{t("login_side_title")}</h2>
            <ul className="mt-6 space-y-3 text-white/80">
              {(["login_f1", "login_f2", "login_f3"] as DictKey[]).map((k) => <li key={k} className="flex items-center gap-2"><ShieldCheck className="size-4 text-gold-300" />{t(k)}</li>)}
            </ul>
          </div>
        </div>
      </div>

      <div className="flex flex-col p-6 sm:p-10">
        <div className="flex items-center justify-between">
          <Link href="/" className="lg:invisible"><Logo label={t("brand")} /></Link>
          <TopControls />
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-10">
          <h1 className="font-display text-3xl font-bold">{mode === "login" ? t("welcome_back") : t("create_account")}</h1>
          <p className="mt-2 text-muted">{mode === "login" ? t("login_sub") : t("register_sub")}</p>
          <Segmented className="mt-6" value={mode} onChange={(m) => { setMode(m); setError(null); }}
            options={[{ value: "login", label: t("sign_in") }, { value: "register", label: t("create_account") }]} />
          <form className="mt-6 space-y-4" onSubmit={(e) => {
            e.preventDefault();
            void run("form", () => (mode === "login" ? login(form.email, form.password) : register(form.name, form.email, form.password)));
          }}>
            {mode === "register" && <Field label={t("full_name")}><Input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>}
            <Field label={t("email")}><Input type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
            <Field label={t("password")} hint={mode === "register" ? t("password_hint") : undefined}>
              <Input type="password" required minLength={mode === "register" ? 8 : 1} autoComplete={mode === "login" ? "current-password" : "new-password"} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
            </Field>
            {error && <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">{error}</p>}
            <Button type="submit" size="lg" className="w-full" loading={loading === "form"}>
              {mode === "login" ? <LogIn className="size-5 rtl:rotate-180" /> : <UserRound className="size-5" />}{mode === "login" ? t("sign_in") : t("create_account")}
            </Button>
          </form>

          <div className="mt-8">
            <p className="mb-3 text-center text-xs font-semibold uppercase tracking-wider text-muted">{t("demo_accounts")}</p>
            <div className="grid grid-cols-2 gap-2">
              {DEMO.map((d) => (
                <button key={d.email} disabled={loading !== null} onClick={() => run(d.email, () => login(d.email, DEMO_PASSWORD))}
                  className="group flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-start transition hover:border-brand-300 hover:shadow-soft disabled:opacity-60">
                  <div className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-600 dark:bg-brand-500/15 dark:text-brand-300"><d.icon className="size-4" /></div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">{t(d.role)}</p>
                    <p className="truncate text-[11px] text-muted">{d.email}</p>
                  </div>
                  <ArrowRight className="size-4 text-muted opacity-0 transition group-hover:opacity-100 rtl:rotate-180" />
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
