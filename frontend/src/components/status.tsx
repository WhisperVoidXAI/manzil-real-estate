"use client";

import { Flame, Snowflake, Sun } from "lucide-react";
import type { DictKey } from "@/lib/i18n-dict";
import { useLocale } from "@/lib/providers";
import type { Installment, Lead, MStatus, Priority, Risk } from "@/lib/types";
import { Badge, type Tone } from "./ui";

const priorityTone: Record<Priority, Tone> = { urgent: "red", high: "amber", normal: "sky", low: "gray" };
const mstatusTone: Record<MStatus, Tone> = { open: "red", assigned: "violet", in_progress: "amber", resolved: "green" };
const instTone: Record<Installment["state"], Tone> = { paid: "green", partial: "amber", overdue: "red", due: "brand", upcoming: "gray" };
const riskTone: Record<Risk["band"], Tone> = { low: "green", medium: "amber", high: "red" };

export function PriorityBadge({ value }: { value: Priority }) {
  const { t } = useLocale();
  return <Badge tone={priorityTone[value]}>{t(`priority_${value}` as DictKey)}</Badge>;
}

export function MStatusBadge({ value }: { value: MStatus }) {
  const { t } = useLocale();
  return <Badge tone={mstatusTone[value]}>{t(`mstatus_${value}` as DictKey)}</Badge>;
}

export function InstallmentBadge({ value }: { value: Installment["state"] }) {
  const { t } = useLocale();
  return <Badge tone={instTone[value]}>{t(`inst_${value}` as DictKey)}</Badge>;
}

export function RiskBadge({ risk }: { risk: Risk }) {
  const { t } = useLocale();
  return <Badge tone={riskTone[risk.band]}>{t(`risk_${risk.band}` as DictKey)} · {risk.score}</Badge>;
}

export function LeadHeat({ lead }: { lead: Pick<Lead, "band" | "score"> }) {
  const { t } = useLocale();
  const Icon = lead.band === "hot" ? Flame : lead.band === "warm" ? Sun : Snowflake;
  const tone: Tone = lead.band === "hot" ? "red" : lead.band === "warm" ? "amber" : "sky";
  return <Badge tone={tone}><Icon className="size-3" />{t(`band_${lead.band}` as DictKey)} {lead.score}</Badge>;
}
