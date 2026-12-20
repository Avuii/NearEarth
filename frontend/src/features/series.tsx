import { useEffect, useId, useState } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "../components/ui/card";
import { panelClass } from "./shared";

export function Series({ title, unit, rows, value = "value", bars = false, comparison }: {
  title: string; unit?: string; rows: Array<Record<string, number | string | null>>; value?: string; bars?: boolean;
  comparison?: { key: string; name: string };
}) {
  const gradient = "series-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(preference.matches);
    preference.addEventListener("change", update);
    return () => preference.removeEventListener("change", update);
  }, []);
  if (!rows.length || rows.every(row => row[value] == null)) return null;
  const timed = !bars && rows.every(row => typeof row.time === "number");
  const animate = !reducedMotion && rows.length <= 500;
  const timeLabel = (time: number) => new Date(time).toISOString().slice(5, 16).replace("T", " ");
  const formatValue = (number: number) => Intl.NumberFormat(undefined, { maximumSignificantDigits: 6 }).format(number);
  const axes = <>
    <CartesianGrid stroke="rgba(148,163,184,0.17)" strokeDasharray="3 6" vertical={false} />
    {timed ? <XAxis dataKey="time" type="number" domain={["dataMin", "dataMax"]} scale="time"
      tickFormatter={timeLabel} fontSize={11} stroke="var(--muted-foreground)" minTickGap={24} tickLine={false} axisLine={false} />
      : <XAxis dataKey="label" fontSize={11} stroke="var(--muted-foreground)" minTickGap={24} tickLine={false} axisLine={false} />}
    <YAxis fontSize={11} width={48} stroke="var(--muted-foreground)" tickLine={false} axisLine={false}
      tickFormatter={formatValue} />
    <Tooltip labelFormatter={timed ? label => timeLabel(Number(label)) + " UTC" : undefined}
      formatter={value => typeof value === "number" ? formatValue(value) + (unit ? " " + unit : "") : value}
      cursor={bars ? { fill: "rgba(103,232,249,0.07)" } : { stroke: "#67e8f9", strokeDasharray: "4 5", strokeOpacity: 0.6 }}
      labelStyle={{ color: "#e2e8f0", marginBottom: 4 }} itemStyle={{ color: "#67e8f9" }}
      contentStyle={{ background: "#07101e", borderColor: "#20475a", borderRadius: 12, boxShadow: "0 8px 26px #0008" }} />
  </>;
  const definitions = <defs>
    <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
      <stop offset="0%" stopColor={bars ? "#67e8f9" : "#38bdf8"} stopOpacity={bars ? 0.96 : 0.35} />
      <stop offset="100%" stopColor="#2563eb" stopOpacity={bars ? 0.48 : 0.02} />
    </linearGradient>
  </defs>;
  return <Card className={panelClass + " space-chart"}>
    <h2 className="flex flex-wrap items-baseline gap-2 text-base font-semibold tracking-tight">{title}
      {unit && <span className="font-mono text-xs font-normal text-cyan-200/75">{unit}</span>}</h2>
    <div className="space-chart-plot h-60 w-full min-w-0 sm:h-64" role="img" aria-label={title}>
      <ResponsiveContainer minWidth={1}>
        {bars
          ? <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 5, left: 0 }}>
            {definitions}{axes}<Bar dataKey={value} name={title} fill={`url(#${gradient})`} radius={[5, 5, 0, 0]}
              maxBarSize={44} activeBar={{ fill: "#a5f3fc", stroke: "#67e8f9", strokeWidth: 1 }}
              isAnimationActive={animate} animationDuration={850} animationEasing="ease-out" />
          </BarChart>
          : <AreaChart data={rows} margin={{ top: 8, right: 12, bottom: 5, left: 0 }}>
            {definitions}{axes}<Area dataKey={value} name={title} type="linear" baseValue="dataMin"
              stroke="#67e8f9" strokeWidth={2.2} fill={`url(#${gradient})`} dot={false}
              activeDot={{ r: 5, stroke: "#67e8f9", strokeWidth: 2, fill: "#07101e" }}
              isAnimationActive={animate} animationDuration={900} animationEasing="ease-out" />
            {comparison && <Area dataKey={comparison.key} name={comparison.name} type="linear" baseValue="dataMin"
              stroke="#94a3b8" strokeWidth={1.5} strokeDasharray="5 5" fill="transparent" dot={false} isAnimationActive={false} />}
          </AreaChart>}
      </ResponsiveContainer>
    </div>
    {comparison && <p className="flex items-center gap-2 text-xs text-muted-foreground"><span className="w-6 border-t border-dashed border-slate-400" />{comparison.name}</p>}
  </Card>;
}
