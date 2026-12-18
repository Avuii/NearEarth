import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Card } from "../components/ui/card";
import { panelClass } from "./shared";

export function Series({ title, unit, rows, value = "value", bars = false }: {
  title: string; unit?: string; rows: Array<Record<string, number | string | null>>; value?: string; bars?: boolean;
}) {
  if (!rows.length || rows.every(row => row[value] == null)) return null;
  const timed = !bars && rows.every(row => typeof row.time === "number");
  const timeLabel = (time: number) => new Date(time).toISOString().slice(5, 16).replace("T", " ");
  const axes = <>
    <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false} />
    {timed ? <XAxis dataKey="time" type="number" domain={["dataMin", "dataMax"]} scale="time"
      tickFormatter={timeLabel} fontSize={10} stroke="var(--muted-foreground)" minTickGap={23} />
      : <XAxis dataKey="label" fontSize={10} stroke="var(--muted-foreground)" minTickGap={23} />}
    <YAxis fontSize={11} width={43} stroke="var(--muted-foreground)" />
    <Tooltip labelFormatter={timed ? label => timeLabel(Number(label)) + " UTC" : undefined}
      labelStyle={{ color: "#fff" }} itemStyle={{ color: "#67e8f9" }}
      contentStyle={{ background: "#0f172a", borderColor: "#334155" }} />
  </>;
  return <Card className={panelClass}>
    <h2 className="text-base font-semibold">{title}{unit && <span className="ml-2 text-xs text-muted-foreground">{unit}</span>}</h2>
    <div className="h-56 w-full min-w-0" role="img" aria-label={title}>
      <ResponsiveContainer minWidth={1}>
        {bars
          ? <BarChart data={rows}>{axes}<Bar dataKey={value} name={title} fill="#22d3ee" isAnimationActive={false} /></BarChart>
          : <LineChart data={rows}>{axes}<Line dataKey={value} name={title} type="linear"
            stroke="#67e8f9" strokeWidth={2} dot={false} isAnimationActive={false} /></LineChart>}
      </ResponsiveContainer>
    </div>
  </Card>;
}
