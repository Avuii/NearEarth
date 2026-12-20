import { createContext, useContext, useId, useEffect, useRef, useState, type ReactNode } from "react";
import type { Language } from "../lib/i18n";

const Prefix = createContext("education");
const IllustrationLanguage = createContext<Language>("en");
export const color = { cyan: "#67e8f9", blue: "#60a5fa", muted: "#64748b", gold: "#fbbf24", violet: "#b69df8", green: "#5eead4", red: "#f87171" };
const paint = (prefix: string, name: string) => `url(#${prefix}-${name})`;

export function IllustrationFrame({ id, label, lang, children }: { id: string; label: string; lang: Language; children: ReactNode }) {
  const prefix = "edu-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const frame = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!frame.current) return;
    if (!("IntersectionObserver" in window)) { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: 0.1 });
    observer.observe(frame.current);
    return () => observer.disconnect();
  }, []);
  return <div ref={frame} data-visible={visible} data-illustration-id={id} className="education-illustration" tabIndex={0}>
    <svg viewBox="0 0 240 135" role="img" aria-labelledby={prefix + "-title"} xmlns="http://www.w3.org/2000/svg">
      <title id={prefix + "-title"}>{label} · {lang === "pl" ? "schemat poglądowy" : "schematic illustration"}</title>
      <defs>
        <radialGradient id={prefix + "-earth"} cx=".28" cy=".24" r=".82"><stop stopColor="#3979a0"/><stop offset="1" stopColor="#0d2943"/></radialGradient>
        <radialGradient id={prefix + "-sun"} cx=".32" cy=".28" r=".82"><stop stopColor="#fcd98a"/><stop offset=".55" stopColor="#ec9a31"/><stop offset="1" stopColor="#8c3d13"/></radialGradient>
        <radialGradient id={prefix + "-rock"} cx=".24" cy=".2" r=".9"><stop stopColor="#9aabb9"/><stop offset="1" stopColor="#273244"/></radialGradient>
        <linearGradient id={prefix + "-metal"}><stop stopColor="#cad5dd"/><stop offset=".45" stopColor="#677888"/><stop offset=".7" stopColor="#98a9ba"/><stop offset="1" stopColor="#253244"/></linearGradient>
        <linearGradient id={prefix + "-tail"}><stop stopColor="#377f9d" stopOpacity="0"/><stop offset="1" stopColor="#87d9ee" stopOpacity=".8"/></linearGradient>
        <marker id={prefix + "-arrow"} markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto-start-reverse"><path d="M0 0 6 3 0 6" fill={color.cyan}/></marker>
      </defs>
      <g fill="#4a6478" opacity=".45">
        {[[19,19],[38,95],[60,15],[87,119],[153,15],[204,30],[221,104],[180,122],[13,66],[229,56]].map(([x,y])=><circle key={x} cx={x} cy={y} r=".8"/>)}
      </g>
      <Prefix.Provider value={prefix}><IllustrationLanguage.Provider value={lang}>{children}</IllustrationLanguage.Provider></Prefix.Provider>
    </svg>
    <span className="education-schematic">{lang === "pl" ? "Schemat" : "Schematic"}</span>
  </div>;
}

