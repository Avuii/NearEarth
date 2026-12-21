import { useEffect, useMemo, useState } from "react";
import { Play, Pause } from "lucide-react";
import type { Language } from "../lib/i18n";
import type { ScreeningResult } from "./pass-screening.worker";
import { lookAnglesAt, makeOrbit } from "./orbits";
import { LabSlider } from "./simulation-controls";
import { formatUtc,tr } from "./shared";

type Pass=ScreeningResult["passes"][number];
const project=(azimuth:number,elevation:number)=>{const angle=azimuth*Math.PI/180;const radius=104*(90-Math.max(0,Math.min(90,elevation)))/90;return {x:130+radius*Math.sin(angle),y:130-radius*Math.cos(angle)};};
export function SkyPlot({pass,lat,lon,lang}:{pass:Pass;lat:number;lon:number;lang:Language}) {
  const [time,setTime]=useState(pass.rise);
  const [playing,setPlaying]=useState(false);
  const orbit=useMemo(()=>makeOrbit(pass.object),[pass.object]);
  const points=useMemo(()=>Array.from({length:81},(_,i)=>{const at=pass.rise+(pass.set-pass.rise)*i/80;const look=lookAnglesAt(orbit,lat,lon,at);return look?project(look.azimuth,look.elevation):null;}).filter(point=>point!==null),[orbit,lat,lon,pass.rise,pass.set]);
  const peak=project(pass.azimuth,pass.elevation);
  const look=lookAnglesAt(orbit,lat,lon,time);
  const current=look?project(look.azimuth,look.elevation):null;
  useEffect(()=>{setTime(pass.rise);setPlaying(false);},[pass.rise]);
  useEffect(()=>{if(!playing)return;const interval=window.setInterval(()=>setTime(value=>Math.min(pass.set,value+(pass.set-pass.rise)/80)),100);return()=>window.clearInterval(interval);},[playing,pass.rise,pass.set]);
  useEffect(()=>{if(time>=pass.set)setPlaying(false);},[time,pass.set]);
  const path=points.map((point,index)=>(index?"L":"M")+point.x+" "+point.y).join(" ");
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  return <div className="sky-plot"><h3 className="font-semibold">{t("Local sky trajectory","Trajektoria na lokalnym niebie")}</h3>
    <svg viewBox="0 0 260 260" role="img" aria-label={t("Polar sky plot of the predicted pass","Polarny wykres przewidywanego przelotu")}>
      {[0,30,60].map(elevation=><g key={elevation}><circle cx="130" cy="130" r={104*(90-elevation)/90} fill="none" stroke="#294659"/><text x="134" y={130-104*(90-elevation)/90+10} fill="#8ea6b8" fontSize="9">{elevation}°</text></g>)}
      <path d="M26 130H234M130 26V234" stroke="#294659" strokeDasharray="3 4"/>
      <g fill="#b9dce7" fontSize="12" textAnchor="middle"><text x="130" y="17">N</text><text x="244" y="134">E</text><text x="130" y="253">S</text><text x="15" y="134">W</text></g>
      <path d={path} fill="none" stroke="#67e8f9" strokeWidth="2.5"/>{points[0]&&<circle cx={points[0].x} cy={points[0].y} r="4" fill="#86efac"/>}{points.at(-1)&&<circle cx={points.at(-1)!.x} cy={points.at(-1)!.y} r="4" fill="#f87171"/>}
      <circle cx={peak.x} cy={peak.y} r="5" fill="#fde047"/>{current&&<circle cx={current.x} cy={current.y} r="7" stroke="#fff" strokeWidth="1.5" fill="#0b2335"/>}
    </svg>
    <div className="flex flex-wrap gap-3 text-xs text-muted-foreground"><span className="text-green-300">{t("Rise","Początek")}</span><span className="text-yellow-300">{t("Peak","Maksimum")}</span><span className="text-red-300">{t("Set","Koniec")}</span></div>
    <div className="flex items-center gap-2"><button type="button" className="lab-view-button" aria-label={playing?t("Pause sky playback","Pauza trajektorii"):t("Play sky trajectory","Odtwórz trajektorię")} onClick={()=>{if(time>=pass.set)setTime(pass.rise);setPlaying(value=>!value);}}>{playing?<Pause className="size-4"/>:<Play className="size-4"/>}</button><span className="text-xs font-mono">{formatUtc(time)}</span></div>
    <LabSlider label={t("Pass time","Czas przelotu")} min={pass.rise} max={pass.set} value={time} step={1000} format={formatUtc} limits={false} onChange={value=>{setTime(value);setPlaying(false);}}/>
    {look&&<p className="text-xs text-muted-foreground">{t("Elevation","Elewacja")} {look.elevation.toFixed(1)}° · {t("Azimuth","Azymut")} {look.azimuth.toFixed(1)}°</p>}
  </div>;
}
