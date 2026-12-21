import { useEffect, useState } from "react";
import { Link,useSearchParams } from "react-router-dom";
import { CalendarDays, Clock, Copy, MapPin, Orbit, Star, X } from "lucide-react";
import type { Language } from "../lib/i18n";
import { Card } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { LabSlider,LabToggle } from "./simulation-controls";
import { SatelliteGroupSelect,SatelliteSearchSelect } from "./satellite-search-select";
import { ObservationLocationSelector,ObservationMap,readObservationLocation,saveObservationLocation,validLocation } from "./observation-location";
import { getCatalog,getSatellite,type WatchedSatellite } from "./satellite-api";
import { addPassReminder, usePreferences } from "./monitoring-alerts";
import { getAlertSubscription, scheduleSatellitePass, type AlertSubscription, type SatellitePassReminder } from "../services/nearEarthApi";
import { dayMs,type Elements } from "./orbits";
import { SkyPlot } from "./sky-plot";
import { GroundTrackMap } from "./ground-track";
import { formatUtc,LoadState,PageTitle,SourceLine,tr,useLoad,type Source } from "./shared";
import type { ScreeningRequest,ScreeningResult } from "./pass-screening.worker";

const utcInput=(time:number)=>new Date(time).toISOString().slice(0,16);
type SelectedSatellite={id:number;name:string;group:string};
type PlannerRequest=Omit<ScreeningRequest,"objects">&{ids:number[];group:string;sampleSize:number;groupsById:Record<number,string>};
type Pass=ScreeningResult["passes"][number];
const maxObjects=32;
const validId=(value:string)=>/^[1-9][0-9]{0,8}$/.test(value);
function icsPass(pass:Pass) {
  const clean=(text:string)=>text.replace(/\\/g,"\\\\").replace(/\r?\n/g,"\\n").replace(/,/g,"\\,").replace(/;/g,"\\;");
  const timestamp=(value:number)=>new Date(value).toISOString().replace(/[-:]|\.\d{3}/g,"");
  const content=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//NearEarth//Satellite pass//EN","BEGIN:VEVENT",
    "UID:"+pass.object.noradId+"-"+pass.rise+"@nearearth","DTSTAMP:"+timestamp(Date.now()),"DTSTART:"+timestamp(pass.rise),"DTEND:"+timestamp(pass.set),
    "SUMMARY:"+clean(pass.object.name+" · modeled satellite pass"),"DESCRIPTION:"+clean("SGP4 geometric prediction; peak "+formatUtc(pass.peak)+", elevation "+pass.elevation.toFixed(1)+"°"),"END:VEVENT","END:VCALENDAR"].join("\r\n");
  const url=URL.createObjectURL(new Blob([content],{type:"text/calendar;charset=utf-8"}));
  const anchor=document.createElement("a");anchor.href=url;anchor.download="nearearth-pass-"+pass.object.noradId+".ics";anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function PassCard({pass,lang,group,scheduled,onReminder,onSelect,watched,onWatch,localTime,emailReminder,emailBusy,onEmailReminder,remoteChannels}:{pass:Pass;lang:Language;group:string;scheduled:boolean;onReminder:()=>void;onSelect:()=>void;watched:boolean;onWatch?:(item:WatchedSatellite)=>void;localTime:boolean;emailReminder?:SatellitePassReminder;emailBusy:boolean;onEmailReminder?:()=>void;remoteChannels:boolean}) {
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  const fmt=(time:number)=>localTime?new Date(time).toLocaleString(lang,{year:"numeric",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit",timeZoneName:"short"}):formatUtc(time);
  const [copied,setCopied]=useState(false);
  return <Card className="solar-panel pass-card"><div className="flex items-start justify-between gap-2"><div><p className="text-xs text-cyan-300">NORAD {pass.object.noradId}</p><h3 className="font-semibold">{pass.object.name}</h3></div><span className="explorer-pill" style={{color:pass.visible?"#86efac":"#a5a8bf"}}>{pass.visible?t("Optical potential","Możliwa widoczność"):t("Geometric","Geometryczny")}</span></div>
    <div className="grid gap-2 grid-cols-2"><div className="explorer-stat"><span>{t("Maximum elevation","Maksymalna elewacja")}</span><strong>{pass.elevation.toFixed(1)}°</strong></div><div className="explorer-stat"><span>{t("Duration","Czas trwania")}</span><strong>{((pass.set-pass.rise)/60000).toFixed(1)} min</strong></div></div>
    <div className="pass-times">{[[t("Rise","Początek"),pass.rise,pass.riseAzimuth],[t("Peak","Maksimum"),pass.peak,pass.azimuth],[t("Set","Koniec"),pass.set,pass.setAzimuth]].map(([label,time,az])=><div key={String(label)}><span>{label}</span><strong>{fmt(Number(time))}</strong><small>{az===null?"—":Number(az).toFixed(1)+"° az"}</small></div>)}</div>
    <p className="text-xs text-muted-foreground">{t("Element epoch","Epoka elementów")} · {formatUtc(pass.object.epochUtc)}</p><p className="text-xs text-muted-foreground">{pass.visible?t("Sunlit satellite and Sun below −6° at peak.","Satelita oświetlony i Słońce poniżej −6° w maksimum."):t("Daylight or shadow at peak.","Dzień lub cień w maksimum.")} {pass.clipped&&t("Partial pass.","Fragment przelotu.")}</p>
    <div className="flex flex-wrap gap-1"><button className="lab-view-button" type="button" onClick={onSelect}><Orbit className="size-4"/>{t("Sky trajectory","Trajektoria na niebie")}</button><Link className="lab-view-button" to={"/satellites/tracker?"+new URLSearchParams({group,id:String(pass.object.noradId),time:new Date(pass.peak).toISOString()})}>{t("Orbital explorer","Eksplorator orbit")}</Link>
      <button className="lab-view-button" type="button" onClick={()=>icsPass(pass)}><CalendarDays className="size-4"/>ICS</button>
      {onWatch&&<button className="lab-view-button" type="button" aria-pressed={watched} onClick={()=>onWatch({id:pass.object.noradId,name:pass.object.name,group,updatedAt:new Date().toISOString()})}><Star className="size-4"/>{watched?t("Unwatch","Usuń z obserwowanych"):t("Watch","Obserwuj")}</button>}
      <button className="lab-view-button" type="button" onClick={async()=>{try{await navigator.clipboard.writeText(pass.object.name+" · "+formatUtc(pass.rise)+" – "+formatUtc(pass.set)+" · "+pass.elevation.toFixed(1)+"°");setCopied(true);}catch{setCopied(false);}}}><Copy className="size-4"/>{copied?t("Copied","Skopiowano"):t("Copy","Kopiuj")}</button>
      {!pass.clipped&&pass.rise>Date.now()&&<><Button size="sm" variant="outline" type="button" disabled={scheduled} onClick={onReminder}>{scheduled?t("Reminder set","Ustawiono przypomnienie"):t("Set in-app reminder","Ustaw przypomnienie")}</Button>
        {onEmailReminder&&<Button size="sm" variant="outline" type="button" disabled={emailBusy || emailReminder?.status === "pending" || emailReminder?.status === "sent" || emailReminder?.status === "partial"} onClick={onEmailReminder}>
          {emailReminder?.status === "sent" ? t("Reminder accepted","Przypomnienie zaakceptowane") : emailReminder?.status === "partial" ? t("Partially accepted","Częściowo zaakceptowano") : emailReminder?.status === "pending" ? (remoteChannels ? t("Server reminder scheduled","Przypomnienie zaplanowane") : t("Email scheduled","E-mail zaplanowany")) : (remoteChannels ? t("Schedule server reminder","Zaplanuj przypomnienie serwerowe") : t("Schedule email reminder","Zaplanuj e-mail"))}
        </Button>}</>}</div>
  </Card>;
}

export function SatelliteObservationPlanner({lang,watched=[],onWatch}:{lang:Language;watched?:WatchedSatellite[];onWatch?:(item:WatchedSatellite)=>void}) {
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  const [params]=useSearchParams();
  const first=params.get("id")??"25544";
  const [group,setGroup]=useState(params.get("group")??(first==="25544"?"stations":"active"));
  const [id,setId]=useState(first);
  const [selectedLabels,setSelectedLabels]=useState<Record<number,SelectedSatellite>>(first==="25544"?{25544:{id:25544,name:"ISS",group:params.get("group")??"stations"}}:{});
  const [advanced,setAdvanced]=useState(false),[groupSample,setGroupSample]=useState(false),[sampleSize,setSampleSize]=useState("12");
  const [location,setLocation]=useState(()=>{const base=readObservationLocation();return params.has("lat")||params.has("lon")?{name:t("Custom location","Własna lokalizacja"),lat:params.get("lat")??base.lat,lon:params.get("lon")??base.lon}:base;});
  const [showMap,setShowMap]=useState(false);
  const [min,setMin]=useState(10),[from,setFrom]=useState(()=>utcInput(Date.now())),[to,setTo]=useState(()=>utcInput(Date.now()+dayMs));
  const [request,setRequest]=useState<PlannerRequest|null>(null);
  const [calculation,setCalculation]=useState<{request:PlannerRequest;result?:ScreeningResult}|null>(null);
  const [error,setError]=useState(""),[presetStatus,setPresetStatus]=useState("");
  const [selected,setSelected]=useState<Pass|null>(null);
  const [detailView,setDetailView]=useState<"sky"|"ground">("sky");
  const [calendarDay,setCalendarDay]=useState(""),[filterSatellite,setFilterSatellite]=useState(""),[optical,setOptical]=useState(false),[sort,setSort]=useState("time"),[view,setView]=useState<"cards"|"table">("cards"),[localTime,setLocalTime]=useState(false),[page,setPage]=useState(1);
  const [now,setNow]=useState(Date.now);
  const monitoring = usePreferences();
  const [emailSubscription, setEmailSubscription] = useState<AlertSubscription | null>(null);
  const remoteChannels = Boolean(emailSubscription?.pushEnabled || emailSubscription?.smsEnabled);
  const hasServerChannel = Boolean(emailSubscription?.enabled && (remoteChannels || emailSubscription.settings.emailEnabled !== false));
  const [emailBusy, setEmailBusy] = useState(false);
  const [emailError, setEmailError] = useState(false);
  useEffect(() => {
    let active = true;
    const subscriptionId = localStorage.getItem("nearearth-alert-subscription");
    if (subscriptionId) void getAlertSubscription(subscriptionId).then(subscription => {
      if (active) setEmailSubscription(subscription);
    }).catch(() => { if (active) setEmailError(true); });
    return () => { active = false; };
  }, []);
  async function scheduleEmail(pass: Pass) {
    if (!emailSubscription || !hasServerChannel || emailBusy) return;
    setEmailBusy(true);
    setEmailError(false);
    try {
      const start = await scheduleSatellitePass(emailSubscription.id, pass.object.noradId, pass.object.name, pass.rise);
      setEmailSubscription(current => current ? { ...current, passReminders: [...(current.passReminders ?? []).filter(item => item.id !== start.id), start] } : current);
    } catch { setEmailError(true); }
    finally { setEmailBusy(false); }
  }
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),1000);return()=>window.clearInterval(timer);},[]);
  const ids=id.split(",").map(value=>value.trim()).filter(validId).map(Number);
  const add=(item:SelectedSatellite)=>{setSelectedLabels(current=>({...current,[item.id]:item}));setId(current=>{const values=current.split(",").map(value=>value.trim()).filter(validId);return [...new Set([...values,String(item.id)])].slice(0,maxObjects).join(",");});};
  const addFromCatalog=(object:Elements,sourceGroup:string)=>add({id:object.noradId,name:object.name,group:sourceGroup});
  const preset=async(noradId:number,sourceGroup:string)=>{setPresetStatus(t("Checking catalog…","Sprawdzanie katalogu…"));try{const result=await getCatalog(new URLSearchParams({group:sourceGroup,q:String(noradId),size:"10"}).toString());const object=result.items.find(item=>item.noradId===noradId);if(object){addFromCatalog(object,sourceGroup);setPresetStatus("");}else setPresetStatus(t("Preset unavailable in catalog.","Preset niedostępny w katalogu."));}catch{setPresetStatus(t("Catalog source unavailable.","Źródło katalogu niedostępne."));}};
  const key=request?JSON.stringify([request.group,request.ids,request.sampleSize,request.groupsById]):"idle";
  const load=useLoad(key,async()=>{
    if(!request)return null;
    const batches=new Map<string,number[]>();
    for(const noradId of request.ids){const sourceGroup=request.groupsById[noradId]??request.group;batches.set(sourceGroup,[...(batches.get(sourceGroup)??[]),noradId]);}
    if(!request.ids.length)batches.set(request.group,[]);
    const jobs=await Promise.allSettled([...batches].map(async([sourceGroup,list])=>{
      if(list.length===1){const data=await getSatellite(list[0],sourceGroup);return {source:data as Source,objects:[data.data]};}
      const filters=new URLSearchParams({group:sourceGroup,size:String(list.length||request.sampleSize),sort:"epoch"});if(list.length)filters.set("noradIds",list.join(","));
      const data=await getCatalog(filters.toString());return {source:data as Source,objects:data.items};
    }));
    const good=jobs.flatMap(job=>job.status==="fulfilled"?[job.value]:[]);
    if(!good.length)throw new Error("Sources unavailable");
    return {sources:good.map(item=>item.source),objects:good.flatMap(item=>item.objects),partial:good.length!==jobs.length};
  });
  const snapshot=load.data;
  useEffect(()=>{
    if(!snapshot||!request)return;
    const worker=new Worker(new URL("./pass-screening.worker.ts",import.meta.url),{type:"module"});
    worker.onmessage=({data}:MessageEvent<ScreeningResult>)=>{setCalculation({request,result:data});worker.terminate();};
    worker.onerror=()=>{setCalculation({request});worker.terminate();};
    worker.postMessage({...request,objects:snapshot.objects} satisfies ScreeningRequest);return()=>worker.terminate();
  },[snapshot,request]);
  const screening=calculation?.request===request?calculation?.result:undefined;
  const passes=screening?.passes??[];
  const days=[...new Set(passes.map(pass=>utcInput(pass.peak).slice(0,10)))];
  const visiblePasses=passes.filter(pass=>(!calendarDay||utcInput(pass.peak).startsWith(calendarDay))&&(!filterSatellite||pass.object.noradId===Number(filterSatellite))&&(!optical||pass.visible))
    .sort((a,b)=>sort==="elevation"?b.elevation-a.elevation:a.rise-b.rise);
  const pageCount=Math.max(1,Math.ceil(visiblePasses.length/12)),currentPage=Math.min(page,pageCount);
  const next=passes.find(pass=>!pass.clipped&&pass.rise>now);
  const missing=request?.ids.filter(noradId=>snapshot&&!snapshot.objects.some(object=>object.noradId===noradId));
  const groupFor=(pass:Pass)=>request?.groupsById[pass.object.noradId]??request?.group??group;
  const emailReminderFor = (pass: Pass) => emailSubscription?.passReminders?.find(item => item.noradId === pass.object.noradId && Math.round(Date.parse(item.riseAtUtc) / 60000) === Math.round(pass.rise / 60000));
  const inAppScheduled = (pass: Pass) => {const key = `${pass.object.noradId}:${Math.round(pass.rise / 60000)}`;return monitoring.reminders.some(item => item.id === key) || monitoring.notices.some(item => item.id === "pass:" + key);};
  const submit=()=>{
    const values=id.split(",").map(value=>value.trim());
    const begin=Date.parse(from+"Z"),end=Date.parse(to+"Z");
    if(!groupSample&&(values.length>maxObjects||values.some(value=>!validId(value)))){setError(t("Enter up to 32 valid NORAD IDs separated by commas.","Wpisz do 32 poprawnych numerów NORAD oddzielonych przecinkami."));return;}
    if(!validLocation(location)||!Number.isFinite(begin+end)||end<=begin||end-begin>3*dayMs||min<0||min>=90){setError(t("Enter a valid location, elevation and window up to 72 hours.","Podaj poprawną lokalizację, elewację i przedział do 72 godzin."));return;}
    setError("");setSelected(null);setCalendarDay("");setPage(1);setFilterSatellite("");saveObservationLocation(location);
    setRequest({ids:groupSample?[]:[...new Set(values.map(Number))],group,sampleSize:Math.min(maxObjects,Math.max(1,Number(sampleSize)||1)),groupsById:Object.fromEntries(Object.values(selectedLabels).map(item=>[item.id,item.group])),lat:Number(location.lat),lon:Number(location.lon),min,from:begin,to:end});
  };
  return <div className="space-y-4"><PageTitle title={t("Pass predictions","Prognozy przelotów")} description={t("Plan geometric satellite passes and inspect their predicted local sky trajectories.","Zaplanuj geometryczne przeloty satelitów i sprawdź ich przewidywane trajektorie na lokalnym niebie.")}/>
    <Card className="solar-panel"><div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">{t("Server pass reminders", "Serwerowe przypomnienia o przelotach")}</h2><p className="text-xs text-muted-foreground">{hasServerChannel ? t("Schedule a predicted pass reminder. The server uses your enabled channels up to 30 minutes beforehand, even when the browser is closed.", "Zaplanuj przypomnienie o prognozowanym przelocie. Serwer użyje aktywnych kanałów do 30 minut przed początkiem, także po zamknięciu przeglądarki.") : t("Enable a notification channel and server monitoring to schedule reminders.", "Włącz kanał powiadomień i monitoring serwerowy, aby planować przypomnienia.")}</p></div><Link className="lab-view-button" to="/alerts/subscriptions">{t("Manage subscriptions", "Zarządzaj subskrypcjami")}</Link></div>{emailError&&<p role="alert" className="text-sm text-amber-300">{t("Server reminder service unavailable or subscription limit reached.", "Usługa przypomnień serwerowych jest niedostępna lub osiągnięto limit subskrypcji.")}</p>}</Card>
    <form className="space-y-3" onSubmit={event=>{event.preventDefault();submit();}}>
    <div className="science-workspace"><Card className="solar-panel"><h2 className="font-semibold">{t("Select satellites","Wybierz satelity")}</h2><SatelliteGroupSelect group={group} onChange={setGroup} lang={lang}/>
      <LabToggle label={t("Sample a source group","Próbka grupy źródłowej")} checked={groupSample} onChange={setGroupSample}/>
      {groupSample?<label className="solar-field">{t("Number of newest element sets","Liczba najnowszych zestawów elementów")}<input type="number" min={1} max={maxObjects} required className="explorer-input" value={sampleSize} onChange={event=>setSampleSize(event.target.value)}/></label>:<>
        <SatelliteSearchSelect group={group} lang={lang} label={t("Search satellites","Szukaj satelitów")} onSelect={addFromCatalog}/>
        <div className="flex flex-wrap gap-1">{ids.map(value=><span className="explorer-pill" key={value}>{selectedLabels[value]?.name??"NORAD "+value}<button type="button" aria-label={t("Remove "+value,"Usuń "+value)} onClick={()=>setId(current=>current.split(",").filter(item=>Number(item)!==value).join(","))}><X className="size-3"/></button></span>)}</div>
        <div className="flex flex-wrap gap-1"><button className="lab-view-button" type="button" onClick={()=>void preset(25544,"stations")}>ISS</button><button className="lab-view-button" type="button" onClick={()=>void preset(48274,"stations")}>Tiangong</button><button className="lab-view-button" type="button" onClick={()=>void preset(20580,"active")}>Hubble</button><button className="lab-view-button" type="button" disabled={!watched.length} onClick={()=>watched.slice(0,maxObjects).forEach(item=>add(item))}><Star className="size-4"/>{t("Watched satellites","Obserwowane satelity")}</button></div>
        {presetStatus&&<p role="status" className="text-xs text-muted-foreground">{presetStatus}</p>}
        <LabToggle label={t("Advanced NORAD input","Zaawansowane identyfikatory NORAD")} checked={advanced} onChange={setAdvanced}/>
        {advanced&&<label className="solar-field">{t("NORAD IDs (comma-separated)","Numery NORAD (po przecinku)")}<input className="explorer-input" maxLength={350} required value={id} onChange={event=>{setId(event.target.value);setSelectedLabels({});}}/></label>}
      </>}
      <p className="text-xs text-muted-foreground">{t("Up to 32 objects. Data are retrieved from CelesTrak GP.","Do 32 obiektów. Dane pobierane z CelesTrak GP.")}</p></Card>
      <Card className="solar-panel"><h2 className="font-semibold flex items-center gap-2"><MapPin className="size-4 text-cyan-300"/>{t("Observation location","Lokalizacja obserwacji")}</h2><ObservationLocationSelector lang={lang} location={location} onChange={setLocation}/><button type="button" className="lab-view-button" onClick={()=>setShowMap(value=>!value)} aria-expanded={showMap}>{t("Select on map","Wybierz na mapie")}</button>{showMap&&<ObservationMap lang={lang} location={location} onChange={setLocation}/>}</Card>
    </div>
    <Card className="solar-panel"><h2 className="font-semibold">{t("Prediction window","Przedział prognozy")}</h2><div className="explorer-tabs w-fit">{[24,48,72].map(hours=><button type="button" key={hours} onClick={()=>{const time=Date.now();setFrom(utcInput(time));setTo(utcInput(time+hours*3600000));}}>{hours} h</button>)}</div>
      <div className="grid gap-3 md:grid-cols-3"><label className="solar-field">{t("Start (UTC)","Początek (UTC)")}<input className="explorer-input" type="datetime-local" value={from} required onChange={event=>setFrom(event.target.value)}/></label><label className="solar-field">{t("End (UTC)","Koniec (UTC)")}<input className="explorer-input" type="datetime-local" value={to} required onChange={event=>setTo(event.target.value)}/></label><LabSlider label={t("Minimum elevation (°)","Minimalna elewacja (°)")} min={0} max={89} value={min} onChange={setMin} format={value=>value+"°"}/></div>
      <div className="flex gap-2 items-center"><Button type="submit">{t("Calculate","Oblicz")}</Button><span className="text-xs text-muted-foreground">{t("Input in UTC · predictions use SGP4","Dane wejściowe w UTC · prognozy SGP4")}</span></div>{error&&<p role="alert" className="text-sm text-amber-300">{error}</p>}</Card>
    </form>
    {!request&&<Card className="solar-panel"><p className="text-sm text-muted-foreground">{t("Select satellites, location and prediction window to calculate upcoming passes.","Wybierz satelity, lokalizację i przedział, aby obliczyć nadchodzące przeloty.")}</p></Card>}
    {request&&!snapshot&&<LoadState lang={lang} {...load}/>}
    {snapshot&&request&&<>
      {snapshot.sources.map((source,index)=><SourceLine key={index} source={source} name="CelesTrak GP" lang={lang}/>)}
      {snapshot.partial&&<p className="text-xs text-amber-300">{t("Some source groups failed; results are partial.","Niektóre grupy źródłowe są niedostępne; wyniki częściowe.")}</p>}
      {!!missing?.length&&<p role="status" className="text-sm text-amber-300">{t("IDs missing from the selected group","Numerów nie ma w wybranej grupie")} · {missing.join(", ")}</p>}
      {!screening?<p role="status">{calculation?.request===request?t("Could not calculate predictions.","Nie udało się obliczyć prognoz."):t("Calculating predictions…","Obliczanie prognoz…")}</p>:!screening.usable?<p role="status">{t("Choose a valid window within seven days of an orbital epoch.","Wybierz poprawny przedział w granicach siedmiu dni od epoki orbity.")}</p>:<>
        {next&&<Card className="solar-panel"><div className="flex items-center justify-between gap-2"><div><span className="text-xs text-cyan-300">{t("Next pass","Najbliższy przelot")}</span><h2 className="font-semibold">{next.object.name}</h2><p className="text-sm text-muted-foreground">{formatUtc(next.rise)} · {next.elevation.toFixed(1)}°</p></div><div className="text-right font-mono text-cyan-300"><Clock className="size-4 inline"/>{Math.floor((next.rise-now)/3600000)} h {Math.floor((next.rise-now)%3600000/60000)} min</div></div></Card>}
        <Card className="solar-panel"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{t("Predictions","Prognozy")} · {visiblePasses.length}</h2><div className="explorer-tabs">{(["cards","table"] as const).map(item=><button key={item} type="button" aria-pressed={view===item} onClick={()=>setView(item)}>{item==="cards"?t("Cards","Karty"):t("Table","Tabela")}</button>)}</div></div>
          <div className="flex flex-wrap gap-2"><select className="lab-select" aria-label={t("Observation day","Dzień obserwacji")} value={calendarDay} onChange={event=>{setCalendarDay(event.target.value);setPage(1);}}><option value="">{t("All dates","Wszystkie daty")}</option>{days.map(date=><option key={date}>{date}</option>)}</select><select className="lab-select" aria-label={t("Filter satellite","Filtr satelity")} value={filterSatellite} onChange={event=>{setFilterSatellite(event.target.value);setPage(1);}}><option value="">{t("All satellites","Wszystkie satelity")}</option>{snapshot.objects.map(object=><option key={object.noradId} value={object.noradId}>{object.name}</option>)}</select><select className="lab-select" aria-label={t("Sort passes","Sortuj przeloty")} value={sort} onChange={event=>{setSort(event.target.value);setPage(1);}}><option value="time">{t("Time","Czas")}</option><option value="elevation">{t("Highest elevation","Najwyższa elewacja")}</option></select><LabToggle label={t("Optical potential only","Tylko możliwa widoczność")} checked={optical} onChange={value=>{setOptical(value);setPage(1);}}/><LabToggle label={t("Local time","Czas lokalny")} checked={localTime} onChange={setLocalTime}/></div>
          {!visiblePasses.length&&<p className="solar-empty" role="status">{t("No passes reach this elevation in the selected window.","W tym okresie żaden przelot nie osiąga wybranej elewacji.")}</p>}
          {view==="cards"?<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{visiblePasses.slice((currentPage-1)*12,currentPage*12).map(pass=>{const passKey=pass.object.noradId+":"+pass.rise;return <PassCard key={passKey} pass={pass} lang={lang} group={groupFor(pass)} scheduled={inAppScheduled(pass)} onReminder={()=>addPassReminder({objectId:pass.object.noradId,group:groupFor(pass),name:pass.object.name,rise:pass.rise})} emailReminder={emailReminderFor(pass)} emailBusy={emailBusy} remoteChannels={remoteChannels} onEmailReminder={hasServerChannel ? ()=>void scheduleEmail(pass) : undefined} onSelect={()=>setSelected(pass)} watched={watched.some(item=>item.id===pass.object.noradId)} onWatch={onWatch} localTime={localTime}/>;})}</div>:<div className="overflow-x-auto"><table className="solar-event-table"><thead><tr>{[t("Satellite","Satelita"),t("Rise","Początek"),t("Peak","Maksimum"),t("Set","Koniec"),t("Elevation","Elewacja"),t("Trajectory","Trajektoria")].map(label=><th key={label}>{label}</th>)}</tr></thead><tbody>{visiblePasses.slice((currentPage-1)*12,currentPage*12).map(pass=><tr key={pass.object.noradId+":"+pass.rise}><td>{pass.object.name}</td>{[pass.rise,pass.peak,pass.set].map(time=><td key={time}>{localTime?new Date(time).toLocaleString(lang):formatUtc(time)}</td>)}<td>{pass.elevation.toFixed(1)}°</td><td><button className="lab-view-button" onClick={()=>setSelected(pass)}>{t("Sky plot","Wykres nieba")}</button>{hasServerChannel && !pass.clipped && pass.rise > now && <Button size="sm" variant="outline" disabled={emailBusy || ["pending","sent","partial"].includes(emailReminderFor(pass)?.status ?? "")} onClick={()=>void scheduleEmail(pass)}>{["pending","sent","partial"].includes(emailReminderFor(pass)?.status ?? "") ? t("Reminder scheduled","Przypomnienie zaplanowane") : (remoteChannels ? t("Schedule server reminder","Zaplanuj przypomnienie serwerowe") : t("Schedule email reminder","Zaplanuj e-mail"))}</Button>}</td></tr>)}</tbody></table></div>}
          {pageCount>1&&<div className="flex justify-end gap-2 items-center"><button className="lab-view-button" disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}>{t("Previous","Wstecz")}</button><span className="text-xs">{currentPage}/{pageCount}</span><button className="lab-view-button" disabled={currentPage>=pageCount} onClick={()=>setPage(currentPage+1)}>{t("Next","Dalej")}</button></div>}
        </Card>
        {selected&&<Card className="solar-panel"><div className="flex justify-between gap-2"><h2 className="font-semibold">{selected.object.name} · {formatUtc(selected.peak)}</h2><button className="lab-view-button" onClick={()=>setSelected(null)} aria-label={t("Close trajectory","Zamknij trajektorię")}><X className="size-4"/></button></div><div className="explorer-tabs w-fit"><button type="button" aria-pressed={detailView==="sky"} onClick={()=>setDetailView("sky")}>{t("Sky trajectory","Trajektoria na niebie")}</button><button type="button" aria-pressed={detailView==="ground"} onClick={()=>setDetailView("ground")}>{t("Ground track","Ślad naziemny")}</button></div>{detailView==="sky"?<SkyPlot pass={selected} lang={lang} lat={request.lat} lon={request.lon}/>:<GroundTrackMap object={selected.object} time={selected.peak} lang={lang}/>}</Card>}
      </>}
      <p className="text-xs text-muted-foreground">{t("Optical potential at maximum elevation uses satellite sunlight and a Sun elevation below −6°. Weather, brightness and local obstructions can change visibility.","Ocena w maksimum elewacji uwzględnia oświetlenie satelity i Słońce poniżej −6°. Pogoda, jasność i przeszkody wpływają na widoczność.")} <Link className="text-cyan-300" to="/education/satellites">{t("Elevation and azimuth","Elewacja i azymut")}</Link></p>
    </>}
  </div>;
}
