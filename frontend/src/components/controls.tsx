"use client";

import { Languages, Moon, Sun } from "lucide-react";
import { useLocale, useTheme } from "@/lib/providers";
import { cn } from "@/lib/utils";

export function TopControls({ compact, light }: { compact?: boolean; light?: boolean }) {
  const { t, toggle } = useLocale();
  const { dark, toggle: toggleTheme } = useTheme();
  const tone = light ? "text-white/80 hover:bg-white/10 hover:text-white" : "text-muted hover:bg-surface-2 hover:text-ink";
  return (
    <div className="flex items-center gap-1">
      <button onClick={toggle} className={cn("flex h-9 items-center gap-1.5 rounded-xl px-2.5 text-sm font-medium transition", tone)} aria-label="Language">
        <Languages className="size-4" />{!compact && <span>{t("switch_lang")}</span>}
      </button>
      <button onClick={toggleTheme} className={cn("grid size-9 place-items-center rounded-xl transition", tone)} aria-label={t("theme")}>
        {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </button>
    </div>
  );
}