export function Earth({ x=120,y=67,r=29 }: {x?:number;y?:number;r?:number}) {
  const prefix=useContext(Prefix);
  return <g transform={`translate(${x} ${y}) scale(${r/30})`}>
    <circle r="33" fill="#1e6b91" opacity=".12"/>
    <circle r="30" fill={paint(prefix,"earth")} stroke="#73b9d1" strokeWidth=".8"/>
    <path d="M-25 -9 -14 -23 -2 -17 3 -8 -7 -1 -11 11 -23 5 Z M8 -24 20 -17 26 -6 15 -2 8 -11 Z M10 2 22 5 17 20 9 25 4 11Z" fill="#6ba6a1" opacity=".78"/>
    <ellipse rx="12" ry="29" fill="none" stroke="#90c6de" strokeOpacity=".2"/>
    <ellipse rx="29" ry="10" fill="none" stroke="#90c6de" strokeOpacity=".2"/>
  </g>;
}
export function Sun({ x=120,y=67,r=28 }: {x?:number;y?:number;r?:number}) {
  const prefix=useContext(Prefix);
  return <g transform={`translate(${x} ${y}) scale(${r/28})`}>
    <circle r="33" fill="#e9a23c" opacity=".12"/>
    <circle r="28" fill={paint(prefix,"sun")} stroke="#f8c56d" strokeWidth=".7"/>
    <path d="M-19 -9Q-10 -25 6 -17M-9 10Q8 18 20 5M-20 1Q-6 -5 5 1" stroke="#fce4a4" strokeOpacity=".55" fill="none" strokeWidth="1.5"/>
  </g>;
}
export function Rock({ x=120,y=67,r=26,kind="stone", spin=false }: {x?:number;y?:number;r?:number;kind?:"stone"|"metal"|"carbon"|"bennu"|"vesta"|"ceres";spin?:boolean}) {
  const prefix=useContext(Prefix);
  const shape=kind==="ceres"?"M-27 0A27 27 0 1 0 27 0A27 27 0 1 0 -27 0":kind==="bennu"?"M0 -29 17 -18 29 1 17 18 1 27 -17 17 -29 1 -18 -17Z":kind==="vesta"?"M-24 -15 -10 -27 12 -23 27 -6 23 14 9 23 -16 22 -29 5Z":"M-26 -9 -16 -25 3 -27 21 -17 29 2 15 24 -5 28 -24 13Z";
  return <g transform={`translate(${x} ${y}) scale(${r/27})`}><g className={spin?"edu-spin":undefined}>
    <path d={shape} fill={kind==="metal"?paint(prefix,"metal"):kind==="carbon"?"#374553":paint(prefix,"rock")} stroke="#879aaa" strokeWidth=".7"/>
    <path d="M-15 -15 3 -20 11 -6 -2 7 -19 2ZM15 9 6 22 21 15" fill="none" stroke="#a9b5c3" strokeOpacity=".45" strokeWidth=".8"/>
    <ellipse cx="-9" cy="-6" rx="6" ry="4" fill="#172333" opacity=".55"/>
    <ellipse cx="9" cy="12" rx="5" ry="3" fill="#152331" opacity=".6"/>
    {kind==="ceres"&&<g><circle cx="7" cy="-10" r="8" fill="#35414b" stroke="#94a3b8"/><circle cx="7" cy="-10" r="2.7" fill="#f3f6e8"/><circle cx="11" cy="-8" r="1.3" fill="#fffdf0"/></g>}
    {kind==="vesta"&&<g><ellipse cy="15" rx="17" ry="9" fill="#354356" stroke="#a4b0ba"/><path d="m-5 18 6 -12 7 11" fill="#b9c1c4"/></g>}
    {kind==="bennu"&&<g fill="#9ba8b5">{[[-14,0],[12,-7],[5,18],[-7,-18],[18,10]].map(([a,b])=><path key={a} d={`M${a} ${b}l3 -4 5 3 -4 4Z`}/>)}</g>}
    {kind==="metal"&&<path d="m-20 -7 18 -13 14 8 -15 7" fill="#dae4eb" opacity=".48"/>}
  </g></g>;
}
export function Satellite({x=120,y=67,s=1,angle=0}:{x?:number;y?:number;s?:number;angle?:number}) {
  return <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${s})`}>
    <rect x="-7" y="-10" width="14" height="20" rx="2" fill="#9bafbf" stroke="#c3d3de" strokeWidth=".7"/>
    <path d="M-7 0H-31M7 0H31" stroke="#a6b6c8"/>
    {[-31,12].map(a=><g key={a}><rect x={a} y="-7" width="19" height="14" rx="1" fill="#255a86" stroke="#7ab5d6" strokeWidth=".7"/><path d={`M${a+6} -7v14m6 -14v14M${a} 0h19`} stroke="#87bad0" strokeWidth=".55"/></g>)}
    <path d="M-4 -10L0 -16 4 -10" fill="none" stroke="#cbd5e1"/>
  </g>;
}
export function OrbitPath({x=120,y=67,rx=77,ry=30,angle=-18,stroke=color.cyan,dash=false}:{x?:number;y?:number;rx?:number;ry?:number;angle?:number;stroke?:string;dash?:boolean}) {
  return <ellipse cx={x} cy={y} rx={rx} ry={ry} transform={`rotate(${angle} ${x} ${y})`} fill="none" stroke={stroke} strokeWidth="1.25" strokeDasharray={dash?"4 4":undefined} opacity=".82"/>;
}
export function Vector({x1,y1,x2,y2,both=false,dash=false}:{x1:number;y1:number;x2:number;y2:number;both?:boolean;dash?:boolean}) {
  const prefix=useContext(Prefix);
  return <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color.cyan} strokeWidth="1.4"
    strokeDasharray={dash?"4 3":undefined} markerEnd={paint(prefix,"arrow")} markerStart={both?paint(prefix,"arrow"):undefined}/>;
}
export function Text({x=120,y=119,children,fill=color.cyan}:{x?:number;y?:number;children:ReactNode;fill?:string}) {
  return <text x={x} y={y} fill={fill} textAnchor="middle" fontSize="9" fontFamily="ui-monospace, monospace">{children}</text>;
}
export function LocalText({x,y,en,pl}: {x:number;y:number;en:string;pl:string}) {
  const lang = useContext(IllustrationLanguage);
  return <Text x={x} y={y}>{lang === "pl" ? pl : en}</Text>;
}
export function Dot({x,y,r=3,fill=color.cyan}:{x:number;y:number;r?:number;fill?:string}) {
  return <circle cx={x} cy={y} r={r} fill={fill}/>;
}
export function Flow({x=52,y=30,width=140,rows=3}:{x?:number;y?:number;width?:number;rows?:number}) {
  return <g>{Array.from({length:rows},(_,i)=><g key={i} transform={`translate(0 ${i*25})`}><Vector x1={x} y1={y} x2={x+width} y2={y} dash/><g className="edu-flow"><Dot x={x+12} y={y} r={2} fill={color.gold}/><Dot x={x+32} y={y} r={1.5} fill={color.gold}/></g></g>)}</g>;
}
