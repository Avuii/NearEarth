import { useEffect,useMemo,useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeftRight, Target } from "lucide-react";
import { Card } from "../components/ui/card";
import { Button } from "../components/ui/button";
import type { Language } from "../lib/i18n";
import { SatelliteGroupSelect,SatelliteSearchSelect } from "./satellite-search-select";
import { getSatellite } from "./satellite-api";
import { formatUtc,LoadState,PageTitle,SourceLine,tr,useLoad } from "./shared";
import { type Elements, makeOrbit, relativeStateAt, screenConjunction } from "./orbits";
import { OrbitPreview } from "./orbit-preview";
import { Series } from "./series";
import type { ConjunctionRequest } from "./conjunction.worker";

type ObjectSelection={id:string;group:string;object?:Elements};
type Request={a:number;b:number;groupA:string;groupB:string;start:number;end:number;threshold:number};
type Result=NonNullable<ReturnType<typeof screenConjunction>>;
const validId=(value:string)=>/^[1-9][0-9]{0,8}$/.test(value);
const utcInput=(time:number)=>new Date(time).toISOString().slice(0,16);

function ObjectPanel({selection,onChange,lang,side}:{selection:ObjectSelection;onChange:(value:ObjectSelection)=>void;lang:Language;side:"A"|"B"}) {
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  const [lookup,setLookup]=useState(selection.id);
  // Searching picks a catalog object directly; manual input is resolved after confirmation.
  useEffect(()=>{setLookup(selection.id);},[selection.group,selection.object]);
  const load=useLoad(validId(lookup)&&!selection.object?lookup+":"+selection.group:"idle",()=>validId(lookup)&&!selection.object?getSatellite(Number(lookup),selection.group):Promise.resolve(null));
  const object=selection.object??(load.data?.data.noradId===Number(selection.id)?load.data.data:undefined);
  return <Card className={"solar-panel conjunction-object conjunction-"+side.toLowerCase()}><h2 className="font-semibold">{t("Object","Obiekt")} {side}</h2><SatelliteGroupSelect group={selection.group} onChange={group=>onChange({...selection,group,object:undefined})} lang={lang} label={t("Catalog group "+side,"Grupa katalogowa "+side)}/>
    <SatelliteSearchSelect group={selection.group} lang={lang} label={t("Search object "+side,"Szukaj obiektu "+side)} onSelect={(object,group)=>onChange({id:String(object.noradId),group,object})}/>
    <label className="solar-field">{side==="A"?t("First NORAD ID","Pierwszy numer NORAD"):t("Second NORAD ID","Drugi numer NORAD")}<div className="flex gap-2"><input className="explorer-input" type="number" min={1} max={999999999} required value={selection.id} onChange={event=>onChange({...selection,id:event.target.value,object:undefined})} onBlur={()=>setLookup(selection.id)}/><button type="button" className="lab-view-button" disabled={!validId(selection.id)} onClick={()=>setLookup(selection.id)}>{t("Load","Pobierz")}</button></div></label>
    {object?<div className="explorer-stat"><strong>{object.name}</strong><span>NORAD {object.noradId} · {object.regime} · {object.inclination.toFixed(1)}°</span><span>{t("Epoch","Epoka")} {formatUtc(object.epochUtc)}</span></div>:load.error!==undefined?<p className="text-xs text-amber-300">{t("Object unavailable.","Obiekt niedostępny.")}</p>:<p className="text-xs text-muted-foreground">{t("Select an object to display its elements.","Wybierz obiekt, aby wyświetlić jego elementy.")}</p>}
  </Card>;
}
function thresholdIntervals(samples:Result["samples"],threshold:number) {
  const intervals:{start:number;end:number}[]=[];
  let start:number|null=samples[0]?.separation<=threshold?samples[0].time:null;
  for(let i=1;i<samples.length;i++){
    const a=samples[i-1],b=samples[i];
    if((a.separation<=threshold)===(b.separation<=threshold))continue;
    const crossing=a.time+(b.time-a.time)*(threshold-a.separation)/(b.separation-a.separation);
    if(b.separation<=threshold)start=crossing;
    else if(start!==null){intervals.push({start,end:crossing});start=null;}
  }
  if(start!==null)intervals.push({start,end:samples.at(-1)!.time});
  return intervals;
}
function chartSamples(result:Result) {
  const step=Math.max(1,Math.ceil(result.samples.length/600));
  const rows=[];
  for(let i=0;i<result.samples.length;i+=step){const bucket=result.samples.slice(i,i+step);rows.push(bucket.reduce((a,b)=>a.separation<b.separation?a:b),bucket.reduce((a,b)=>a.separation>b.separation?a:b));}
  rows.push({time:result.time,separation:result.separation,relativeSpeed:result.relativeSpeed});
  return [...new Map(rows.map(row=>[row.time,row])).values()].sort((a,b)=>a.time-b.time);
}
export function OrbitalConjunctionAnalyzer({lang}:{lang:Language}) {
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  const [first,setFirst]=useState<ObjectSelection>({id:"25544",group:"stations"});
  const [second,setSecond]=useState<ObjectSelection>({id:"",group:"active"});
  const [start,setStart]=useState(()=>utcInput(Date.now())),[hours,setHours]=useState("12"),[threshold,setThreshold]=useState("10");
  const [request,setRequest]=useState<Request>();
  const [calculation,setCalculation]=useState<{request:Request;result:Result|null;failed?:boolean}>();
  const [time,setTime]=useState(Date.now);
  const [error,setError]=useState("");
  const load=useLoad(request,()=>request?Promise.all([getSatellite(request.a,request.groupA),getSatellite(request.b,request.groupB)]):Promise.resolve(null));
  const data=load.data;
  useEffect(()=>{
    if(!data||!request)return;
    const worker=new Worker(new URL("./conjunction.worker.ts",import.meta.url),{type:"module"});
    worker.onmessage=({data:result}:MessageEvent<Result|null>)=>{setCalculation({request,result});if(result)setTime(result.time);worker.terminate();};
    worker.onerror=()=>{setCalculation({request,result:null,failed:true});worker.terminate();};
    worker.postMessage({first:data[0].data,second:data[1].data,start:request.start,end:request.end} satisfies ConjunctionRequest);
    return()=>worker.terminate();
  },[data,request]);
  const result=calculation?.request===request?calculation?.result:undefined;
  const objects=useMemo(()=>data?.map(item=>item.data)??[],[data]);
  const orbits=useMemo(()=>objects.map(makeOrbit),[objects]);
  const current=orbits.length===2?relativeStateAt(orbits[0],orbits[1],time):null;
  const profile=useMemo(()=>result?chartSamples(result):[],[result]);
  const intervals=useMemo(()=>result&&request?thresholdIntervals(result.samples,request.threshold):[],[result,request]);
  const window=useMemo(()=>request?{start:request.start,end:request.end}:undefined,[request]);
  return <div className="space-y-4"><PageTitle title={t("Orbital Conjunction Analyzer","Analizator koniunkcji orbitalnych")} description={t("Compare two SGP4 trajectories and examine modeled geometric separation.","Porównaj dwie trajektorie SGP4 i przeanalizuj modelowaną odległość geometryczną.")}/>
    <form className="space-y-3" onSubmit={event=>{event.preventDefault();const begin=Date.parse(start+"Z"),duration=Number(hours),limit=Number(threshold);if(!validId(first.id)||!validId(second.id)||first.id===second.id||!Number.isFinite(begin)||duration<1||duration>24||!Number.isFinite(duration)||limit<.1||limit>10000||!Number.isFinite(limit)){setError(t("Choose two distinct valid objects, 1–24 hours and a valid threshold.","Wybierz dwa różne poprawne obiekty, 1–24 godziny i prawidłowy próg."));return;}setError("");setCalculation(undefined);setRequest({a:Number(first.id),b:Number(second.id),groupA:first.group,groupB:second.group,start:begin,end:begin+duration*3600000,threshold:limit});}}>
      <div className="grid gap-3 md:grid-cols-[1fr_auto_1fr] items-start"><ObjectPanel selection={first} onChange={setFirst} lang={lang} side="A"/><button type="button" className="lab-view-button self-center justify-center" aria-label={t("Swap objects","Zamień obiekty")} onClick={()=>{setFirst(second);setSecond(first);}}><ArrowLeftRight className="size-4"/></button><ObjectPanel selection={second} onChange={setSecond} lang={lang} side="B"/></div>
      <Card className="solar-panel"><h2 className="font-semibold">{t("Analysis parameters","Parametry analizy")}</h2><div className="grid gap-3 md:grid-cols-3"><label className="solar-field">{t("Start (UTC)","Początek (UTC)")}<input type="datetime-local" value={start} required className="explorer-input" onChange={event=>setStart(event.target.value)}/></label>
        <label className="solar-field">{t("Window (hours)","Przedział (godziny)")}<input type="number" value={hours} min={1} max={24} required className="explorer-input" onChange={event=>setHours(event.target.value)}/></label>
        <label className="solar-field">{t("Threshold (km)","Próg (km)")}<input type="number" min={.1} max={10000} step="any" value={threshold} required className="explorer-input" onChange={event=>setThreshold(event.target.value)}/></label></div>
        <div className="flex flex-wrap gap-2"><Button type="submit">{t("Compare","Porównaj")}</Button><span className="self-center text-xs text-muted-foreground">{t("10-second sampling and local minimum refinement","Próbkowanie co 10 sekund i lokalne doprecyzowanie minimum")}</span></div>
        {error&&<p role="alert" className="text-sm text-amber-300">{error}</p>}</Card>
    </form>
    {!request&&<Card className="solar-panel"><p className="text-sm text-muted-foreground">{t("Select two different objects to begin the educational analysis.","Wybierz dwa różne obiekty, aby rozpocząć analizę edukacyjną.")}</p></Card>}
    {request&&!data&&<LoadState lang={lang} {...load}/>}
    {request&&data&&<>{data.map((item,index)=><div key={index}><p className="text-sm">{index===0?"A":"B"} · {item.data.name} · {t("Element epoch","Epoka elementów")} {formatUtc(item.data.epochUtc)}</p><SourceLine source={item} lang={lang} name="CelesTrak GP"/></div>)}
      {result===undefined?<p role="status">{t("Calculating geometric separation…","Obliczanie odległości geometrycznej…")}</p>:result===null?<p role="status" className="solar-empty">{calculation?.failed?t("Analysis failed.","Analiza nie powiodła się."):t("Choose a window within seven days of both orbital epochs.","Wybierz przedział w granicach siedmiu dni od obu epok orbitalnych.")}</p>:<>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{[[t("Minimum separation","Minimalna odległość"),result.separation.toFixed(3)+" km"],["TCA",formatUtc(result.time)],[t("Relative speed","Prędkość względna"),result.relativeSpeed.toFixed(3)+" km/s"],[t("Threshold intervals","Przedziały poniżej progu"),String(intervals.length)]].map(([label,value])=><Card className="solar-telemetry" key={label}><span>{label}</span><strong>{value}</strong></Card>)}</div>
        <Card className="solar-panel"><div className="flex flex-wrap justify-between items-center gap-2"><div><h2 className="font-semibold">{t("Separation profile","Profil odległości")}</h2><p className="text-xs text-muted-foreground">{t("Select a point on the chart to change the simulation time.","Wybierz punkt na wykresie, aby zmienić czas symulacji.")}</p></div><button type="button" className="lab-view-button" onClick={()=>setTime(result.time)}><Target className="size-4"/>{t("Go to TCA","Przejdź do TCA")}</button></div>
          <div className="flex flex-wrap gap-2"><span className="explorer-pill">{t("Current separation","Aktualna odległość")} · {current?current.separation.toFixed(3)+" km":"—"}</span><span className="explorer-pill">{formatUtc(time)}</span><span className="explorer-pill text-yellow-300">TCA</span><span className="explorer-pill text-violet-300">{t("Simulation time","Czas symulacji")}</span><span className="explorer-pill text-red-300">{t("Threshold","Próg")} {request.threshold} km</span></div>
          <Series title={t("Geometric separation (UTC)","Odległość geometryczna (UTC)")} rows={profile} value="separation" unit="km" referenceX={result.time} secondReferenceX={time} referenceY={request.threshold} onSelectTime={setTime} lang={lang}/>
          {intervals.length>0&&<details><summary className="cursor-pointer text-sm text-cyan-300">{t("Estimated intervals below threshold","Szacowane przedziały poniżej progu")} · {intervals.length}</summary>{intervals.slice(0,20).map(interval=><p key={interval.start} className="text-xs text-muted-foreground">{formatUtc(interval.start)} – {formatUtc(interval.end)}</p>)}{intervals.length>20&&<p className="text-xs">{t("Additional intervals in the profile","Dodatkowe przedziały na wykresie")}</p>}</details>}
        </Card>
        <OrbitPreview lang={lang} objects={objects} initialTime={result.time} controlledTime={time} onTimeChange={setTime} timeWindow={window}/>
        <p className="text-xs text-muted-foreground">{t("Analysis window","Przedział analizy")} · {formatUtc(request.start)} – {formatUtc(request.end)} · {t("Distance threshold","Próg odległości")} {request.threshold} km</p>
      </>}
    </>}
    <Card className="solar-panel"><h2 className="font-semibold">{t("Model limitations","Ograniczenia modelu")}</h2><p className="text-sm text-muted-foreground">{t("The result estimates geometric proximity from SGP4 and GP elements. Short minima can still be missed. GP elements contain no covariance and cannot determine collision probability or justify avoidance maneuvers.","Wynik szacuje geometryczną bliskość na podstawie SGP4 i elementów GP. Krótkie minima nadal mogą zostać pominięte. Elementy GP nie zawierają kowariancji i nie wyznaczają prawdopodobieństwa kolizji ani potrzeby manewru unikowego.")}</p><Link className="text-cyan-300 text-sm" to="/education/satellites">{t("Conjunctions, TCA and SGP4","Koniunkcje, TCA i SGP4")}</Link></Card>
  </div>;
}
