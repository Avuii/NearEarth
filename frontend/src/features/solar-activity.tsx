import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Activity, ArrowLeft, ArrowRight, Atom, ChevronDown, ChevronUp, ExternalLink, Info, Magnet, Maximize, Search, Sun, Thermometer, Wind, X } from "lucide-react";
import type { Language } from "../lib/i18n";
import { Card } from "../components/ui/card";
import { Series } from "./series";
import { weather, numeric } from "./space-weather";
import { EducationIllustration } from "./education-illustrations";
import { IllustrationFrame, Earth, Sun as SunSymbol, Vector } from "./illustration-symbols";
import { tr, useLoad, linkClass, formatUtc, type Snapshot } from "./shared";
import { cmeAnalysis, connectCmeModels, modelKey, eventCodes, eventId, eventTime, flareClasses, groupModels, instant, instrumentNames, modelCmeIds, modelStatus, records, relatedIds, scalar, solarEventTypes, withinEventDates, type SolarEvent, type SolarEventType } from "./solar-activity-data";

type MeasurementRow = Record<string, string | number | boolean | null>;
type Measurement = { time: number; value: number | null };
type DonkiSnapshot = Snapshot<SolarEvent[]> & { windowStartUtc?: string; windowEndUtc?: string };
type Load<T> = { data?: T; error?: number; retry: () => void };
type ChartMetric = { key: string; product: "wind" | "magnetic"; en: string; pl: string; unit: string; icon: typeof Wind; help: [string,string] };
const metrics: ChartMetric[] = [
  { key:"proton_speed", product:"wind", en:"Solar wind speed", pl:"Prędkość wiatru słonecznego", unit:"km/s", icon:Wind, help:["Speed of the measured proton stream.","Prędkość mierzonego strumienia protonów."] },
  { key:"proton_density", product:"wind", en:"Proton density", pl:"Gęstość protonów", unit:"cm⁻³", icon:Atom, help:["Number of protons per cubic centimeter.","Liczba protonów w centymetrze sześciennym."] },
  { key:"proton_temperature", product:"wind", en:"Plasma temperature", pl:"Temperatura plazmy", unit:"K", icon:Thermometer, help:["Temperature estimated for the measured proton population.","Temperatura wyznaczona dla mierzonej populacji protonów."] },
  { key:"bt", product:"magnetic", en:"Total magnetic field Bt", pl:"Natężenie pola Bt", unit:"nT", icon:Magnet, help:["Magnitude of the interplanetary magnetic field.","Moduł międzyplanetarnego pola magnetycznego."] },
  { key:"bz_gsm", product:"magnetic", en:"Bz (GSM)", pl:"Bz (GSM)", unit:"nT", icon:Activity, help:["North–south field component in GSM coordinates.","Składowa północ–południe pola w układzie GSM."] },
];
const daysMs = 86400000;
const day = (time:number) => new Date(time).toISOString().slice(0,10);
const metricName=(metric:ChartMetric,lang:Language)=>tr(lang,metric.en,metric.pl);
const eventName=(type:SolarEventType,lang:Language)=>({
  flares:tr(lang,"Solar flares","Rozbłyski słoneczne"),
  cmes:tr(lang,"Coronal mass ejections","Koronalne wyrzuty masy"),
  particles:tr(lang,"Energetic particle events","Zdarzenia cząstek energetycznych"),
})[type];
const numberText=(value:number|null|undefined,lang:Language)=>Number.isFinite(value)?Intl.NumberFormat(lang,{maximumFractionDigits:2}).format(value!):"—";

