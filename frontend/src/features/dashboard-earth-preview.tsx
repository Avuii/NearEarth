import { useMemo, useState } from "react";
import { EarthOrbitScene, type CameraMode, type SceneLayers } from "./earth-orbit-scene";
import { makeOrbit, type Elements } from "./orbits";
import type { Language } from "../lib/i18n";
import { tr } from "./shared";
const layers:SceneLayers={trajectory:false,track:true,labels:true,grid:false,equator:false,axis:false,atmosphere:true,sunlight:true,leo:false,meo:false,geo:false,velocity:false};
export function DashboardEarthPreview({object,time,lang}:{object?:Elements;time:number;lang:Language}) {
  const entries=useMemo(()=>object?[{elements:object,orbit:makeOrbit(object),type:"payload" as const}]:[],[object]);
  const [camera,setCamera]=useState<{mode:CameraMode;nonce:number}>({mode:"free",nonce:0});
  return <div className="dashboard-earth relative">
    <EarthOrbitScene entries={entries} selected={object?.noradId} time={time} layers={layers} camera={camera} isolate={false} comparePair={false} showSunDirection lang={lang}
      onSelect={()=>{}} onHover={()=>{}} onCount={()=>{}} onPerformance={()=>{}}/>
    <button className="lab-view-button absolute right-3 top-3" aria-label={tr(lang,"Reset camera","Resetuj kamerę")} onClick={()=>setCamera(current=>({mode:"reset",nonce:current.nonce+1}))}>{tr(lang,"Reset view","Resetuj widok")}</button>
    <span className="absolute bottom-3 left-3 rounded bg-black/70 px-2 py-1 text-[10px] text-amber-200">● {tr(lang,"Sunlight direction","Kierunek światła słonecznego")}</span>
  </div>;
}
