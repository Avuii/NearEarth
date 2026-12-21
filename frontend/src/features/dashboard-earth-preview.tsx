import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Crosshair, Maximize, Minimize, Minus, Orbit, Pause, Play, Plus, RotateCcw } from "lucide-react";
import { EarthOrbitScene, type CameraMode, type SceneLayers } from "./earth-orbit-scene";
import { makeOrbit, stateAt, type Elements } from "./orbits";
import type { Language } from "../lib/i18n";
import { satelliteLink } from "./satellite-api";
import { formatUtc, tr } from "./shared";
const layers:SceneLayers={trajectory:true,track:true,labels:true,grid:false,equator:false,axis:false,atmosphere:true,sunlight:true,leo:false,meo:false,geo:false,velocity:false};
export function DashboardEarthPreview({objects,time,lang,groups,initialSelectedId,onSelect}:{objects:Elements[];time:number;lang:Language;groups:Record<number,string>;initialSelectedId?:number;onSelect?:(id:number)=>void}) {
  const [selected,setSelected]=useState<number|undefined>(initialSelectedId??objects[0]?.noradId);
  const [camera,setCamera]=useState<{mode:CameraMode;nonce:number}>({mode:"free",nonce:0});
  const [paused,setPaused]=useState<number|null>(null);
  const [trajectory,setTrajectory]=useState(true);
  const [expanded,setExpanded]=useState(false);
  const [fullscreen,setFullscreen]=useState(false);
  const [choices,setChoices]=useState<number[]>([]);
  const root=useRef<HTMLDivElement>(null);
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  const entries=useMemo(()=>objects.map(elements=>({elements,orbit:makeOrbit(elements),type:elements.noradId===25544?"payload" as const:"unknown" as const})),[objects]);
  const active=entries.find(item=>item.elements.noradId===selected)??entries[0];
  const at=paused??time;
  const position=active?stateAt(active.orbit,at):null;
  const changeCamera=(mode:CameraMode)=>setCamera(current=>({mode,nonce:current.nonce+1}));
  useEffect(()=>{
    const update=()=>setFullscreen(document.fullscreenElement===root.current);
    const key=(event:KeyboardEvent)=>{if(event.key==="Escape")setExpanded(false);};
    document.addEventListener("fullscreenchange",update);document.addEventListener("keydown",key);
    return()=>{document.removeEventListener("fullscreenchange",update);document.removeEventListener("keydown",key);};
  },[]);
  const full=async()=>{
    if(expanded){setExpanded(false);return;}
    if(fullscreen){await document.exitFullscreen();return;}
    try {if(!root.current?.requestFullscreen)throw new Error();await root.current.requestFullscreen();}
    catch {setExpanded(true);}
  };
  const choose=(id:number)=>{setSelected(id);onSelect?.(id);setChoices([]);};
  const group=active?groups[active.elements.noradId]??"active":"stations";
  const id=active?.elements.noradId;
  return <div ref={root} className={"dashboard-earth relative"+(expanded?" orbital-expanded":"")}>
    <div className="relative">
      <EarthOrbitScene entries={entries} selected={id} time={at} layers={{...layers,trajectory}} camera={camera} isolate={false} comparePair={false} showSunDirection lang={lang}
        onSelect={ids=>ids.length>1?setChoices(ids):ids[0]!==undefined&&choose(ids[0])} onHover={()=>{}} onCount={()=>{}} onPerformance={()=>{}}/>
      <div className="absolute inset-x-2 top-2 z-10 flex flex-wrap gap-1">
        <button className="lab-view-button" aria-label={paused!==null?t("Play","Odtwórz"):t("Pause","Pauza")} onClick={()=>setPaused(paused===null?time:null)}>{paused!==null?<Play className="size-4"/>:<Pause className="size-4"/>}</button>
        <button className="lab-view-button" aria-label={t("Zoom in","Przybliż")} onClick={()=>changeCamera("zoom-in")}><Plus className="size-4"/></button>
        <button className="lab-view-button" aria-label={t("Zoom out","Oddal")} onClick={()=>changeCamera("zoom-out")}><Minus className="size-4"/></button>
        <button className="lab-view-button" aria-label={t("Reset camera","Reset kamery")} onClick={()=>changeCamera("reset")}><RotateCcw className="size-4"/></button>
        <button className="lab-view-button" aria-label={t("Focus selected object","Wycentruj wybrany obiekt")} disabled={!active} onClick={()=>changeCamera("object")}><Crosshair className="size-4"/></button>
        <button className="lab-view-button" aria-label={t("Trajectory","Trajektoria")} aria-pressed={trajectory} onClick={()=>setTrajectory(value=>!value)}><Orbit className="size-4"/></button>
        <button className="lab-view-button" aria-label={fullscreen||expanded?t("Exit fullscreen","Wyjdź z pełnego ekranu"):t("Fullscreen","Pełny ekran")} onClick={full}>{fullscreen||expanded?<Minimize className="size-4"/>:<Maximize className="size-4"/>}</button>
        <select className="lab-select max-w-[190px]" aria-label={t("Select satellite","Wybierz satelitę")} value={id??""} onChange={event=>choose(Number(event.target.value))}><option value="" disabled>{t("Select satellite","Wybierz satelitę")}</option>{objects.map(object=><option key={object.noradId} value={object.noradId}>{object.name}</option>)}</select>
      </div>
      {choices.length>1&&<div className="explorer-overlap">{choices.map(value=><button key={value} onClick={()=>choose(value)}>{objects.find(item=>item.noradId===value)?.name??value}</button>)}</div>}
      {active&&<div className="dashboard-selected-panel">
        <strong className="text-cyan-100">{active.elements.name}</strong><p>NORAD {id} · {active.elements.regime}</p>
        <p>{position?`${position.altitude.toFixed(1)} km · ${position.speed.toFixed(3)} km/s`:t("Position unavailable","Pozycja niedostępna")}</p>
        <Link className="text-cyan-300" to={satelliteLink(id!,group)}>{t("Object details","Szczegóły obiektu")}</Link>
      </div>}
      <span className="absolute bottom-3 left-3 rounded bg-black/60 px-2 py-1 text-[10px] text-amber-200">● {t("Sunlight direction","Kierunek światła słonecznego")}</span>
    </div>
    <p className="my-2 text-xs text-muted-foreground">SGP4 · {formatUtc(at)}</p>
    <Link className="overview-action" to={"/satellites/tracker?"+new URLSearchParams({group,...(id?{id:String(id)}:{})})}>{t("Open satellite explorer","Otwórz eksplorator satelitów")}</Link>
  </div>;
}
