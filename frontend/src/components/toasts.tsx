"use client";

import Link from "next/link";
import { Bell, CheckCircle2, Siren, X } from "lucide-react";
import { useLive } from "@/lib/providers";
import { cn } from "@/lib/utils";

export function Toasts() {
  const { toasts, dismiss } = useLive();
  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none fixed bottom-5 end-5 z-[60] flex w-[min(380px,calc(100vw-2.5rem))] flex-col gap-3" aria-live="polite">
      {toasts.map((t) => {
        const Icon = t.tone === "red" ? Siren : t.tone === "green" ? CheckCircle2 : Bell;
        const body = (
          <>
            <div className={cn("grid size-9 shrink-0 place-items-center rounded-xl text-white",
              t.tone === "red" ? "bg-rose-500" : t.tone === "green" ? "bg-emerald-500" : "bg-brand-600")}><Icon className="size-4" /></div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{t.title}</p>
              {t.body && <p className="mt-0.5 truncate text-xs text-muted">{t.body}</p>}
            </div>
          </>
        );
        return (
          <div key={t.id} className="pointer-events-auto flex animate-pop items-center gap-3 rounded-2xl border border-line bg-surface p-3 pe-2 shadow-lift">
            {t.link ? <Link href={t.link} onClick={() => dismiss(t.id)} className="flex min-w-0 flex-1 items-center gap-3">{body}</Link> : <div className="flex min-w-0 flex-1 items-center gap-3">{body}</div>}
            <button onClick={() => dismiss(t.id)} className="grid size-7 place-items-center rounded-lg text-muted hover:bg-surface-2" aria-label="Dismiss"><X className="size-3.5" /></button>
          </div>
        );
      })}
    </div>
  );
}
