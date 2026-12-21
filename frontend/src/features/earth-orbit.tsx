import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize, Minimize, Play, Pause, Plus, Minus, RotateCcw, Search, SlidersHorizontal, PanelRightOpen } from "lucide-react";
import { Link } from "react-router-dom";
import type { Language } from "../lib/i18n";
import { Button } from "../components/ui/button";
import { EarthOrbitScene, objectType, objectColors, type CameraMode, type SceneLayers, type MarkerHit, type ObjectType } from "./earth-orbit-scene";
import { dayMs, groundTrack, makeOrbit, stateAt, type Elements } from "./orbits";
import { getCatalog, getSatellite, type Catalog, type Metadata, type WatchedSatellite } from "./satellite-api";
import { satelliteGroups } from "./satellite-groups";
import { SatelliteDetailsPanel, objectTypeLabel } from "./satellite-details-panel";
import { GroundTrackMap } from "./ground-track";
import { LabSlider, LabToggle } from "./simulation-controls";
import { Series } from "./series";
import { formatUtc, LoadState, monitoringApi, parseUtc, tr, type Source } from "./shared";

const defaultLayers: SceneLayers = { trajectory: true, track: true, labels: true, grid: false, equator: true, axis: false, atmosphere: true, sunlight: true, leo: false, meo: false, geo: false, velocity: false };
const types = Object.keys(objectColors) as ObjectType[];
const regimes = ["LEO","MEO","GEO","HEO","Other"];
const speeds = [.25,.5,1,5,10,60,100,1000];
type Extra = { object: Elements; metadata?: Metadata; source?: Source; metadataSource?: Source; group: string };
type SearchMatch = { noradId: number; name: string; group: string };
export type EarthOrbitProps = {
  variant?: "compact" | "full"; controlledTime?: number; onTimeChange?: (time:number)=>void; timeWindow?: {start:number;end:number}; onSelect?: (id:number)=>void; initialCamera?: CameraMode; initialTypes?: string[]; initialRegimes?: string[];
  objects: Elements[]; initialId?: number; lang: Language; initialTime?: number; catalogTotal?: number;
  group?: string; catalog?: Catalog; catalogMode?: boolean; initialQuery?: string; initialRegime?: string; watched?: WatchedSatellite[]; onWatch?: (item: WatchedSatellite) => void;
};