function dateOnly(value:string,lang:Language) {
  const time=Date.parse(value+"T00:00:00Z");
  return Number.isFinite(time)?new Intl.DateTimeFormat(lang,{timeZone:"UTC",day:"numeric",month:"short",year:"numeric"}).format(time):"—";
}
function dateText(time:number,lang:Language) {
  if(!Number.isFinite(time))return "—";
  const date=new Intl.DateTimeFormat(lang,{timeZone:"UTC",day:"numeric",month:"short",year:"numeric"}).format(time);
  const hour=new Intl.DateTimeFormat(lang,{timeZone:"UTC",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(time);
  return date+" · "+hour+" UTC";
}
function Time({value,lang}:{value:number;lang:Language}) {
  return <time title={formatUtc(value)} dateTime={Number.isFinite(value)?new Date(value).toISOString():undefined}>{dateText(value,lang)}</time>;
}
function useDonki(product:SolarEventType|"arrivals") {
  return useLoad(product,()=>weather<SolarEvent[]>(product) as Promise<DonkiSnapshot>);
}
function useMeasurements(product:"wind"|"magnetic") {
  return useLoad(product,()=>weather<MeasurementRow[]>(product));
}
function samples(rows:MeasurementRow[],key:string):Measurement[] {
  const ordered=rows.filter(row=>row.active===true)
    .map(row=>({time:instant(row.time_tag),value:row.overall_quality===0?numeric(row[key]):null}))
    .filter(row=>Number.isFinite(row.time))
    .sort((a,b)=>a.time-b.time);
  const result:Measurement[]=[];
  for(const sample of ordered){const previous=result.at(-1);if(previous&&sample.time-previous.time>120000)result.push({time:previous.time+60000,value:null});result.push(sample);}
  return result;
}
function SourceStatus({name,loads,lang}:{name:string;loads:Load<Snapshot<unknown>>[];lang:Language}) {
  const ready=loads.filter(item=>item.data);
  const stale=ready.some(item=>item.data?.status==="stale");
  const failed=loads.some(item=>item.error!==undefined);
  const status=ready.length===loads.length&&!stale?"available":ready.length&&(stale||failed)?"stale":failed&&!ready.length?"unavailable":"loading";
  return <span className={"overview-source "+status}><i/>{name} · {status==="available"?tr(lang,"Available","Dostępne"):status==="stale"?tr(lang,"Partial / stale","Częściowe / nieaktualne"):status==="unavailable"?tr(lang,"Unavailable","Niedostępne"):tr(lang,"Loading","Ładowanie")}</span>;
}
function SourceFooter({source,lang,name}:{source?:Snapshot<unknown>;lang:Language;name:string}) {
  return <p className="text-xs text-muted-foreground">{source?<><a className={linkClass} href={source.sourceUrl} target="_blank" rel="noreferrer">{name}</a>{source.retrievedAtUtc&&<> · {tr(lang,"Retrieved","Pobrano")} <Time value={instant(source.retrievedAtUtc)} lang={lang}/></>}{source.status==="stale"&&<strong className="ml-2 text-amber-300">{tr(lang,"Stale data","Dane nieaktualne")}</strong>}</>:<span>{name}</span>}</p>;
}
function DataMessage({load,lang,empty}:{load:Load<Snapshot<unknown>>;lang:Language;empty?:string}) {
  return <div className="solar-empty" role="status">{load.error!==undefined?tr(lang,"Source unavailable.","Źródło niedostępne."):load.data?empty??tr(lang,"No usable observations.","Brak dostępnych obserwacji."):tr(lang,"Loading data…","Ładowanie danych…")}
    {load.error!==undefined&&<button className="lab-view-button" onClick={load.retry}>{tr(lang,"Retry","Ponów")}</button>}</div>;
}
function SolarArt({kind,lang}:{kind:SolarEventType|"wind"|"magnetic"|"arrival";lang:Language}) {
  if(kind!=="arrival"){
    const id=kind==="flares"?"topic-flare":kind==="cmes"?"topic-cme":kind==="wind"?"topic-wind":kind==="particles"?"topic-sep":"topic-imf";
    return <EducationIllustration id={id} lang={lang} label={kind==="wind"?tr(lang,"Solar wind","Wiatr słoneczny"):kind==="magnetic"?tr(lang,"Interplanetary magnetic field","Międzyplanetarne pole magnetyczne"):eventName(kind,lang)}/>;
  }
  return <IllustrationFrame id={"solar-"+kind} label={tr(lang,"Illustration of CME propagation","Ilustracja propagacji CME")} lang={lang}>
    <SunSymbol x={39} r={29}/>
    <><Earth x={205} r={17}/><g className="edu-cme" stroke="#fbbf24" fill="#ed984020" strokeWidth="1.8"><path d="M66 46Q139 14 164 67Q138 118 66 88Z"/><path d="M77 51Q131 27 147 67Q131 105 77 84" fill="none"/></g><Vector x1={136} y1={67} x2={182} y2={67} dash/></>
  </IllustrationFrame>;
}
function ChartDialog({lang,title,children,onClose}:{lang:Language;title:string;children:ReactNode;onClose:()=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{const node=dialog.current;if(node&&!node.open)node.showModal();return()=>{if(node?.open)node.close();};},[]);
  return <dialog ref={dialog} className="solar-chart-dialog" aria-label={title} onCancel={event=>{event.preventDefault();onClose();}}>
    <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-semibold">{title}</h2><button className="lab-view-button" aria-label={tr(lang,"Close chart","Zamknij wykres")} onClick={onClose}><X className="size-4"/></button></div>{children}
  </dialog>;
}
function MetricCard({metric,rows,lang}:{metric:ChartMetric;rows:Measurement[];lang:Language}) {
  const latest=rows.filter(row=>row.value!==null).at(-1);
  const Icon=metric.icon;
  return <Card className="solar-telemetry"><div className="flex items-center justify-between"><span className="overview-card-icon"><Icon className="size-4"/></span><span tabIndex={0} title={tr(lang,...metric.help)} aria-label={tr(lang,...metric.help)} className="text-muted-foreground"><Info className="size-4"/></span></div>
    <p className="text-xs text-muted-foreground">{metricName(metric,lang)}</p><strong>{numberText(latest?.value,lang)} <small>{metric.unit}</small></strong><span className="text-xs text-muted-foreground">{latest?<Time value={latest.time} lang={lang}/>:"—"}</span></Card>;
}
function MetricChart({metric,rows,latest,load,lang,onExpand,expanded=false,windowStart,windowEnd}:{metric:ChartMetric;rows:Measurement[];latest?:Measurement;load:Load<Snapshot<MeasurementRow[]>>;lang:Language;onExpand?:()=>void;expanded?:boolean;windowStart:number;windowEnd:number}) {
  const title=metricName(metric,lang);
  const usable=rows.filter(row=>row.value!==null);
  const header=<div className="flex justify-between gap-2"><div><h3 className="text-sm font-semibold">{title}</h3><div className="mt-1 font-mono text-lg text-cyan-200">{numberText(latest?.value,lang)} <span className="text-xs text-muted-foreground">{metric.unit}</span></div></div>{onExpand&&<button className="lab-view-button self-start" aria-label={tr(lang,"Expand "+title,"Powiększ "+title)} onClick={onExpand}><Maximize className="size-4"/></button>}</div>;
  if(!usable.length)return <Card className="solar-series p-3">{header}<DataMessage load={load} lang={lang}/></Card>;
  return <div className="solar-chart-container"><Series title={title} unit={metric.unit} rows={rows} compact={!expanded} expanded={expanded} zeroLine={metric.key==="bz_gsm"} lang={lang} header={header}/>
    <p className="solar-chart-range">{usable[0].time>windowStart+120000||usable.at(-1)!.time<windowEnd-120000?tr(lang,"Partial coverage","Częściowy zakres"):tr(lang,"Measurements","Pomiary")} · <Time value={usable[0].time} lang={lang}/> – <Time value={usable.at(-1)!.time} lang={lang}/></p></div>;
}
function safeDonkiLink(value:unknown) {
  if(typeof value!=="string")return undefined;
  try {const url=new URL(value);return url.protocol==="https:"&&["ccmc.gsfc.nasa.gov","kauai.ccmc.gsfc.nasa.gov","webtools.ccmc.gsfc.nasa.gov"].includes(url.hostname)&&url.pathname.startsWith("/DONKI/")?url.href:undefined;}catch{return undefined;}
}
function EventLink({row,lang}:{row:SolarEvent;lang:Language}) {
  return <a className="lab-view-button" href={safeDonkiLink(row.link)??"https://ccmc.gsfc.nasa.gov/DONKI/"} target="_blank" rel="noreferrer"><ExternalLink className="size-4"/>{tr(lang,"NASA DONKI source","Źródło NASA DONKI")}</a>;
}
function OfficialModelOutput({row,lang}:{row:SolarEvent;lang:Language}) {
  const link=Array.isArray(row.simulationOutputLinks)?row.simulationOutputLinks.find(value=>{if(typeof value!=="string")return false;try{const url=new URL(value);return url.protocol==="https:"&&["iswa.gsfc.nasa.gov","iswa.ccmc.gsfc.nasa.gov"].includes(url.hostname)&&url.searchParams.get("filename")?.endsWith("_anim.tim-den.gif");}catch{return false;}}):undefined;
  return typeof link==="string"?<a className="lab-view-button" href={link} target="_blank" rel="noreferrer"><ExternalLink className="size-4"/>{tr(lang,"Official model visualization","Oficjalna wizualizacja modelu")}</a>:null;
}
function DetailFields({fields}:{fields:[string,ReactNode][]}) {
  const present=fields.filter(([,value])=>value!==undefined&&value!==null&&value!=="");
  return present.length?<dl className="solar-details-grid">{present.map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>:null;
}
type EventItem={type:SolarEventType;row:SolarEvent;id:string;time:number};
function SolarEventDetailsPanel({item,models,lang,onClose}:{item:EventItem;models:SolarEvent[];lang:Language;onClose:()=>void}) {
  const {type,row}=item;
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  const analysis=cmeAnalysis(row);
  const timeValue=(value:unknown)=>Number.isFinite(instant(value))?<Time value={instant(value)} lang={lang}/>:undefined;
  const valueUnit=(value:unknown,unit:string)=>scalar(value)!==undefined?(typeof scalar(value)==="number"?numberText(Number(value),lang):String(scalar(value)))+" "+unit:undefined;
  const fields:[string,ReactNode][]=[
    ["DONKI ID",item.id],
    [t("Start","Początek"),timeValue(row.beginTime??row.startTime??row.eventTime)],
    ...(type==="flares"?[
      [t("Flare class","Klasa rozbłysku"),scalar(row.classType)],
      [t("Peak","Maksimum"),timeValue(row.peakTime)],
      [t("End","Koniec"),timeValue(row.endTime)],
      [t("Solar location","Lokalizacja na Słońcu"),scalar(row.sourceLocation)],
      [t("Active region","Region aktywny"),scalar(row.activeRegionNum)]
    ]:type==="cmes"?[
      [t("Speed","Prędkość"),valueUnit(analysis?.speed,"km/s")],
      [t("Longitude (HEEQ)","Długość (HEEQ)"),valueUnit(analysis?.longitude,"°")],
      [t("Latitude (HEEQ)","Szerokość (HEEQ)"),valueUnit(analysis?.latitude,"°")],
      [t("Half angular width","Półkąt"),valueUnit(analysis?.halfAngle,"°")],
      [t("Analysis type","Typ analizy"),scalar(analysis?.type)],
      [t("Time at 21.5 solar radii","Czas na 21,5 promieniach Słońca"),timeValue(analysis?.time21_5)],
      [t("Analysis method","Metoda analizy"),scalar(analysis?.measurementTechnique)]
    ]:[
      [t("Particle type","Typ cząstek"),scalar(row.particleType)],
      [t("Energy (source value)","Energia (wartość źródłowa)"),scalar(row.energy)]
    ]) as [string,ReactNode][],
    [t("Instruments","Instrumenty"),instrumentNames(row)],
    [t("Related events","Powiązane zdarzenia"),relatedIds(row).join(" · ")],
  ];
  const associated=models.filter(model=>modelCmeIds(model).includes(item.id));
  const nested=records(analysis?.enlilList);
  const availableModels=[...new Map([...nested,...associated].map(model=>[modelKey(model),model])).values()];
  return <Card className="solar-detail-panel"><div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{eventCodes[type]} · {eventName(type,lang)}</h3><button className="lab-view-button" aria-label={t("Close event details","Zamknij szczegóły zdarzenia")} onClick={onClose}><X className="size-4"/></button></div>
    <DetailFields fields={fields}/>
    {type==="cmes"&&(availableModels.length>0)&&<div className="grid gap-2"><h4 className="text-sm font-semibold">{t("Available propagation models","Dostępne modele propagacji")}</h4>{availableModels.map((model,index)=><div className="explorer-stat" key={eventId(model)+index}><span>{t("Model completion","Ukończenie modelu")} · {timeValue(model.modelCompletionTime)??"—"}</span><strong>{t("Modeled arrival","Modelowane dotarcie")} · {timeValue(model.estimatedShockArrivalTime)??"—"}</strong><OfficialModelOutput row={model} lang={lang}/></div>)}</div>}
    <div className="flex flex-wrap gap-2"><EventLink row={row} lang={lang}/><Link className="lab-view-button" to={"/education/glossary?q="+encodeURIComponent(type==="flares"?t("Solar flare","Rozbłysk słoneczny"):type==="cmes"?t("Coronal mass ejection","Koronalny wyrzut masy"):t("Solar energetic particles","Słoneczne cząstki energetyczne"))}>{t("Learn about solar phenomena","Poznaj zjawiska słoneczne")}</Link></div>
  </Card>;
}
function EventSummary({type,rows,load,start,end,lang,active,onSelect}:{type:SolarEventType;rows:SolarEvent[];load:Load<DonkiSnapshot>;start:string;end:string;lang:Language;active:boolean;onSelect:()=>void}) {
  const count=rows.length;
  const last=rows.map(eventTime).sort((a,b)=>a-b).at(-1);
  const fullyCovered=load.data&&(!load.data.windowStartUtc||start>=load.data.windowStartUtc)&&(!load.data.windowEndUtc||end<=load.data.windowEndUtc);
  return <Card className="solar-summary"><div className="solar-summary-art"><SolarArt kind={type} lang={lang}/></div><div className="min-w-0 flex-1">
    <span className="text-xs tracking-widest text-cyan-300">{eventCodes[type]}</span><h3 className="text-sm font-semibold">{eventName(type,lang)}</h3>
    <strong className="text-2xl font-mono text-cyan-200">{load.data?count:"—"}</strong>
    <p className="text-xs text-muted-foreground">{load.error!==undefined?tr(lang,"Source unavailable","Źródło niedostępne"):!load.data?tr(lang,"Loading","Ładowanie"):!fullyCovered?tr(lang,"Partial source window","Częściowy zakres źródła"):count===0?tr(lang,"No events in selected period","0 zdarzeń w wybranym okresie"):tr(lang,"Events in selected period","Zdarzenia w wybranym okresie")}</p>
    <p className="mt-1 text-xs text-muted-foreground">{dateOnly(start,lang)} – {dateOnly(end,lang)} UTC</p>
    {last!==undefined&&<p className="text-xs text-muted-foreground">{tr(lang,"Latest","Ostatnie")} · <Time value={last} lang={lang}/></p>}
    <button className="lab-view-button mt-2" aria-pressed={active} onClick={onSelect}>{tr(lang,"Filter events","Filtruj zdarzenia")}</button></div></Card>;
}
function SolarEventExplorer({loads,arrival,lang}:{loads:Record<SolarEventType,Load<DonkiSnapshot>>;arrival:Load<DonkiSnapshot>;lang:Language}) {
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  const [params]=useSearchParams();
  const today=day(Date.now());
  const minDate=day(Date.now()-7*daysMs);
  const [start,setStart]=useState(minDate);
  const [end,setEnd]=useState(today);
  const initialType=solarEventTypes.find(type=>type===params.get("product"));
  const [type,setType]=useState<SolarEventType|"all">(initialType??"all");
  const [query,setQuery]=useState("");
  const [sort,setSort]=useState("latest");
  const [page,setPage]=useState(1);
  const [size,setSize]=useState(5);
  const [selectedId,setSelectedId]=useState(params.get("event")??"");
  const [selectedType,setSelectedType]=useState<SolarEventType|undefined>(initialType);
  const sourceMin=solarEventTypes.map(key=>loads[key].data?.windowStartUtc).filter((value):value is string=>!!value).sort()[0]??minDate;
  const sourceMax=solarEventTypes.map(key=>loads[key].data?.windowEndUtc).filter((value):value is string=>!!value).sort().at(-1)??today;
  const eventRows=Object.fromEntries(solarEventTypes.map(key=>[key,(loads[key].data?.data??[]).filter(row=>withinEventDates(row,start,end))])) as Record<SolarEventType,SolarEvent[]>;
  const all=solarEventTypes.flatMap(key=>eventRows[key].map(row=>({type:key,row,id:eventId(row),time:eventTime(row)})));
  const filtered=all.filter(item=>(type==="all"||item.type===type)&&item.id.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a,b)=>sort==="latest"?b.time-a.time:a.time-b.time);
  const pageCount=Math.max(1,Math.ceil(filtered.length/size));
  const currentPage=Math.min(page,pageCount);
  const selected=selectedId?all.find(item=>item.id===selectedId&&(!selectedType||item.type===selectedType)):undefined;
  const classRows=flareClasses(eventRows.flares);
  const chooseType=(key:SolarEventType|"all")=>{setType(key);setPage(1);setSelectedId("");};
  const sourceIssue=solarEventTypes.some(key=>loads[key].error!==undefined||loads[key].data?.status==="stale"||!!loads[key].data?.windowStartUtc&&start<loads[key].data!.windowStartUtc!||!!loads[key].data?.windowEndUtc&&end>loads[key].data!.windowEndUtc!);
  const getIntensity=(item:EventItem)=>item.type==="flares"?scalar(item.row.classType):item.type==="cmes"?scalar(cmeAnalysis(item.row)?.type):scalar(item.row.energy);
  const getParameter=(item:EventItem)=>item.type==="flares"?scalar(item.row.sourceLocation):item.type==="cmes"?scalar(cmeAnalysis(item.row)?.speed)!==undefined?numberText(Number(cmeAnalysis(item.row)?.speed),lang)+" km/s":undefined:instrumentNames(item.row);
  return <section className="space-y-3">
    <div className="flex flex-wrap items-end justify-between gap-2"><div><h2 className="font-semibold">{t("Solar events","Zdarzenia słoneczne")}</h2><p className="text-xs text-muted-foreground">{t("NASA DONKI · select a date window","NASA DONKI · wybierz zakres dat")}</p></div>
      <div className="flex flex-wrap gap-2"><label className="solar-field">{t("From (UTC)","Od (UTC)")}<input type="date" className="explorer-input" min={sourceMin} max={end} value={start} onChange={event=>{if(event.target.value&&event.target.value<=end){setStart(event.target.value);setPage(1);}}}/></label>
      <label className="solar-field">{t("To (UTC)","Do (UTC)")}<input type="date" className="explorer-input" min={start} max={sourceMax} value={end} onChange={event=>{if(event.target.value&&event.target.value>=start){setEnd(event.target.value);setPage(1);}}}/></label></div></div>
    <div className="grid gap-3 lg:grid-cols-3">{solarEventTypes.map(key=><EventSummary key={key} type={key} rows={eventRows[key]} load={loads[key]} start={start} end={end} lang={lang} active={type===key} onSelect={()=>chooseType(key)}/>)}</div>
    <Card className="solar-panel">
      <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{t("Solar Event Explorer","Eksplorator zdarzeń słonecznych")}</h2><span className="explorer-pill">{filtered.length} {t("results","wyników")}</span></div>
      <div className="solar-explorer-tools"><div className="explorer-tabs" aria-label={t("Event type","Typ zdarzenia")}>{(["all",...solarEventTypes] as const).map(key=><button type="button" key={key} aria-pressed={type===key} onClick={()=>chooseType(key)}>{key==="all"?t("All","Wszystkie"):eventCodes[key]}</button>)}</div>
        <div className="flex min-w-0 items-center gap-2"><Search className="size-4 shrink-0 text-muted-foreground"/><input className="explorer-input" type="search" aria-label={t("Search event ID","Szukaj ID zdarzenia")} placeholder={t("DONKI event ID","ID zdarzenia DONKI")} value={query} onChange={event=>{setQuery(event.target.value);setPage(1);}}/></div>
        <select className="lab-select" aria-label={t("Sort events","Sortuj zdarzenia")} value={sort} onChange={event=>{setSort(event.target.value);setPage(1);}}><option value="latest">{t("Newest first","Od najnowszych")}</option><option value="oldest">{t("Oldest first","Od najstarszych")}</option></select>
      </div>
      {sourceIssue&&<p className="text-xs text-amber-300" role="status">{t("Some sources are unavailable, stale or do not cover the entire selected window. Counts include available records.","Niektóre źródła są niedostępne, nieaktualne lub nie obejmują całego zakresu. Liczniki dotyczą dostępnych rekordów.")}</p>}
      <div className="overflow-x-auto"><table className="solar-event-table"><thead><tr>{[t("Type","Typ"),t("Start (UTC)","Początek (UTC)"),t("Class / intensity","Klasa / intensywność"),t("Characteristic","Parametr"),t("Analysis","Analiza"),t("Details","Szczegóły")].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead><tbody>
        {filtered.slice((currentPage-1)*size,currentPage*size).map(item=><tr key={item.type+item.id+item.time}><td><span className="explorer-pill">{eventCodes[item.type]}</span></td><td><Time value={item.time} lang={lang}/></td><td>{getIntensity(item)??"—"}</td><td>{getParameter(item)||"—"}</td><td>{item.type==="cmes"&&cmeAnalysis(item.row)?cmeAnalysis(item.row)?.isMostAccurate===true?t("Preferred","Preferowana"):t("Available","Dostępna"):"—"}</td><td><button className="lab-view-button" aria-expanded={selected?.id===item.id&&selected?.type===item.type} onClick={()=>{setSelectedId(selected?.id===item.id&&selected?.type===item.type?"":item.id);setSelectedType(item.type);}}>{t("Details","Szczegóły")}{selected?.id===item.id&&selected?.type===item.type?<ChevronUp className="size-3"/>:<ChevronDown className="size-3"/>}</button></td></tr>)}
      </tbody></table></div>
      {!filtered.length&&<p className="solar-empty" role="status">{solarEventTypes.every(key=>!loads[key].data)&&solarEventTypes.some(key=>loads[key].error!==undefined)?t("Event sources unavailable.","Źródła zdarzeń niedostępne."):solarEventTypes.some(key=>!loads[key].data&&loads[key].error===undefined)?t("Loading event catalog…","Ładowanie katalogu zdarzeń…"):sourceIssue?t("No matching records in available data.","Brak pasujących rekordów w dostępnych danych."):t("No matching events in selected period.","Brak pasujących zdarzeń w wybranym okresie.")}</p>}
      <div className="flex flex-wrap items-center justify-between gap-2"><label className="flex items-center gap-2 text-xs text-muted-foreground">{t("Rows","Wiersze")}<select className="lab-select" value={size} onChange={event=>{setSize(Number(event.target.value));setPage(1);}}><option value={5}>5</option><option value={10}>10</option></select></label>
      <div className="flex items-center gap-2"><button className="lab-view-button" aria-label={t("Previous page","Poprzednia strona")} disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}><ArrowLeft className="size-4"/></button><span className="text-xs font-mono">{currentPage} / {pageCount}</span><button className="lab-view-button" aria-label={t("Next page","Następna strona")} disabled={currentPage>=pageCount} onClick={()=>setPage(currentPage+1)}><ArrowRight className="size-4"/></button></div></div>
      {selected&&<SolarEventDetailsPanel item={selected} models={arrival.data?.data??[]} lang={lang} onClose={()=>setSelectedId("")}/>}
      {solarEventTypes.map(key=><SourceFooter key={key} source={loads[key].data} lang={lang} name={"NASA DONKI · "+eventCodes[key]}/>)}
    </Card>
    {classRows.some(row=>row.value>0)?<Series title={t("Flare classes in selected period","Klasy rozbłysków w wybranym okresie")} rows={classRows} bars compact lang={lang}/>:<Card className="solar-flare-empty"><div className="solar-summary-art"><SolarArt kind="flares" lang={lang}/></div><div><h3 className="font-semibold text-sm">{t("Flare classes","Klasy rozbłysków")}</h3><DataMessage load={loads.flares} lang={lang} empty={eventRows.flares.length?t("No classified flares in this window.","Brak sklasyfikowanych rozbłysków w tym okresie."):t("No flare records in available data for this window.","Brak rekordów rozbłysków w dostępnych danych z tego okresu.")}/></div></Card>}
  </section>;
}
const modelCategories=["upcoming","archived","no-arrival","unknown"] as const;
function CMEArrivalForecast({load,lang}:{load:Load<DonkiSnapshot>;lang:Language}) {
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),60000);return()=>window.clearInterval(timer);},[]);
  const statusLabel={upcoming:t("Upcoming modeled arrivals","Nadchodzące modelowane dotarcia"),archived:t("Archived model predictions","Archiwalne prognozy modeli"),"no-arrival":t("No modeled Earth arrival","Brak modelowanego dotarcia do Ziemi"),unknown:t("Arrival information unavailable","Brak informacji o dotarciu")};
  const rows=load.data?.data??[];
  const [params]=useSearchParams();
  const selectedModel=params.get("product")==="arrivals"?params.get("event"):null;
  const [category,setCategory]=useState<(typeof modelCategories)[number]>("upcoming");
  useEffect(()=>{const model=load.data?.data.find(row=>eventId(row)===selectedModel);if(model)setCategory(modelStatus(model,Date.now()));},[load.data,selectedModel]);
  const [page,setPage]=useState(1);
  const groups=groupModels(rows.filter(row=>modelStatus(row,now)===category));
  const pages=Math.max(1,Math.ceil(groups.length/5));const current=Math.min(page,pages);
  return <Card className="solar-panel">
    <div className="solar-arrival-head"><div className="solar-arrival-art"><SolarArt kind="arrival" lang={lang}/></div><div><h2 className="font-semibold">{t("CME Arrival Forecast","Modelowane dotarcie CME do Ziemi")}</h2><p className="mt-1 text-sm text-muted-foreground">{t("WSA-ENLIL+Cone model predictions from NASA DONKI.","Prognozy modelu WSA-ENLIL+Cone z NASA DONKI.")}</p><p className="mt-2 text-xs text-muted-foreground">{t("Illustrative propagation. Predicted arrival times are model results, not confirmed measurements.","Ilustracja poglądowa propagacji. Czasy dotarcia to wyniki modeli, nie potwierdzone pomiary.")}</p></div></div>
    <div className="explorer-tabs" aria-label={t("Forecast category","Kategoria prognozy")}>{modelCategories.map(key=><button key={key} aria-pressed={category===key} onClick={()=>{setCategory(key);setPage(1);}}>{statusLabel[key]} · {load.data?rows.filter(row=>modelStatus(row,now)===key).length:"—"}</button>)}</div>
    {!groups.length&&<DataMessage load={load} lang={lang} empty={t("No model records in this category.","Brak wyników modeli w tej kategorii.")}/>}
    {groups.slice((current-1)*5,current*5).map(group=><details key={group.key} className="solar-model-group" open={selectedModel&&group.models.some(row=>eventId(row)===selectedModel)?true:undefined}><summary><div><strong>{modelCmeIds(group.models[0]).length?group.key:t("WSA-ENLIL model","Model WSA-ENLIL")}</strong><p className="text-xs text-muted-foreground">{t("Model completion","Ukończenie modelu")} · <Time value={instant(group.models[0].modelCompletionTime)} lang={lang}/></p>{Number.isFinite(instant(group.models[0].estimatedShockArrivalTime))&&<p className="text-xs text-cyan-300">{t("Modeled arrival","Modelowane dotarcie")} · <Time value={instant(group.models[0].estimatedShockArrivalTime)} lang={lang}/></p>}</div><span className="explorer-pill">{group.models.length} {t("models","modeli")}</span></summary>
      {group.models.map((row,index)=><div className="solar-model-detail" key={eventId(row)+index}><DetailFields fields={[
        [t("Model ID","ID modelu"),eventId(row)],
        [t("Model completion","Ukończenie modelu"),<Time value={instant(row.modelCompletionTime)} lang={lang}/>],
        [t("Modeled arrival","Modelowane dotarcie"),Number.isFinite(instant(row.estimatedShockArrivalTime))?<Time value={instant(row.estimatedShockArrivalTime)} lang={lang}/>:statusLabel[modelStatus(row,now)]],
        [t("CME inputs","Powiązane CME"),modelCmeIds(row).join(" · ")],
        [t("Uncertainty (source value)","Niepewność (wartość źródłowa)"),scalar(row.estimatedShockArrivalTimeUncertainty)],
        [t("Model name","Nazwa modelu"),scalar(row.modelName)],
      ]}/><div className="flex flex-wrap gap-2"><EventLink row={row} lang={lang}/><OfficialModelOutput row={row} lang={lang}/></div></div>)}</details>)}
    {pages>1&&<div className="flex items-center justify-end gap-2"><button className="lab-view-button" aria-label={t("Previous model page","Poprzednia strona modeli")} disabled={current<=1} onClick={()=>setPage(current-1)}><ArrowLeft className="size-4"/></button><span className="text-xs">{current} / {pages}</span><button className="lab-view-button" aria-label={t("Next model page","Następna strona modeli")} disabled={current>=pages} onClick={()=>setPage(current+1)}><ArrowRight className="size-4"/></button></div>}
    <SourceFooter source={load.data} lang={lang} name="NASA DONKI · WSA-ENLIL"/>
    <Link className={linkClass+" text-sm"} to="/education/space-weather">{t("Learn more about CME","Dowiedz się więcej o CME")}</Link>
  </Card>;
}

