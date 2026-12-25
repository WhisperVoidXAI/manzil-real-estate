"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { RotateCcw, X } from "lucide-react";
import { Mark } from "@/components/logo";
import { DEMO, demoState, resetDemo } from "@/lib/demo";
import { useLocale } from "@/lib/providers";

const TEXT = {
  en: {
    loading: "Starting the demo…", first: "The first visit downloads about 17 MB. After that it opens faster.",
    failed: "The demo could not start", hint: "It needs a recent browser and an internet connection.", retry: "Try again",
    badge: "Live demo", about: "The whole system, server included, runs in your browser. Homes, people and payments are made up, and your changes stay on this device.", reset: "Start over", close: "Close",
  },
  ar: {
    loading: "جارٍ تشغيل النسخة التجريبية…", first: "أول زيارة تُنزّل نحو 17 ميغابايت، وبعدها تفتح أسرع.",
    failed: "تعذّر تشغيل النسخة التجريبية", hint: "تحتاج إلى متصفح حديث واتصال بالإنترنت.", retry: "حاول مرة أخرى",
    badge: "نسخة تجريبية", about: "النظام كاملًا، ومعه الخادم، يعمل داخل متصفحك. العقارات والأشخاص والدفعات خيالية، وتغييراتك تبقى على جهازك.", reset: "البدء من جديد", close: "إغلاق",
  },
};

function Demo() {
  const { locale } = useLocale();
  const router = useRouter();
  const { part, ready, error } = useSyncExternalStore(demoState.subscribe, demoState.get, demoState.get);
  const [open, setOpen] = useState(false);
  const t = TEXT[locale === "ar" ? "ar" : "en"];

  useEffect(() => {
    const go = (e: Event) => router.push((e as CustomEvent<string>).detail);
    window.addEventListener("demo:go", go);
    return () => window.removeEventListener("demo:go", go);
  }, [router]);

  if (!ready) {
    return (
      <div role="status" className="fixed inset-0 z-[2000] grid place-items-center bg-[var(--bg)] p-6 text-center text-ink">
        <div className="w-full max-w-sm">
          <Mark className="mx-auto size-16" />
          <p className="mt-6 text-lg font-bold">{error ? t.failed : t.loading}</p>
          {error ? (
            <>
              <p className="mt-2 text-sm text-muted">{t.hint}</p>
              <button onClick={() => window.location.reload()} className="mt-5 rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white">{t.retry}</button>
            </>
          ) : (
            <>
              <div className="mt-5 h-2 overflow-hidden rounded-full bg-brand-500/15">
                <div className="h-full rounded-full bg-brand-600 transition-[width] duration-700" style={{ width: `${Math.max(4, part * 100)}%` }} />
              </div>
              <p className="mt-4 text-sm text-muted">{t.first}</p>
            </>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="fixed bottom-3 left-1/2 z-[1500] -translate-x-1/2 text-sm print:hidden">
      {open ? (
        <div className="w-72 rounded-2xl border border-line bg-surface p-4 text-ink shadow-xl">
          <div className="flex items-center justify-between font-bold">{t.badge}<button aria-label={t.close} onClick={() => setOpen(false)}><X className="size-4" /></button></div>
          <p className="mt-2 leading-relaxed text-muted">{t.about}</p>
          <button onClick={() => void resetDemo()} className="mt-3 flex items-center gap-2 font-semibold text-brand-600"><RotateCcw className="size-4" />{t.reset}</button>
        </div>
      ) : (
        <button onClick={() => setOpen(true)} className="flex items-center gap-2 rounded-full border border-line bg-surface px-3.5 py-2 font-semibold text-ink shadow-lg">
          <span className="size-2 rounded-full bg-emerald-500" />{t.badge}
        </button>
      )}
    </div>
  );
}

export const DemoGate = () => (DEMO ? <Demo /> : null);
