"use client";

import { useState } from "react";
import { ScrollText, UserPlus, Users } from "lucide-react";
import { Avatar, Badge, Button, Card, CardHeader, ErrorState, Field, Input, Modal, PageHeader, Segmented, Select, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import type { DictKey } from "@/lib/i18n-dict";
import { useAuth, useLive, useLocale } from "@/lib/providers";
import type { Role, User } from "@/lib/types";
import { useApi } from "@/lib/use-api";
import { ago, day } from "@/lib/utils";

interface Audit { id: number; user_name: string | null; action: string; entity: string; entity_id: number; detail: string | null; created_at: string }
const ROLES: Role[] = ["admin", "agent", "owner", "tenant"];
const roleTone = { admin: "red", agent: "brand", owner: "amber", tenant: "gray" } as const;

export default function Admin() {
  const { t, locale } = useLocale();
  const { user: me } = useAuth();
  const { toast } = useLive();
  const [role, setRole] = useState<"" | Role>("");
  const [tab, setTab] = useState<"users" | "audit">("users");
  const users = useApi<User[]>(`/api/admin/users${role ? `?role=${role}` : ""}`);
  const audit = useApi<Audit[]>(tab === "audit" ? "/api/admin/audit?limit=200" : null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", email: "", password: "", role: "agent" as Role });
  const [busy, setBusy] = useState(false);

  const toggle = async (u: User) => {
    try {
      const updated = await api<User>(`/api/admin/users/${u.id}`, { method: "PATCH", json: { active: !u.active } });
      users.setData((list) => (list ?? []).map((x) => (x.id === u.id ? updated : x)));
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "Error", tone: "red" });
    }
  };
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const u = await api<User>("/api/admin/users", { method: "POST", json: form });
      users.setData((list) => [u, ...(list ?? [])]);
      setCreating(false);
      setForm({ name: "", email: "", password: "", role: "agent" });
      toast({ title: t("user_created"), body: u.email, tone: "green" });
    } catch (err) {
      toast({ title: err instanceof Error ? err.message : "Error", tone: "red" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("nav_users_audit")} subtitle={t("admin_sub")}
        action={<div className="flex gap-2"><Segmented value={tab} onChange={setTab} options={[{ value: "users", label: t("users") }, { value: "audit", label: t("audit_log") }]} />{tab === "users" && <Button onClick={() => setCreating(true)}><UserPlus className="size-4" />{t("add_user")}</Button>}</div>} />
      {tab === "users" ? (
        <Card className="overflow-hidden">
          <CardHeader title={t("users")} icon={<Users className="size-5" />} action={<Segmented value={role} onChange={setRole} options={[{ value: "", label: t("all") }, ...ROLES.map((r) => ({ value: r, label: t(`role_${r}` as DictKey) }))]} />} />
          {users.error && <div className="p-6"><ErrorState title={t("error_title")} message={users.error} onRetry={users.reload} retry={t("retry")} /></div>}
          {!users.data ? <Skeleton className="m-6 h-72" /> : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <tbody className="divide-y divide-line">
                  {users.data.map((u) => (
                    <tr key={u.id} className="transition hover:bg-surface-2/50">
                      <td className="px-6 py-3"><div className="flex items-center gap-3"><Avatar name={u.name} size="sm" /><div><p className="font-medium">{u.name}</p><p className="text-xs text-muted">{u.email}</p></div></div></td>
                      <td className="px-6 py-3"><Badge tone={roleTone[u.role]}>{t(`role_${u.role}` as DictKey)}</Badge></td>
                      <td className="px-6 py-3 text-muted">{t("joined")} {day(u.created_at, locale)}</td>
                      <td className="px-6 py-3"><Badge tone={u.active ? "green" : "gray"}>{u.active ? t("active") : t("disabled")}</Badge></td>
                      <td className="px-6 py-3 text-end">{u.id !== me?.id && <Button size="sm" variant="ghost" onClick={() => void toggle(u)}>{u.active ? t("disable") : t("enable")}</Button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : (
        <Card>
          <CardHeader title={t("audit_log")} subtitle={t("audit_sub")} icon={<ScrollText className="size-5" />} />
          {!audit.data ? <Skeleton className="m-6 h-72" /> : (
            <ul className="divide-y divide-line">
              {audit.data.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-6 py-3 text-sm">
                  <span className="font-medium">{a.user_name ?? t("system")}</span>
                  <Badge tone="gray">{a.action}</Badge>
                  <span className="text-muted">{t(`ent_${a.entity}` as DictKey)} #{a.entity_id}</span>
                  {a.detail && <span className="font-mono text-xs text-muted">{a.detail}</span>}
                  <span className="ms-auto text-xs text-muted">{ago(a.created_at, locale)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      <Modal open={creating} onClose={() => setCreating(false)} title={t("add_user")}>
        <form onSubmit={create} className="space-y-4">
          <Field label={t("full_name")}><Input required minLength={2} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label={t("email")}><Input type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
          <Field label={t("password")} hint={t("password_hint")}><Input type="password" required minLength={8} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} /></Field>
          <Field label={t("role")}>
            <Select className="h-11 w-full" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value as Role })}>
              {ROLES.map((r) => <option key={r} value={r}>{t(`role_${r}` as DictKey)}</option>)}
            </Select>
          </Field>
          <Button type="submit" loading={busy} className="w-full"><UserPlus className="size-4" />{t("add_user")}</Button>
        </form>
      </Modal>
    </div>
  );
}
