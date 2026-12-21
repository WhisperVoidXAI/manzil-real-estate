"use client";

import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useLocale } from "@/lib/providers";
import { day, money, num } from "@/lib/utils";

const tooltipStyle = { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 };
const axis = { fontSize: 11, fill: "var(--muted)" };

export function CollectionsChart({ data }: { data: { month: string; billed: number; collected: number }[] }) {
  const { t, locale } = useLocale();
  return (
    <ResponsiveContainer>
      <BarChart data={data} barGap={2} margin={{ top: 10, left: 0, right: 8 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
        <XAxis dataKey="month" tickFormatter={(m: string) => day(`${m}-01`, locale, { month: "short" })} tick={axis} axisLine={false} tickLine={false} reversed={locale === "ar"} />
        <YAxis tickFormatter={(v: number) => num(v / 1000, locale) + "k"} tick={axis} axisLine={false} tickLine={false} width={40} orientation={locale === "ar" ? "right" : "left"} />
        <Tooltip formatter={(v: number) => money(v, locale)} labelFormatter={(m: string) => day(`${m}-01`, locale, { month: "long", year: "numeric" })} contentStyle={tooltipStyle} cursor={{ fill: "var(--surface-2)" }} />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="billed" name={t("billed")} fill="#bfd3fe" radius={[6, 6, 0, 0]} />
        <Bar dataKey="collected" name={t("collected")} fill="#2547ea" radius={[6, 6, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

const AGING_COLORS = ["#fbbf24", "#f97316", "#ef4444", "#9f1239"];
export function AgingDonut({ data }: { data: { name: string; value: number }[] }) {
  const { locale } = useLocale();
  const total = data.reduce((a, d) => a + d.value, 0);
  return (
    <div className="relative h-full">
      <ResponsiveContainer>
        <PieChart>
          <Pie data={total ? data : [{ name: "—", value: 1 }]} dataKey="value" innerRadius="62%" outerRadius="88%" paddingAngle={total ? 3 : 0} stroke="none">
            {(total ? data : [{ name: "—", value: 1 }]).map((_, i) => <Cell key={i} fill={total ? AGING_COLORS[i] : "var(--surface-2)"} />)}
          </Pie>
          {total > 0 && <Tooltip formatter={(v: number) => money(v, locale)} contentStyle={tooltipStyle} />}
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
        <div><p className="text-lg font-bold">{money(total, locale, { compact: true })}</p></div>
      </div>
    </div>
  );
}
export { AGING_COLORS };

export function OccupancyBars({ data, label }: { data: { name: string; leased: number; vacant: number }[]; label: { leased: string; vacant: string } }) {
  const { locale } = useLocale();
  return (
    <ResponsiveContainer>
      <BarChart data={data} layout="vertical" margin={{ left: 0, right: 8 }}>
        <XAxis type="number" hide reversed={locale === "ar"} />
        <YAxis type="category" dataKey="name" tick={axis} axisLine={false} tickLine={false} width={96} orientation={locale === "ar" ? "right" : "left"} />
        <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "var(--surface-2)" }} />
        <Bar dataKey="leased" name={label.leased} stackId="a" fill="#2547ea" radius={[4, 0, 0, 4]} />
        <Bar dataKey="vacant" name={label.vacant} stackId="a" fill="#e9bf5c" radius={[0, 4, 4, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}
