import { useEffect, useId, useState, type ReactNode, type MouseEvent, type KeyboardEvent } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from "recharts";
import { Card } from "../components/ui/card";
import type { Language } from "../lib/i18n";
import { panelClass } from "./shared";

export function Series({ title, unit, rows, value = "value", bars = false, comparison, compact = false, expanded = false, zeroLine = false, lang, header, numericX, logarithmic=false, referenceX, secondReferenceX, referenceY, onSelectTime }: {
  title: string; unit?: string; rows: Array<Record<string, number | string | null>>; value?: string; bars?: boolean;
  comparison?: { key: string; name: string };
  compact?: boolean; expanded?: boolean; zeroLine?: boolean; lang?: Language; header?: ReactNode;
  numericX?: string; logarithmic?: boolean; referenceX?: number; secondReferenceX?: number; referenceY?: number; onSelectTime?: (time:number)=>void;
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
  const timed = !bars && !numericX && rows.every(row => typeof row.time === "number");
  const animate = !reducedMotion && rows.length <= 500;
  const selectableTimes=onSelectTime&&timed?rows.flatMap(row=>typeof row.time==="number"&&row[value]!=null?[row.time]:[]):[];
  function selectTimeAt(event:MouseEvent<HTMLDivElement>) {
    if(!onSelectTime||!selectableTimes.length)return;
    const plot=event.currentTarget.querySelector(".recharts-cartesian-grid")?.getBoundingClientRect();
    if(!plot||plot.width<=0||event.clientX<plot.left||event.clientX>plot.right)return;
    const first=selectableTimes[0],last=selectableTimes[selectableTimes.length-1];
    const target=first+(last-first)*(event.clientX-plot.left)/plot.width;
    onSelectTime(selectableTimes.reduce((best,time)=>Math.abs(time-target)<Math.abs(best-target)?time:best));
  }
  function selectTimeWithKey(event:KeyboardEvent<HTMLDivElement>) {
    if(!onSelectTime||!selectableTimes.length||!["ArrowLeft","ArrowRight"].includes(event.key))return;
    event.preventDefault();
    const active=secondReferenceX??selectableTimes[0];
    const next=event.key==="ArrowRight"?selectableTimes.find(time=>time>active):[...selectableTimes].reverse().find(time=>time<active);
    if(next!==undefined)onSelectTime(next);
  }
  const timeLabel = (time: number) => lang ? new Intl.DateTimeFormat(lang,{timeZone:"UTC",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(time) : new Date(time).toISOString().slice(5, 16).replace("T", " ");
  const formatValue = (number: number) => logarithmic ? number.toExponential(2) : Intl.NumberFormat(lang, { maximumSignificantDigits: 6 }).format(number);
  const axisValue = (number:number) => compact||expanded ? logarithmic?formatValue(number):Intl.NumberFormat(lang,{maximumSignificantDigits:4}).format(number) : formatValue(number);
  const isolatedSamples=rows.map((row,index)=>row[value]!==null&&row[value]!==undefined&&(index===0||rows[index-1][value]==null)&&(index===rows.length-1||rows[index+1][value]==null));
  const drawDots=isolatedSamples.some(Boolean);
  const axes = <>
    <CartesianGrid stroke="rgba(148,163,184,0.17)" strokeDasharray="3 6" vertical={false} />
    {timed ? <XAxis dataKey="time" type="number" domain={["dataMin", "dataMax"]} scale="time"
      tickFormatter={timeLabel} fontSize={11} stroke="var(--muted-foreground)" minTickGap={24} tickLine={false} axisLine={false} />
      : numericX ? <XAxis dataKey={numericX} type="number" domain={["dataMin","dataMax"]} fontSize={11} stroke="var(--muted-foreground)" tickLine={false} axisLine={false}/>
      : <XAxis dataKey="label" fontSize={11} stroke="var(--muted-foreground)" minTickGap={24} tickLine={false} axisLine={false} />}
    <YAxis fontSize={11} width={48} stroke="var(--muted-foreground)" tickLine={false} axisLine={false}
      tickFormatter={axisValue} scale={logarithmic?"log":"auto"} domain={logarithmic?["dataMin","dataMax"]:compact||expanded ? ([min,max]:readonly [number,number])=>{const pad=Math.max((max-min)*.08,Math.abs(max)*.005,.001);return zeroLine?[Math.min(0,min-pad),Math.max(0,max+pad)]:bars?[0,max+pad]:[Math.max(min>=0?0:-Infinity,min-pad),max+pad];} : undefined} />
    {referenceX!==undefined&&<ReferenceLine x={referenceX} stroke="#fde047" strokeWidth={2}/>}
    {secondReferenceX!==undefined&&<ReferenceLine x={secondReferenceX} stroke="#c4b5fd" strokeDasharray="4 4"/>}
    {referenceY!==undefined&&<ReferenceLine y={referenceY} stroke="#f87171" strokeDasharray="5 4" ifOverflow="extendDomain"/>}
    {zeroLine&&<ReferenceLine y={0} stroke="#b6d6e5" strokeDasharray="5 4" strokeOpacity={.8}/>}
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
  return <Card className={panelClass + " space-chart"+(compact||expanded?" solar-series":"")}>
    {header ?? <h2 className="flex flex-wrap items-baseline gap-2 text-base font-semibold tracking-tight">{title}
      {unit && <span className="font-mono text-xs font-normal text-cyan-200/75">{unit}</span>}</h2>}
    <div className={"space-chart-plot w-full min-w-0 "+(expanded?"h-[min(60vh,480px)]":compact?"h-40 sm:h-44":"h-60 sm:h-64")} role="img" aria-label={title} tabIndex={onSelectTime?0:undefined} onClickCapture={onSelectTime?selectTimeAt:undefined} onKeyDown={onSelectTime?selectTimeWithKey:undefined}>
      <ResponsiveContainer minWidth={1}>
        {bars
          ? <BarChart data={rows} margin={{ top: 8, right: 12, bottom: 5, left: 0 }}>
            {definitions}{axes}<Bar dataKey={value} name={title} fill={`url(#${gradient})`} radius={[5, 5, 0, 0]}
              maxBarSize={44} activeBar={{ fill: "#a5f3fc", stroke: "#67e8f9", strokeWidth: 1 }}
              isAnimationActive={animate} animationDuration={850} animationEasing="ease-out" />
          </BarChart>
          : <AreaChart data={rows} margin={{ top: 8, right: 12, bottom: 5, left: 0 }}>
            {definitions}{axes}<Area dataKey={value} name={title} type="linear" baseValue={zeroLine?0:"dataMin"}
              stroke="#67e8f9" strokeWidth={2.2} fill={`url(#${gradient})`} dot={drawDots?({cx,cy,index})=>isolatedSamples[index??-1]&&Number.isFinite(cx)&&Number.isFinite(cy)?<circle key={index} cx={cx} cy={cy} r={2.25} fill="#67e8f9"/>:<g key={index}/>:false}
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