export function SolarActivityDashboard({lang}:{lang:Language}) {
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  const wind=useMeasurements("wind"),magnetic=useMeasurements("magnetic");
  const flares=useDonki("flares"),cmes=useDonki("cmes"),particles=useDonki("particles"),arrival=useDonki("arrivals");
  const linkedArrival=useMemo(()=>({...arrival,data:arrival.data?{...arrival.data,data:connectCmeModels(arrival.data.data,cmes.data?.data??[])}:undefined}),[arrival.data,cmes.data,arrival.error]);
  const [hours,setHours]=useState(3);
  const [expanded,setExpanded]=useState<ChartMetric>();
  const series=useMemo(()=>Object.fromEntries(metrics.map(metric=>[metric.key,samples((metric.product==="wind"?wind.data:magnetic.data)?.data??[],metric.key)])),[wind.data,magnetic.data]) as Record<string,Measurement[]>;
  const latest=Math.max(...metrics.map(metric=>series[metric.key].filter(row=>row.value!==null).at(-1)?.time??-Infinity));
  const windowEnd=Number.isFinite(latest)?latest:Date.now();
  const windowStart=windowEnd-hours*3600000;
  const sources={wind,magnetic};
  const retrieved=[wind,magnetic,flares,cmes,particles,arrival].map(load=>instant(load.data?.retrievedAtUtc)).filter(Number.isFinite);
  const renderChart=(metric:ChartMetric,expandedChart=false)=><MetricChart key={metric.key} metric={metric} rows={series[metric.key].filter(row=>row.time>=windowStart&&row.time<=windowEnd)} latest={series[metric.key].filter(row=>row.value!==null).at(-1)} load={sources[metric.product]} lang={lang} expanded={expandedChart} windowStart={windowStart} windowEnd={windowEnd} onExpand={expandedChart?undefined:()=>setExpanded(metric)}/>;
  return <div className="solar-dashboard space-y-5">
    <header className="overview-header"><div><h1 className="text-3xl font-semibold tracking-tight">{t("Solar Activity","Aktywność słoneczna")}</h1><p className="mt-1 text-sm text-muted-foreground">{t("Monitor solar plasma, magnetic field and catalogued solar events.","Monitoruj plazmę słoneczną, pole magnetyczne i zarejestrowane zdarzenia na Słońcu.")}</p></div><div className="grid gap-2"><div className="flex flex-wrap gap-1"><SourceStatus name="NOAA SWPC" loads={[wind,magnetic]} lang={lang}/><SourceStatus name="NASA DONKI" loads={[flares,cmes,particles,arrival]} lang={lang}/></div><p className="text-xs text-muted-foreground">{t("Last retrieved","Ostatnie pobranie")} · {retrieved.length?<Time value={Math.max(...retrieved)} lang={lang}/>:"—"}</p></div></header>
    <div className="solar-telemetry-grid">{metrics.map(metric=><MetricCard key={metric.key} metric={metric} rows={series[metric.key]} lang={lang}/>)}</div>
    <div className="flex flex-wrap items-center justify-between gap-2"><div><h2 className="font-semibold">{t("Measurement window","Zakres pomiarów")}</h2><p className="text-xs text-muted-foreground">{t("Through latest available observation","Do ostatniego dostępnego pomiaru")} · <Time value={latest} lang={lang}/></p></div><div className="explorer-tabs" aria-label={t("Measurement time range","Zakres czasu pomiarów")}>{[3,6,12,24].map(value=><button key={value} aria-pressed={hours===value} onClick={()=>setHours(value)}>{value} h</button>)}</div></div>
    {(["wind","magnetic"] as const).map(product=><section key={product} className="space-y-2"><div className="flex items-center gap-2">{product==="wind"?<Wind className="size-5 text-cyan-300"/>:<Magnet className="size-5 text-cyan-300"/>}<h2 className="font-semibold">{product==="wind"?t("Solar wind","Wiatr słoneczny"):t("Interplanetary magnetic field","Międzyplanetarne pole magnetyczne")}</h2><div className="solar-heading-art"><SolarArt kind={product} lang={lang}/></div><Link to="/education/space-weather" className="ml-auto text-xs text-cyan-300">{t("Learn more","Dowiedz się więcej")}</Link></div><div className={product==="wind"?"solar-wind-charts":"solar-magnetic-charts"}>{metrics.filter(metric=>metric.product===product).map(metric=>renderChart(metric))}</div><SourceFooter source={sources[product].data} lang={lang} name={"NOAA SWPC · "+(product==="wind"?"RTSW plasma":"RTSW magnetic field")}/></section>)}
    <SolarEventExplorer loads={{flares,cmes,particles}} arrival={linkedArrival} lang={lang}/>
    <CMEArrivalForecast load={linkedArrival} lang={lang}/>
    <Card className="solar-panel"><h2 className="font-semibold">{t("Data sources","Źródła danych")}</h2><div className="flex flex-wrap gap-2"><a className="lab-view-button" href="https://www.swpc.noaa.gov/products/real-time-solar-wind" target="_blank" rel="noreferrer">NOAA SWPC <ExternalLink className="size-4"/></a><a className="lab-view-button" href="https://ccmc.gsfc.nasa.gov/tools/DONKI/" target="_blank" rel="noreferrer">NASA DONKI <ExternalLink className="size-4"/></a></div><p className="text-xs text-muted-foreground">{t("Only available NOAA quality-accepted observations are plotted. Missing samples remain gaps; event dates are UTC.","Wykresy obejmują dostępne pomiary NOAA spełniające kryteria jakości. Brakujące próbki pozostają przerwami, daty zdarzeń podano w UTC.")}</p></Card>
    {expanded&&<ChartDialog lang={lang} title={metricName(expanded,lang)} onClose={()=>setExpanded(undefined)}>{renderChart(expanded,true)}</ChartDialog>}
  </div>;
}