export function EarthOrbit({ objects, initialId, lang, initialTime, catalogTotal, group: initialGroup, catalog: suppliedCatalog,
  catalogMode = false, initialQuery="",initialRegime, watched = [], onWatch, variant="full", onSelect, initialCamera, initialTypes, initialRegimes, controlledTime, onTimeChange, timeWindow }: EarthOrbitProps) {
  const t = (en: string, pl: string) => tr(lang,en,pl);
  const [group,setGroup] = useState(initialGroup ?? (variant==="compact"?"overview":"active"));
  const [catalog,setCatalog] = useState<Catalog | undefined>(suppliedCatalog);
  const [catalogError,setCatalogError] = useState(false);
  const [catalogAttempt,setCatalogAttempt] = useState(0);
  const [selected,select] = useState<number | undefined>(initialId ?? objects[0]?.noradId);
  const [extra,setExtra] = useState<Record<number,Extra>>({});
  const [localTime,setLocalTime] = useState(()=>initialTime ?? Date.now());
  const time=controlledTime??localTime;
  const timeRef=useRef(time);timeRef.current=time;
  const setTime=(value:number|((current:number)=>number))=>{
    const next=typeof value==="function"?value(timeRef.current):value;
    const bounded=timeWindow?Math.max(timeWindow.start,Math.min(timeWindow.end,next)):next;
    if(controlledTime===undefined)setLocalTime(bounded);else onTimeChange?.(bounded);
  };
  const [anchor,setAnchor] = useState(()=>initialTime ?? Date.now());
  const [live,setLive] = useState(initialTime === undefined);
  const [playing,setPlaying] = useState(initialTime === undefined);
  const [speed,setSpeed] = useState(1);
  const [layers,setLayers] = useState(defaultLayers);
  const [visibleTypes,setVisibleTypes] = useState<ObjectType[]>(initialTypes ? types.filter(type=>initialTypes.includes(type)) : types);
  const [visibleRegimes,setVisibleRegimes] = useState(initialRegimes?regimes.filter(regime=>initialRegimes.includes(regime)):initialRegime&&regimes.includes(initialRegime)?[initialRegime]:regimes);
  const [watchedOnly,setWatchedOnly] = useState(false);
  const [isolated,setIsolated] = useState(false);
  const [camera,setCamera] = useState<{mode:CameraMode;nonce:number}>({mode:initialCamera??"free",nonce:0});
  const [mode,setMode] = useState<"globe"|"map"|"split">("globe");
  const [fullDetails,setFullDetails] = useState(true);
  const [compactDetails,setCompactDetails] = useState(true);
  const [layersOpen,setLayersOpen] = useState(false);
  const [charts,setCharts] = useState(false);
  const [fullscreen,setFullscreen] = useState(false);
  const [expanded,setExpanded] = useState(false);
  const compact = variant==="compact" && !fullscreen && !expanded;
  const details=compact?compactDetails:fullDetails;
  const setDetails=compact?setCompactDetails:setFullDetails;
  const [markerCount,setMarkerCount] = useState(0);
  const [performanceMs,setPerformanceMs] = useState(0);
  const [hover,setHover] = useState<MarkerHit|null>(null);
  const [candidates,setCandidates] = useState<number[]>([]);
  const [query,setQuery] = useState(initialQuery);
  const [catalogQuery,setCatalogQuery] = useState(initialQuery);
  const [results,setResults] = useState<SearchMatch[]>([]);
  const [searchOpen,setSearchOpen] = useState(false);
  const [searching,setSearching] = useState(false);
  const [searchError,setSearchError] = useState(false);
  const [dateDraft,setDateDraft] = useState("");
  const workspace = useRef<HTMLDivElement>(null);
  const searchVersion = useRef(0);
  const remote = catalogMode || initialGroup !== undefined;

  useEffect(()=>{
    if (!catalogMode) return;
    let active = true;
    setCatalogError(false);
    getCatalog(new URLSearchParams({group,metadata:"true",sceneSize:"2000",size:"200",...(catalogQuery?{q:catalogQuery}:{})}).toString())
      .then(data=>{if(active)setCatalog(data);},()=>{if(active)setCatalogError(true);});
    return ()=>{active=false;};
  },[catalogMode,group,catalogAttempt,catalogQuery]);
  const base = catalogMode ? catalog?.sceneItems ?? catalog?.items ?? objects : objects;
  const source = catalogMode ? catalog : suppliedCatalog;
  const metadata = source?.metadata;
  const allObjects = useMemo(()=>{
    const map = new Map(base.map(object=>[object.noradId,object]));
    for (const item of Object.values(extra)) if ((item.group === group&&map.size<2000) || item.object.noradId===selected || watchedOnly) map.set(item.object.noradId,item.object);
    return [...map.values()];
  },[base,extra,group,selected,watchedOnly]);
  const active = allObjects.find(object=>object.noradId===selected);
  const activeExtra = selected===undefined?undefined:extra[selected];
  const activeMetadata = activeExtra?.metadata ?? (selected===undefined?undefined:metadata?.[selected]);
  const activeGroup = activeExtra?.group ?? group;
  const watchedIds = useMemo(()=>new Set(watched.map(item=>item.id)),[watched]);
  const entries = useMemo(()=>allObjects.map(elements=>({elements,orbit:makeOrbit(elements),type:objectType(extra[elements.noradId]?.metadata ?? metadata?.[elements.noradId])})),[allObjects,extra,metadata]);
  const rendered = useMemo(()=>entries.filter(entry=>
    isolated ? entry.elements.noradId===selected : (visibleTypes.includes(entry.type) && visibleRegimes.includes(entry.elements.regime) && (!watchedOnly||watchedIds.has(entry.elements.noradId)))
  ),[entries,isolated,selected,visibleTypes,visibleRegimes,watchedOnly,watchedIds]);
  const filteredTotal = isolated || watchedOnly ? rendered.length : source?.classification
    ? visibleTypes.reduce((sum,type)=>sum+visibleRegimes.reduce((count,regime)=>count+(source.classification?.[type]?.[regime]??0),0),0)
    : visibleTypes.length===types.length&&visibleRegimes.length===regimes.length ? source?.total??catalogTotal??base.length : rendered.length;
  const activeEntry = entries.find(entry=>entry.elements.noradId===selected);
  const position = activeEntry ? stateAt(activeEntry.orbit,time) : null;
  useEffect(()=>{if(selected===undefined && allObjects.length)select(allObjects.find(item=>item.noradId===25544)?.noradId??allObjects[0].noradId);},[allObjects,selected]);
  const initialFocused = useRef(false);
  const focusOnMount=useRef(initialId);
  useEffect(()=>{
    if(focusOnMount.current!==undefined&&active?.noradId===focusOnMount.current&&position&&!initialFocused.current){
      initialFocused.current=true;setCamera(current=>({mode:initialCamera??"object",nonce:current.nonce+1}));
    }
  },[initialId,active,position]);
  useEffect(()=>{
    if(!playing)return;
    let previous=Date.now();
    const timer=window.setInterval(()=>{
      const now=Date.now();setTime(current=>live?now:current+(now-previous)*speed);previous=now;
      if(timeWindow&&timeRef.current>=timeWindow.end)setPlaying(false);
    },500);
    return ()=>clearInterval(timer);
  },[live,playing,speed]);
  useEffect(()=>{
    const onFullscreen=()=>setFullscreen(document.fullscreenElement===workspace.current);
    const onKey=(event:KeyboardEvent)=>{if(event.key==="Escape"){setExpanded(false);setSearchOpen(false);setCandidates([]);}};
    document.addEventListener("fullscreenchange",onFullscreen);document.addEventListener("keydown",onKey);
    return ()=>{document.removeEventListener("fullscreenchange",onFullscreen);document.removeEventListener("keydown",onKey);};
  },[]);
  useEffect(()=>{
    if(!expanded)return;
    const previous=document.body.style.overflow;document.body.style.overflow="hidden";
    return ()=>{document.body.style.overflow=previous;};
  },[expanded]);
  const fetchObject = async (id:number,sourceGroup:string) => {
    const snapshot=await getSatellite(id,sourceGroup,true);
    const item:Extra={object:snapshot.data,metadata:snapshot.metadata??undefined,source:snapshot,metadataSource:snapshot.metadataSource??undefined,group:sourceGroup};
    setExtra(current=>({...current,[id]:item}));
    return item;
  };
  useEffect(()=>{
    if(!remote||selected===undefined||active||activeExtra||catalogMode&&!catalog)return;
    let valid=true;
    getSatellite(selected,group,true).then(snapshot=>{
      if(valid)setExtra(current=>({...current,[selected]:{object:snapshot.data,metadata:snapshot.metadata??undefined,source:snapshot,metadataSource:snapshot.metadataSource??undefined,group}}));
    },()=>{if(valid)setSearchError(true);});
    return ()=>{valid=false;};
  },[remote,selected,active,activeExtra,group,catalog,catalogMode]);
  useEffect(()=>{
    if(!watchedOnly||!remote)return;
    let valid=true;
    const missing=watched.filter(item=>!allObjects.some(object=>object.noradId===item.id));
    const batches = new Map<string,number[]>();
    for(const item of missing)batches.set(item.group,[...(batches.get(item.group)??[]),item.id]);
    for(const [sourceGroup,ids] of batches)for(let start=0;start<ids.length;start+=32){
      getCatalog(new URLSearchParams({group:sourceGroup,noradIds:ids.slice(start,start+32).join(","),metadata:"true",size:"32"}).toString())
        .then(data=>{if(valid)setExtra(current=>({...current,...Object.fromEntries(data.items.map(object=>[object.noradId,{object,metadata:data.metadata?.[object.noradId],source:data,metadataSource:data.metadataSource??undefined,group:sourceGroup}]))}));},()=>{if(valid)setSearchError(true);});
    }
    return ()=>{valid=false;};
  },[watchedOnly,watched,remote]);
  const cameraMode=(mode:CameraMode)=>setCamera(current=>({mode,nonce:current.nonce+1}));
  const changeTime=(value:number)=>{if(Number.isFinite(value)){setLive(false);setPlaying(false);setTime(value);}};
  const now=()=>{const value=Date.now();setAnchor(value);setTime(value);setSpeed(1);setLive(true);setPlaying(true);setDateDraft("");};
  const resetTime=()=>{const value=initialTime??Date.now();setAnchor(value);changeTime(value);setDateDraft("");};
  const setLayer=(key:keyof SceneLayers,value:boolean)=>setLayers(current=>({...current,[key]:value}));
  const choose=(object:Elements,meta?:Metadata)=>{
    select(object.noradId);onSelect?.(object.noradId);setDetails(true);setCandidates([]);setSearchOpen(false);setHover(null);
    const type=objectType(meta??metadata?.[object.noradId]);
    if(!visibleTypes.includes(type))setVisibleTypes(current=>[...current,type]);
    if(!visibleRegimes.includes(object.regime))setVisibleRegimes(current=>[...current,object.regime]);
    if(watchedOnly&&!watchedIds.has(object.noradId))setWatchedOnly(false);
    setLayers(current=>({...current,trajectory:true}));
    if(camera.mode==="object")cameraMode("object");
  };
  const chooseResult=async(match:SearchMatch)=>{
    setSearchError(false);
    const local=allObjects.find(item=>item.noradId===match.noradId)??extra[match.noradId]?.object;
    if(local){choose(local,extra[local.noradId]?.metadata);return;}
    try {const item=await fetchObject(match.noradId,match.group);choose(item.object,item.metadata);}
    catch {setSearchError(true);}
  };
  const find=async()=>{
    const term=query.trim().toLowerCase();
    const version=++searchVersion.current;
    setSearchOpen(true);setSearchError(false);
    if(!term){setResults([]);setSearching(false);return;}
    const local=allObjects.filter(item=>[item.name,item.noradId,item.designator].some(value=>String(value??"").toLowerCase().includes(term)));
    setResults(local.slice(0,30).map(item=>({noradId:item.noradId,name:item.name,group:extra[item.noradId]?.group??group})));
    if(!remote)return;
    setSearching(true);
    try {
      const data=await getCatalog(new URLSearchParams({group,q:query.trim(),size:"30",metadata:"true"}).toString());
      let matches=data.items.map(item=>({noradId:item.noradId,name:item.name,group}));
      if(!matches.length){
        const global=await monitoringApi<{items:SearchMatch[]}>("satellites/search?"+new URLSearchParams({q:query.trim()}));
        matches=[...new Map([...matches,...global.items].map(match=>[match.noradId,match])).values()];
      }
      if(version!==searchVersion.current)return;
      setResults(matches);
      setExtra(current=>({...current,...Object.fromEntries(data.items.map(object=>[object.noradId,{object,metadata:data.metadata?.[object.noradId],source:data,metadataSource:data.metadataSource??undefined,group}]))}));
    }catch{if(version===searchVersion.current)setSearchError(true);}
    finally{if(version===searchVersion.current)setSearching(false);}
  };
  const toggleFull=async()=>{
    if(expanded){setExpanded(false);return;}
    if(document.fullscreenElement===workspace.current){await document.exitFullscreen();return;}
    if(variant==="compact")setFullDetails(true);
    try{if(!workspace.current?.requestFullscreen)throw new Error();await workspace.current.requestFullscreen();}
    catch{setExpanded(true);}
  };
  const layerLabels: [keyof SceneLayers,string,string][]=[["trajectory","Selected trajectory","Trajektoria wybranego obiektu"],["track","Ground track on globe","Ślad naziemny na globie"],["labels","Object labels","Etykiety obiektów"],["grid","Spatial grid","Siatka przestrzenna"],["equator","Equator","Równik"],["axis","Earth axis","Oś Ziemi"],["atmosphere","Atmosphere","Atmosfera"],["sunlight","Day / night lighting","Oświetlenie dzień / noc"],["leo","LEO boundary (2,000 km)","Granica LEO (2 000 km)"],["meo","MEO reference (20,200 km)","Referencja MEO (20 200 km)"],["geo","GEO ring","Pierścień GEO"],["velocity","Velocity vector","Wektor prędkości"]];
  const cameraOptions: [CameraMode,string,string][]=[["free","Free","Swobodna"],["earth","Earth","Ziemia"],["object","Object focus","Wycentruj obiekt"],["follow","Follow","Śledzenie"],["top","Top","Z góry"]];
  const profile=useMemo(()=>charts&&activeEntry?groundTrack(activeEntry.orbit,time,0,72).map(sample=>({time:sample.time,altitude:sample.state?.altitude??null,speed:sample.state?.speed??null,latitude:sample.state?.latitude??null,longitude:sample.state?.longitude??null})):[],[charts,activeEntry,time]);
  const comparePair=initialTime!==undefined&&objects.length===2;
  const comparisonPosition=comparePair?entries.map(entry=>stateAt(entry.orbit,time)):[];
  const comparisonDistance=comparisonPosition[0]&&comparisonPosition[1]?Math.hypot(comparisonPosition[0].position.x-comparisonPosition[1].position.x,comparisonPosition[0].position.y-comparisonPosition[1].position.y,comparisonPosition[0].position.z-comparisonPosition[1].position.z):null;
  return <section ref={workspace} className={"satellite-explorer"+(compact?" explorer-compact":"")+(expanded?" explorer-expanded":"")}>
    <header className="explorer-toolbar">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h2 className="font-semibold">{t("Satellite Orbital Explorer","Eksplorator orbit satelitów")}</h2><p className="text-xs text-cyan-300/80">SGP4 · CelesTrak GP · UTC</p></div>
        <div className="flex gap-2">
          <button type="button" className="lab-view-button" aria-expanded={layersOpen} onClick={()=>setLayersOpen(value=>!value)}><SlidersHorizontal className="size-4"/>{t("Layers","Warstwy")}</button>
          {!details&&active&&<button type="button" className="lab-view-button" onClick={()=>setDetails(true)} aria-label={t("Open details","Otwórz szczegóły")}><PanelRightOpen className="size-4"/></button>}
          <button type="button" className="lab-view-button" aria-label={fullscreen||expanded?t("Exit fullscreen","Wyjdź z pełnego ekranu"):t("Fullscreen","Pełny ekran")} onClick={toggleFull}>{fullscreen||expanded?<Minimize className="size-4"/>:<Maximize className="size-4"/>}</button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {catalogMode&&<select className="lab-select explorer-select" aria-label={t("CelesTrak group","Grupa CelesTrak")} value={group} onChange={event=>{setGroup(event.target.value);setCatalog(undefined);setCatalogQuery("");setQuery("");setResults([]);setSearchOpen(false);setExtra({});select(undefined);setIsolated(false);setWatchedOnly(false);++searchVersion.current;setSearching(false);}}>{satelliteGroups.map(([id,en,pl])=><option key={id} value={id}>{t(en,pl)}</option>)}</select>}
        {catalogQuery&&<button className="lab-view-button" onClick={()=>setCatalogQuery("")}>{t("Clear catalog filter","Wyczyść filtr katalogu")} ×</button>}
        <div className="relative min-w-[180px] flex-1">
          <form className="flex gap-1" onSubmit={event=>{event.preventDefault();void find();}}>
            <input type="search" value={query} maxLength={100} onChange={event=>{setQuery(event.target.value);setSearchOpen(false);++searchVersion.current;}} placeholder={t("Name, NORAD ID, designator","Nazwa, NORAD ID, oznaczenie")} aria-label={t("Search orbital objects","Szukaj obiektów orbitalnych")} className="explorer-input"/>
            <button type="submit" className="lab-view-button" aria-label={t("Search","Szukaj")}><Search className="size-4"/></button>
          </form>
          {searchOpen&&<div className="explorer-results">
            {searching&&<p role="status">{t("Searching catalog…","Przeszukiwanie katalogu…")}</p>}
            {!searching&&!results.length&&<p role="status">{t("No matching objects","Brak pasujących obiektów")}</p>}
            {results.map(item=><button type="button" key={item.noradId} onClick={()=>void chooseResult(item)}>{item.name}<span>NORAD {item.noradId} · {item.group}</span></button>)}
          </div>}
        </div>
        {!compact&&<select className="lab-select explorer-select" aria-label={t("Selected orbital object","Wybrany obiekt orbitalny")} value={selected??""} onChange={event=>{const object=allObjects.find(row=>row.noradId===Number(event.target.value));if(object)choose(object,extra[object.noradId]?.metadata);}}>
          <option value="" disabled>{t("Select object","Wybierz obiekt")}</option>{allObjects.map(item=><option key={item.noradId} value={item.noradId}>{item.name} · {item.noradId}</option>)}
        </select>}
        {watched.length>0&&<select className="lab-select explorer-select" aria-label={t("Watched objects","Obserwowane obiekty")} value="" onChange={event=>{const item=watched.find(row=>row.id===Number(event.target.value));if(item)void chooseResult({noradId:item.id,name:item.name,group:item.group});}}><option value="">{t("Watched objects","Obserwowane")}</option>{watched.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select>}
      </div>
      {searchError&&<p role="status" className="text-xs text-amber-300">{t("Some catalog results are unavailable.","Niektóre wyniki katalogu są niedostępne.")}</p>}
      {layersOpen&&<div className="explorer-layers">
        <fieldset><legend>{t("Object classes","Typy obiektów")}</legend>{types.map(type=><LabToggle key={type} label={objectTypeLabel(type,lang)} checked={visibleTypes.includes(type)} onChange={value=>setVisibleTypes(current=>value?[...current,type]:current.filter(item=>item!==type))}/>)}<LabToggle label={t("Watched only","Tylko obserwowane")} checked={watchedOnly} onChange={setWatchedOnly}/></fieldset>
        <fieldset><legend>{t("Orbital regimes","Typy orbit")}</legend>{regimes.map(regime=><LabToggle key={regime} label={regime} checked={visibleRegimes.includes(regime)} onChange={value=>setVisibleRegimes(current=>value?[...current,regime]:current.filter(item=>item!==regime))}/>)}</fieldset>
        <fieldset><legend>{t("Scene layers","Warstwy sceny")}</legend>{layerLabels.map(([key,en,pl])=><LabToggle key={key} label={t(en,pl)} checked={layers[key]} onChange={value=>setLayer(key,value)}/>)}</fieldset>
      </div>}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="explorer-tabs" aria-label={t("Camera modes","Tryby kamery")}>{cameraOptions.filter(([id])=>!compact||id!=="top").map(([id,en,pl])=><button key={id} type="button" disabled={(id==="object"||id==="follow")&&!active} aria-pressed={camera.mode===id} onClick={()=>cameraMode(id)}>{t(en,pl)}</button>)}<button type="button" aria-label={t("Reset camera","Reset kamery")} onClick={()=>cameraMode("reset")}><RotateCcw className="size-4"/></button>{compact&&<><button type="button" aria-label={t("Zoom in","Przybliż")} onClick={()=>cameraMode("zoom-in")}><Plus className="size-4"/></button><button type="button" aria-label={t("Zoom out","Oddal")} onClick={()=>cameraMode("zoom-out")}><Minus className="size-4"/></button></>}</div>
        {!compact&&<div className="explorer-tabs" aria-label={t("Visualization mode","Tryb wizualizacji")}>{([["globe","3D Globe","Globus 3D"],["map","Ground Track","Ślad naziemny"],["split","Split View","Widok dzielony"]] as const).map(([id,en,pl])=><button key={id} type="button" aria-pressed={mode===id} onClick={()=>setMode(id)}>{t(en,pl)}</button>)}</div>}
      </div>
    </header>
    {comparePair&&<div className="flex flex-wrap gap-2 px-2"><button className="lab-view-button" type="button" onClick={()=>{choose(objects[0]);cameraMode("follow");}} style={{color:"#67e8f9"}}>{t("Follow A","Śledź A")} · {objects[0].name}</button><button className="lab-view-button" type="button" onClick={()=>{choose(objects[1]);cameraMode("follow");}} style={{color:"#c4b5fd"}}>{t("Follow B","Śledź B")} · {objects[1].name}</button><button className="lab-view-button" type="button" onClick={()=>{setIsolated(false);cameraMode("earth");}}>{t("Both objects","Oba obiekty")}</button><span className="explorer-pill">{t("Current separation","Aktualna odległość")} · {comparisonDistance===null?"—":comparisonDistance.toFixed(2)+" km"}</span></div>}
    {catalogMode&&!catalog&&<LoadState lang={lang} error={catalogError?0:undefined} retry={()=>setCatalogAttempt(value=>value+1)}/>}
    <div className={"explorer-workspace"+(details&&active?" has-details":"")}>
      <div className={"explorer-visuals"+(!compact&&mode==="split"?" is-split":"")}>
        <div className={!compact&&mode==="map"?"hidden":"relative min-w-0"}>
          <EarthOrbitScene entries={rendered} selected={selected} time={time} layers={layers} camera={camera} isolate={isolated} comparePair={comparePair} comparisonIds={comparePair?objects.map(item=>item.noradId):undefined}
            lang={lang} onSelect={ids=>{if(ids.length>1)setCandidates(ids);else{const object=allObjects.find(item=>item.noradId===ids[0]);if(object)choose(object,extra[object.noradId]?.metadata);}}} onHover={setHover} onCount={setMarkerCount} onPerformance={setPerformanceMs}/>
          {hover&&<div className="explorer-hover" style={{left:`min(calc(100% - 180px), ${hover.x+12}px)`,top:`min(calc(100% - 88px), ${hover.y+10}px)`}}><strong>{hover.object.name}</strong><span>NORAD {hover.object.noradId} · {objectTypeLabel(hover.type,lang)}</span><span>{hover.altitude.toFixed(1)} km</span></div>}
          {candidates.length>1&&<div className="explorer-overlap"><div className="flex justify-between gap-2"><strong>{t("Choose overlapping object","Wybierz nakładający się obiekt")}</strong><button className="lab-view-button" onClick={()=>setCandidates([])}>×</button></div>{candidates.map(id=>{const object=allObjects.find(item=>item.noradId===id);return object&&<button key={id} type="button" onClick={()=>choose(object,extra[id]?.metadata)}>{object.name} · {id}</button>;})}</div>}
          {isolated&&<Button className="absolute left-3 top-3" size="sm" onClick={()=>setIsolated(false)}>{t("All objects","Wszystkie obiekty")}</Button>}
        </div>
        {!compact&&mode!=="globe"&&(active?<GroundTrackMap object={active} time={time} lang={lang}/>:<p className="p-4 text-sm text-muted-foreground">{t("Select an object to display its ground track.","Wybierz obiekt, aby wyświetlić ślad naziemny.")}</p>)}
      </div>
      {details&&active&&<SatelliteDetailsPanel compact={compact} key={active.noradId} lang={lang} object={active} metadata={activeMetadata} source={activeExtra?.source??source}
        metadataSource={activeExtra?.metadataSource??source?.metadataSource??undefined} group={activeGroup} state={position} time={time} following={camera.mode==="follow"} isolated={isolated} trajectory={layers.trajectory}
        watched={watchedIds.has(active.noradId)} onWatch={onWatch} onFollow={()=>cameraMode(camera.mode==="follow"?"free":"follow")} onFocus={()=>cameraMode("object")}
        onIsolate={()=>{setIsolated(value=>!value);setLayer("trajectory",true);}} onTrajectory={()=>setLayer("trajectory",!layers.trajectory)}
        onMap={()=>setMode(mode==="map"?"globe":"map")} onClose={()=>setDetails(false)}/>}
    </div>
    <div className="explorer-legend"><div className="flex flex-wrap gap-3">{comparePair?objects.map((item,index)=><span key={item.noradId}><i style={{background:index===0?"#67e8f9":"#c4b5fd"}}/>{index===0?"A":"B"} · {item.name}</span>):<>{types.map(type=><span key={type}><i style={{background:objectColors[type]}}/>{objectTypeLabel(type,lang)}</span>)}<span><i className="bg-yellow-300"/>{t("Selected","Wybrany")}</span></>}</div>
      <p className="text-xs text-muted-foreground">{t("Rendered markers","Renderowane znaczniki")} {markerCount.toLocaleString(lang)} / {rendered.length.toLocaleString(lang)} · {t("Filtered catalog","Katalog po filtrowaniu")} {filteredTotal.toLocaleString(lang)} · {performanceMs.toFixed(1)} ms {t("propagation update","aktualizacja propagacji")}</p>
    </div>
    <div className="explorer-timeline">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={()=>{setPlaying(value=>!value);if(live)setLive(false);}} aria-label={playing?t("Pause","Pauza"):t("Play","Odtwórz")}>{playing?<Pause className="size-4"/>:<Play className="size-4"/>}</Button>
        <Button variant="outline" size="sm" onClick={()=>changeTime(time-900000)}>−15 min</Button>
        <Button variant="outline" size="sm" onClick={()=>changeTime(time+900000)}>+15 min</Button>
        {!timeWindow&&<Button variant="outline" size="sm" onClick={now}>{t("Now","Teraz")}</Button>}
        <button className="lab-view-button" onClick={resetTime} aria-label={t("Reset time","Resetuj czas")}><RotateCcw className="size-4"/></button>
        <select className="lab-select explorer-select" aria-label={t("Simulation speed","Prędkość symulacji")} value={speed} onChange={event=>{setLive(false);setSpeed(Number(event.target.value));}}>{speeds.map(value=><option key={value} value={value}>{value}×</option>)}</select>
        <span className="explorer-pill">{live?t("Current UTC","Bieżący UTC"):t("Simulation","Symulacja")}</span>
        <time className="ml-auto font-mono text-sm text-cyan-200">{formatUtc(time)}</time>
      </div>
      {!compact&&<><LabSlider label={t("Simulation timeline","Oś czasu symulacji")} min={timeWindow?.start??anchor-dayMs*7} max={timeWindow?.end??anchor+dayMs*7} step={timeWindow?1000:60000} value={Math.max(timeWindow?.start??anchor-dayMs*7,Math.min(timeWindow?.end??anchor+dayMs*7,time))} format={formatUtc} onChange={changeTime} limits={false}/>
      <form className="flex flex-wrap items-center gap-2" onSubmit={event=>{event.preventDefault();const value=parseUtc(dateDraft);if(Number.isFinite(value)){setAnchor(value);changeTime(value);setDateDraft("");}}}>
        <label className="flex flex-wrap items-center gap-2 text-xs">{t("Date and time (UTC)","Data i czas (UTC)")}<input type="datetime-local" className="explorer-input" value={dateDraft||new Date(time).toISOString().slice(0,16)} onChange={event=>setDateDraft(event.target.value)}/></label>
        <Button size="sm" variant="outline" type="submit">{t("Set time","Ustaw czas")}</Button>
      </form></>}
      <p className="text-xs text-muted-foreground">{t("SGP4 modeled positions, not direct measurements. Propagation is limited to ±7 days around each element epoch.","Modelowane pozycje SGP4. Propagacja jest ograniczona do ±7 dni od epoki elementów.")}</p>
    </div>
    {!compact&&active&&<div className="explorer-analytics"><LabToggle label={t("Orbital telemetry charts","Wykresy telemetrii orbitalnej")} checked={charts} onChange={setCharts}/>{charts&&<div className="grid gap-3 lg:grid-cols-2">{([["altitude","Altitude","Wysokość","km"],["speed","Speed","Prędkość","km/s"],["latitude","Latitude","Szerokość geograficzna","°"],["longitude","Longitude","Długość geograficzna","°"]] as const).map(([key,en,pl,unit])=><Series key={key} rows={profile} title={t("Modeled "+en,pl+" · model SGP4")} value={key} unit={unit}/>)}</div>}</div>}
    {variant==="compact"&&<Link className="overview-action" to={"/satellites/tracker?"+new URLSearchParams({group:activeGroup,...(selected?{id:String(selected)}:{}),regimes:visibleRegimes.join(","),types:visibleTypes.join(","),camera:camera.mode})}>{t("Open satellite explorer","Otwórz eksplorator satelitów")}</Link>}
    {comparePair&&<p className="px-3 pb-3 text-xs text-pink-300">{t("Comparison trajectory","Trajektoria porównawcza")} · {objects.find(item=>item.noradId!==selected)?.name}</p>}
  </section>;
}
