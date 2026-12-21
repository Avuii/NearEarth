import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, Clock, Eye, Satellite, Sun, Telescope, Star, CalendarDays, MapPin } from "lucide-react";
import type { Language } from "../lib/i18n";
import { getDashboardData } from "../services/nearEarthApi";
import { Card } from "../components/ui/card";
import { getCatalog, getSatellite, satelliteLink, type WatchedSatellite } from "./satellite-api";
import { dayMs, makeOrbit, predictPasses, stateAt } from "./orbits";
import { numeric, weather, type ScaleProduct } from "./space-weather";
import { formatUtc, linkClass, parseUtc, SourceLine, tr, type Source } from "./shared";
import { Series } from "./series";
import { Earth, IllustrationFrame, OrbitPath, Rock, Satellite as SatelliteSymbol, Sun as SunSymbol, Flow } from "./illustration-symbols";
import { EducationIllustration, type IllustrationId } from "./education-illustrations";
import { orbitRegimeColors } from "./orbit-regime-colors";
import { missions } from "./satellite-education-data";
import { MissionIllustration } from "./satellite-mission-illustrations";

const SolarSystem = lazy(()=>import("../components/orbital-visualization").then(module=>({default:module.OrbitalVisualization})));
const EarthPreview = lazy(()=>import("./dashboard-earth-preview").then(module=>({default:module.DashboardEarthPreview})));
const emptyAsteroids: NonNullable<Awaited<ReturnType<typeof getDashboardData>>["objects"]>=[];
type Row=Record<string,string|number|boolean|null>;
type OverviewEvent={kind:"asteroid"|"satellite"|"weather";time:number;title:string;description:string;source:string;link:string;watched?:boolean};
type Load<T>={data?:T;failed:boolean};
const minute=60000;
const day=(time:number)=>new Date(time).toISOString().slice(0,10);
const tstamp=(value:Row["time_tag"]|undefined)=>typeof value==="string"?parseUtc(value):NaN;
const fmt=(value:number|null|undefined,digits=1)=>Number.isFinite(value)?value!.toLocaleString(undefined,{maximumFractionDigits:digits}):"—";
const astroLink=(id:string)=>"/asteroids/object/"+encodeURIComponent(id);
function useOverviewSource<T>(key:string, loader:()=>Promise<T>, interval:number) {
  const [result,setResult]=useState<Load<T>>({failed:false});
  useEffect(()=>{
    let active=true, busy=false;
    const fetch=async()=>{
      if(busy)return;busy=true;
      try{const data=await loader();if(active)setResult({data,failed:false});}
      catch{if(active)setResult(current=>({...current,failed:true}));}
      finally{busy=false;}
    };
    void fetch();
    const timer=setInterval(()=>{if(document.visibilityState==="visible")void fetch();},interval);
    return ()=>{active=false;clearInterval(timer);};
  },[key,interval]);
  return result;
}
function SourceStatus({name,source,loading,failed,lang}:{name:string;source?:Source;loading?:boolean;failed?:boolean;lang:Language}) {
  const state=failed?source?"stale":"unavailable":source?.status??(loading?"loading":"unavailable");
  return <span className={"overview-source "+state} title={source?.retrievedAtUtc?formatUtc(source.retrievedAtUtc):undefined}><i/>{name} · {state==="available"?tr(lang,"Available","Dostępne"):state==="stale"?tr(lang,"Stale","Nieaktualne"):state==="loading"?tr(lang,"Loading","Ładowanie"):tr(lang,"Unavailable","Niedostępne")}</span>;
}
function DataState({lang,failed}:{lang:Language;failed?:boolean}){return <p role="status" className="overview-empty">{failed?tr(lang,"Data source unavailable.","Źródło danych niedostępne."):tr(lang,"Loading data…","Ładowanie danych…")}</p>;}
function Metric({label,value,unit}:{label:string;value:string|number;unit?:string}) {
  return <div className="overview-metric"><span>{label}</span><strong>{value}{unit&&<small> {unit}</small>}</strong></div>;
}
function CardHeader({title,icon:Icon,link}:{title:string;icon:typeof Telescope;link:string}){return <div className="flex items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-semibold"><span className="overview-card-icon"><Icon className="size-4"/></span>{title}</h2><Link to={link} aria-label={title} className="lab-view-button"><ArrowUpRight className="size-4"/></Link></div>;}
function Action({to,children}:{to:string;children:React.ReactNode}){return <Link to={to} className="overview-action">{children}<ArrowUpRight className="size-4"/></Link>;}
function scaleText(level:number|null,lang:Language){return level===null?"—":tr(lang,["Quiet","Minor","Moderate","Strong","Severe","Extreme"][level]??"—",["Spokojnie","Mała","Umiarkowana","Silna","Bardzo silna","Ekstremalna"][level]??"—");}
function historyRows(rows:Row[],field:string,now:number,valid:(row:Row)=>boolean=()=>true){
  return rows.filter(valid).map(row=>({time:tstamp(row.time_tag),value:numeric(row[field])})).filter(row=>Number.isFinite(row.time)&&row.time>=now-dayMs&&row.time<=now&&row.value!==null).sort((a,b)=>a.time-b.time);
}
const forecastLocations=[["Warszawa",52.2297,21.0122],["Kraków",50.0647,19.945],["Gdańsk",54.352,18.6466],["London",51.5072,-.1276],["New York",40.7128,-74.006]] as const;
const dailyFacts:{id:IllustrationId;en:string;pl:string;textEn:string;textPl:string;route:string;source:string}[]=[
  {id:"basics-ld",en:"Lunar distance",pl:"Odległość księżycowa",textEn:"One lunar distance is approximately 384,400 km.",textPl:"Jedna odległość księżycowa to około 384 400 km.",route:"/education",source:"https://science.nasa.gov/moon/facts/"},
  {id:"topic-constellations",en:"Satellite constellations",pl:"Konstelacje satelitów",textEn:"Multiple spacecraft can coordinate coverage over the Earth.",textPl:"Wiele satelitów może wspólnie zapewniać zasięg nad Ziemią.",route:"/education/satellites",source:"https://science.nasa.gov/earth/earth-observatory/catalog-of-earth-satellite-orbits/"},
  {id:"solarSystem-moon",en:"Synchronous rotation",pl:"Rotacja synchroniczna",textEn:"The Moon rotates once per orbit, so roughly the same side faces Earth.",textPl:"Księżyc obraca się raz na obieg, więc niemal ta sama strona jest skierowana ku Ziemi.",route:"/education/satellites",source:"https://science.nasa.gov/moon/facts/"},
  {id:"topic-aurora",en:"Aurora",pl:"Zorza polarna",textEn:"Charged particles can excite gases in Earth's upper atmosphere.",textPl:"Naładowane cząstki mogą wzbudzać gazy w górnej atmosferze Ziemi.",route:"/education/space-weather",source:"https://www.swpc.noaa.gov/phenomena/aurora"},
  {id:"measurements-orbital-period",en:"Orbital period",pl:"Okres orbitalny",textEn:"A satellite's period depends on the size of its orbit.",textPl:"Okres satelity zależy od rozmiaru jego orbity.",route:"/education/orbits",source:"https://science.nasa.gov/solar-system/orbits-and-keplers-laws/"},
  {id:"asteroids-bennu",en:"Bennu",pl:"Bennu",textEn:"OSIRIS-REx returned material from asteroid Bennu to Earth.",textPl:"OSIRIS-REx dostarczył próbki z asteroidy Bennu na Ziemię.",route:"/education",source:"https://science.nasa.gov/mission/osiris-rex/"},
];

export function MissionOverview({lang,watchedAsteroids,watchedSatellites}:{lang:Language;watchedAsteroids:string[];watchedSatellites:WatchedSatellite[]}) {
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  const [params,setParams]=useSearchParams();
  const [now,setNow]=useState(Date.now);
  const [loc,setLoc]=useState("Warszawa");
  const [customLat,setCustomLat]=useState("52.2297"),[customLon,setCustomLon]=useState("21.0122");
  const [eventFilter,setEventFilter]=useState("all"),[eventDays,setEventDays]=useState(7);
  const [selectedAsteroid,setSelectedAsteroid]=useState<string>();
  const [selectedSatellite,setSelectedSatellite]=useState<number>();
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const today=day(now),endDate=day(Date.parse(today)+6*dayMs);
  const nasa=useOverviewSource(today,()=>getDashboardData(today,endDate,false,true),30*minute);
  const catalog=useOverviewSource("catalog",()=>getCatalog("size=25&sort=epoch"),30*minute);
  const iss=useOverviewSource("iss",()=>getSatellite(25544),10*minute);
  const scales=useOverviewSource("scales",()=>weather<ScaleProduct>("scales"),5*minute);
  const kp=useOverviewSource("kp",()=>weather<Row[]>("kp"),5*minute);
  const wind=useOverviewSource("wind",()=>weather<Row[]>("wind"),5*minute);
  const magnetic=useOverviewSource("magnetic",()=>weather<Row[]>("magnetic"),5*minute);
  const aurora=useOverviewSource("aurora",()=>weather<{"Forecast Time":string}>("aurora",true),5*minute);
  const bulletin=useOverviewSource("bulletin",()=>weather<{issue_datetime:string;product_id:string;message?:string}[]>("warnings"),5*minute);
  const watchedKey=watchedSatellites.slice(0,5).map(item=>item.group+":"+item.id).join(",");
  const watchedData=useOverviewSource(watchedKey,()=>Promise.all(watchedSatellites.slice(0,5).filter(item=>item.id!==25544).map(async item=>{
    try {return {item,snapshot:await getSatellite(item.id,item.group)};}catch{return {item,snapshot:undefined};}
  })),10*minute);
  const timestampMinute=Math.floor(now/minute)*minute;
  const flybys=useMemo(()=>(nasa.data?.objects??[]).filter(item=>item.orbitingBody==="Earth"&&(item.closeApproachEpochMs??0)>=timestampMinute&&(item.closeApproachEpochMs??0)<Date.parse(today)+7*dayMs).sort((a,b)=>(a.closeApproachEpochMs??0)-(b.closeApproachEpochMs??0)),[nasa.data,timestampMinute,today]);
  const closest=flybys.filter(item=>item.missDistanceLunar>0).sort((a,b)=>a.missDistanceLunar-b.missDistanceLunar)[0];
  const largest=flybys.filter(item=>Number.isFinite(item.diameterAverageMeters)&&item.diameterAverageMeters>0).sort((a,b)=>b.diameterAverageMeters-a.diameterAverageMeters)[0];
  const hazardous=new Set(flybys.filter(item=>item.isPotentiallyHazardous).map(item=>item.id)).size;
  const days=Array.from({length:7},(_,i)=>{const date=day(Date.parse(today)+i*dayMs);return {date,count:flybys.filter(item=>item.closeApproachDate===date).length};});
  const kpRows=useMemo(()=>historyRows(kp.data?.data??[],"Kp",timestampMinute),[kp.data,timestampMinute]);
  const validWind=(row:Row)=>row.active===true&&row.overall_quality===0;
  const windRows=useMemo(()=>historyRows(wind.data?.data??[],"proton_speed",timestampMinute,validWind),[wind.data,timestampMinute]);
  const newestWind=(wind.data?.data??[]).filter(validWind).sort((a,b)=>tstamp(b.time_tag)-tstamp(a.time_tag)).find(row=>numeric(row.proton_speed)!==null);
  const bz=(magnetic.data?.data??[]).filter(validWind).sort((a,b)=>tstamp(b.time_tag)-tstamp(a.time_tag)).find(row=>numeric(row.bz_gsm)!==null);
  const kpValue=kpRows.at(-1)?.value??null;
  const currentScales=scales.data?.data["0"];
  const latestBulletin=bulletin.data?.data[0];
  const selectedLocation=forecastLocations.find(item=>item[0]===loc);
  const latitude=selectedLocation?.[1]??Number(customLat),longitude=selectedLocation?.[2]??Number(customLon);
  const locationValid=!!selectedLocation||customLat.trim()!==""&&customLon.trim()!==""&&Math.abs(latitude)<=90&&Math.abs(longitude)<=180;
  const issOrbit=useMemo(()=>iss.data?makeOrbit(iss.data.data):null,[iss.data]);
  const issPosition=issOrbit?stateAt(issOrbit,now):null;
  const passes=useMemo(()=>iss.data&&locationValid?predictPasses(iss.data.data,latitude,longitude,10,timestampMinute,timestampMinute+dayMs)?.filter(pass=>!pass.clipped)??[]:[],[iss.data,latitude,longitude,locationValid,timestampMinute]);
  const nextPass=passes[0];
  const planLink="/satellites/passes?"+new URLSearchParams({id:"25544",group:"stations",lat:String(latitude),lon:String(longitude)});
  const watchedSatRows=useMemo(()=>watchedSatellites.slice(0,5).map(item=>{
    const snapshot=item.id===25544?iss.data:watchedData.data?.find(row=>row.item.id===item.id)?.snapshot;
    const position=snapshot?stateAt(makeOrbit(snapshot.data),timestampMinute):null;
    const pass=snapshot&&locationValid?predictPasses(snapshot.data,latitude,longitude,10,timestampMinute,timestampMinute+dayMs)?.find(pass=>!pass.clipped):undefined;
    return {item,snapshot,position,pass};
  }),[watchedKey,iss.data,watchedData.data,timestampMinute,locationValid,latitude,longitude]);
  const previewObjects=useMemo(()=>{
    const data=new Map((catalog.data?.items??[]).slice(0,8).map(item=>[item.noradId,item]));
    for(const row of watchedData.data??[])if(row.snapshot)data.set(row.item.id,row.snapshot.data);
    if(iss.data){data.delete(25544);return [iss.data.data,...data.values()];}
    return [...data.values()];
  },[catalog.data,watchedData.data,iss.data]);
  const previewGroups=useMemo(()=>({25544:"stations",...Object.fromEntries(watchedSatellites.map(item=>[item.id,item.group]))}),[watchedKey]);
  const satelliteView=params.get("view")==="satellites"||params.get("view")==="earth";
  const events:OverviewEvent[]=[
    ...flybys.map(item=>({kind:"asteroid" as const,time:item.closeApproachEpochMs!,title:item.name,description:`${fmt(item.missDistanceLunar,2)} LD · NASA NeoWs`,source:"NASA NeoWs",link:astroLink(item.id),watched:watchedAsteroids.includes(item.id)})),
    ...passes.map(pass=>({kind:"satellite" as const,time:pass.rise,title:"ISS · "+loc,description:`${t("Modelled pass","Przelot modelowy")} · ${fmt(pass.elevation)}°`,source:"CelesTrak / SGP4",link:planLink,watched:watchedSatellites.some(item=>item.id===25544)})),
    ...watchedSatRows.filter(item=>item.item.id!==25544&&item.pass).map(row=>({kind:"satellite" as const,time:row.pass!.rise,title:row.item.name,description:t("Modelled pass","Przelot modelowy"),source:"CelesTrak / SGP4",link:satelliteLink(row.item.id,row.item.group),watched:true})),
    ...Object.entries(scales.data?.data??{}).filter(([key,value])=>key!=="0"&&Number(value.G?.Scale)>0).map(([,value])=>({kind:"weather" as const,time:parseUtc(value.DateStamp+"T00:00:00"),title:t("Geomagnetic forecast","Prognoza geomagnetyczna"),description:"G"+value.G.Scale+" · "+t("Daily forecast","Prognoza dobowa"),source:"NOAA SWPC",link:"/space-weather/geomagnetic",watched:false})),
  ].filter(event=>event.time>=timestampMinute&&event.time<=timestampMinute+eventDays*dayMs&&(eventFilter==="all"||eventFilter===event.kind||eventFilter==="watched"&&event.watched)).sort((a,b)=>a.time-b.time).slice(0,12);
  const nasaSource=nasa.data?{sourceUrl:"https://api.nasa.gov/",status:nasa.data.status??"available" as const,retrievedAtUtc:nasa.data.lastSyncedAtUtc}:undefined;
  const regimeRows=Object.entries(catalog.data?.distribution??{}).sort((a,b)=>b[1]-a[1]);
  const latestAgeHours=catalog.data?.items[0]?(now-Date.parse(catalog.data.items[0].epochUtc))/3600000:undefined;
  const maxCount=Math.max(1,...days.map(item=>item.count));
  const fact=dailyFacts[Math.floor(Date.parse(today)/dayMs)%dailyFacts.length];
  const history=missions.find(mission=>mission.id==="sputnik"&&today.slice(5)==="10-04"||mission.id==="hubble"&&today.slice(5)==="04-24"||mission.id==="explorer"&&today.slice(5)==="01-31"||mission.id==="iss"&&today.slice(5)==="11-20"||mission.id==="landsat"&&today.slice(5)==="07-23"||mission.id==="goes"&&today.slice(5)==="10-16"||mission.id==="meteosat"&&today.slice(5)==="11-23");
  return <div className="space-y-6 overview-dashboard">
    <header className="overview-header"><div><h1 className="text-3xl font-semibold tracking-tight">{t("Space overview","Przegląd kosmosu")}</h1><p className="mt-1 text-sm text-muted-foreground">{t("Space situational awareness · near-Earth objects, satellites and space weather.","Monitoring przestrzeni kosmicznej · obiekty bliskie Ziemi, satelity i pogoda kosmiczna.")}</p></div><div className="space-y-2"><p className="flex items-center gap-2 font-mono text-sm text-cyan-200"><Clock className="size-4"/>{formatUtc(now)}</p><div className="flex flex-wrap gap-1"><SourceStatus name="NASA NeoWs" source={nasaSource} failed={nasa.failed} loading={!nasa.data} lang={lang}/><SourceStatus name="CelesTrak GP" source={catalog.data} failed={catalog.failed} loading={!catalog.data} lang={lang}/><SourceStatus name="NOAA SWPC" source={scales.data} failed={scales.failed} loading={!scales.data} lang={lang}/></div></div></header>
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="overview-card"><CardHeader title={t("Asteroid monitoring","Monitoring asteroid")} icon={Telescope} link="/asteroids"/>
        <div className="overview-mini-art"><IllustrationFrame id="dashboard-asteroids" label={t("Heliocentric asteroid trajectory","Trajektoria heliocentryczna asteroidy")} lang={lang}><SunSymbol x={92} y={67} r={16}/><OrbitPath x={92} rx={58} ry={38} angle={0}/><Earth x={150} y={67} r={12}/><OrbitPath x={129} rx={89} ry={27} angle={-25} stroke="#fbbf24" dash/><Rock x={191} y={29} r={10}/></IllustrationFrame></div>
        {nasa.data?<><div className="grid grid-cols-2 gap-2"><Metric label={t("Upcoming · 7 days","Nadchodzące · 7 dni")} value={flybys.length}/><Metric label="PHA" value={hazardous}/></div>
          <div className="overview-bars" aria-label={t("Flybys by UTC day","Przeloty według dnia UTC")}>{days.map(item=><Link key={item.date} to={"/asteroids/flybys?date="+item.date} aria-label={item.date+" · "+item.count}><strong>{item.count}</strong><i style={{height:Math.max(3,item.count/maxCount*60)+"px"}}/><span>{item.date.slice(5)}</span><span className="overview-bar-tooltip">{item.date} UTC · {item.count} {t("flybys","przelotów")}</span></Link>)}</div>
          <div className="overview-object-rows">{([["Next flyby","Najbliższy czasowo",flybys[0]],["Closest distance","Najmniejsza odległość",closest],["Largest estimated","Największa szacowana",largest]] as const).map(([en,pl,object])=><div key={en}><span>{t(en,pl)}</span>{object?<><Link className={linkClass} to={astroLink(object.id)}>{object.name}</Link><small>{object===largest?fmt(object.diameterAverageMeters,0)+" m":fmt(object.missDistanceLunar,2)+" LD · "+formatUtc(object.closeApproachEpochMs??0)}</small></>:<strong>—</strong>}</div>)}</div>
          <p className="text-xs text-muted-foreground">{t("PHA is a size and orbit classification; impact probability is assessed separately.","PHA to klasyfikacja rozmiaru i orbity. Prawdopodobieństwo kolizji ocenia się osobno.")}</p></>:<DataState lang={lang} failed={nasa.failed}/>}
        <Action to="/asteroids">{t("Explore asteroids","Eksploruj asteroidy")}</Action>
      </Card>
      <Card className="overview-card"><CardHeader title={t("Satellite monitoring","Monitoring satelitów")} icon={Satellite} link="/satellites"/>
        <div className="overview-mini-art"><IllustrationFrame id="dashboard-satellites" label={t("Earth with orbital objects","Ziemia i obiekty orbitalne")} lang={lang}><Earth r={27}/><OrbitPath rx={80} ry={29} angle={-35}/><OrbitPath rx={62} ry={23} angle={36} stroke="#60a5fa"/><SatelliteSymbol x={181} y={37} s={.5}/><SatelliteSymbol x={61} y={91} s={.4}/></IllustrationFrame></div>
        {catalog.data?<><Metric label={t("Objects in CelesTrak active group","Obiekty w grupie active CelesTrak")} value={catalog.data.total.toLocaleString(lang)}/>
          <div className="overview-distribution">{regimeRows.map(([name,count])=><Link key={name} to={"/satellites/catalog?regime="+encodeURIComponent(name)} title={name+" · "+count} style={{width:catalog.data!.total?count/catalog.data!.total*100+"%":"0%",background:orbitRegimeColors[name]??orbitRegimeColors.Other}}/>)}</div>
          <div className="grid gap-1">{regimeRows.map(([name,count])=><Link className="overview-regime" key={name} to={"/satellites/catalog?regime="+encodeURIComponent(name)}><i style={{background:orbitRegimeColors[name]??orbitRegimeColors.Other}}/>{name}<span>{count.toLocaleString(lang)}</span><strong>{catalog.data?.total?fmt(count/catalog.data.total*100,1):"—"}%</strong></Link>)}</div>
          <p className="text-xs text-muted-foreground">{latestAgeHours!==undefined&&latestAgeHours<0?t("Newest epoch ahead of UTC","Najnowsza epoka wyprzedza UTC"):t("Latest element age (sample)","Wiek najnowszych elementów (próbka)")} · {latestAgeHours===undefined?"—":fmt(Math.abs(latestAgeHours),1)+" h"}</p></>:<DataState lang={lang} failed={catalog.failed}/>}
        <div className="overview-iss"><div className="flex justify-between"><Link to={satelliteLink(25544)} className="font-semibold text-cyan-200">ISS</Link><span className="text-xs text-muted-foreground">SGP4</span></div><div className="grid grid-cols-2 gap-2"><Metric label={t("Altitude","Wysokość")} value={fmt(issPosition?.altitude)} unit="km"/><Metric label={t("Speed","Prędkość")} value={fmt(issPosition?.speed,3)} unit="km/s"/></div><p className="text-xs text-muted-foreground">{fmt(issPosition?.latitude,2)}°, {fmt(issPosition?.longitude,2)}° · {t("Next pass","Następny przelot")} {nextPass?formatUtc(nextPass.rise):"—"}</p><div className="flex flex-wrap gap-2"><Link className={linkClass+" text-xs"} to="/satellites/tracker?id=25544&group=stations">{t("Track ISS","Śledź ISS")}</Link><Link className={linkClass+" text-xs"} to={planLink}>{t("Plan observation","Zaplanuj obserwację")}</Link></div></div>
        <Action to="/satellites/tracker">{t("Explore satellites","Eksploruj satelity")}</Action>
      </Card>
      <Card className="overview-card"><CardHeader title={t("Space weather","Pogoda kosmiczna")} icon={Sun} link="/space-weather"/>
        <div className="overview-mini-art"><IllustrationFrame id="dashboard-solar-wind" label={t("Solar wind","Wiatr słoneczny")} lang={lang}><SunSymbol x={36} r={27}/><Flow x={68} width={110} y={40}/><Earth x={204} r={19}/></IllustrationFrame></div>
        <div className="grid grid-cols-3 gap-1">{(["R","S","G"] as const).map((key,i)=>{const level=numeric(currentScales?.[key]?.Scale);return <div key={key} className="overview-scale" data-level={level??"unknown"}><span>{[t("Radio blackouts","Zakłócenia radiowe"),t("Radiation storm","Burze radiacyjne"),t("Geomagnetic storm","Burze geomagnetyczne")][i]}</span><strong>{level===null?"—":key+level}</strong><small>{scaleText(level,lang)}</small></div>;})}</div>
        {currentScales&&<p className="text-xs text-muted-foreground">{currentScales.DateStamp} {currentScales.TimeStamp} UTC · NOAA</p>}
        <div className="overview-kp"><div className="flex items-center justify-between text-xs"><span>Kp</span><strong className="text-cyan-200">{fmt(kpValue,2)}</strong></div><div className="overview-kp-scale">{Array.from({length:10},(_,i)=><span key={i} style={{background:i<4?"#267e7b":i<6?"#a07833":i<8?"#b65e35":"#ac4755"}}>{i}{kpValue!==null&&Math.round(kpValue)===i&&<i/>}</span>)}</div></div>
        <div className="grid grid-cols-3 gap-1"><Metric label={t("Solar wind","Wiatr słoneczny")} value={fmt(numeric(newestWind?.proton_speed),0)} unit="km/s"/><Metric label={t("Density","Gęstość")} value={fmt(numeric(newestWind?.proton_density))} unit="cm⁻³"/><Metric label="Bz GSM" value={fmt(numeric(bz?.bz_gsm))} unit="nT"/></div>
        <Link className="overview-bulletin" to="/alerts/space-weather">{t("Latest available NOAA bulletin","Najnowszy dostępny komunikat NOAA")}<strong>{latestBulletin?.product_id??"—"}</strong><small>{latestBulletin?.issue_datetime?formatUtc(parseUtc(latestBulletin.issue_datetime)):t("No bulletin available","Brak dostępnego komunikatu")}</small>{latestBulletin?.message&&<small className="line-clamp-2">{latestBulletin.message.split(/\r?\n/).find(line=>line.trim().length>20)}</small>}</Link>
        <Action to="/space-weather">{t("Explore space weather","Sprawdź pogodę kosmiczną")}</Action>
      </Card>
    </div>
    <div className="grid gap-4 xl:grid-cols-[1.4fr_1fr]">
      <Card className="overview-card"><div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">{t("Orbital visualization","Wizualizacja orbit")}</h2><div className="explorer-tabs"><button type="button" aria-pressed={!satelliteView} onClick={()=>setParams({view:"asteroids"})}>{t("Asteroids","Asteroidy")}</button><button type="button" aria-pressed={satelliteView} onClick={()=>setParams({view:"satellites"})}>{t("Satellites","Satelity")}</button></div></div>
        <Suspense fallback={<DataState lang={lang}/>}>{satelliteView?<EarthPreview lang={lang} objects={previewObjects} groups={previewGroups} time={now} initialSelectedId={selectedSatellite} onSelect={setSelectedSatellite}/>:<SolarSystem compact lang={lang} apiAsteroids={nasa.data?.objects??emptyAsteroids} watchedIds={watchedAsteroids} initialSelectedId={selectedAsteroid} onSelectAsteroid={setSelectedAsteroid}/>}</Suspense>
      </Card>
      <Card className="overview-card"><h2 className="flex gap-2 font-semibold"><CalendarDays className="size-5 text-cyan-300"/>{t("Space timeline","Oś wydarzeń kosmicznych")}</h2><div className="flex flex-wrap gap-2"><select className="lab-select" aria-label={t("Event type","Typ wydarzenia")} value={eventFilter} onChange={event=>setEventFilter(event.target.value)}>{[["all",t("All","Wszystkie")],["asteroid",t("Asteroids","Asteroidy")],["satellite",t("Satellites","Satelity")],["weather",t("Space weather","Pogoda kosmiczna")],["watched",t("Watched","Obserwowane")]].map(([id,label])=><option key={id} value={id}>{label}</option>)}</select><select className="lab-select" aria-label={t("Event range","Zakres wydarzeń")} value={eventDays} onChange={event=>setEventDays(Number(event.target.value))}>{[1,3,7].map(value=><option key={value} value={value}>{value} {t("days","dni")}</option>)}</select></div>
        <div className="overview-timeline">{events.length?events.map((event,index)=><Link key={event.title+event.time+index} to={event.link}><i className={"timeline-dot "+event.kind}/><div><time>{formatUtc(event.time)}</time><strong>{event.title}{event.watched&&" ★"}</strong><small>{event.description} · {event.source}</small></div><ArrowUpRight className="size-4"/></Link>):<p className="overview-empty">{t("No upcoming events in the available data.","Brak nadchodzących wydarzeń w dostępnych danych.")}</p>}</div>
      </Card>
    </div>
    <Card className="overview-card"><h2 className="flex items-center gap-2 font-semibold"><Eye className="size-5 text-cyan-300"/>{t("What can you observe?","Co możesz zobaczyć?")}</h2>
      <div className="flex flex-wrap items-center gap-2"><MapPin className="size-4 text-cyan-300"/><select className="lab-select" aria-label={t("Observation location","Lokalizacja obserwacji")} value={loc} onChange={event=>setLoc(event.target.value)}>{forecastLocations.map(([name])=><option key={name}>{name}</option>)}<option value="custom">{t("Custom coordinates","Własne współrzędne")}</option></select>{loc==="custom"&&<><input aria-label={t("Latitude","Szerokość geograficzna")} className="explorer-input max-w-36" type="number" min="-90" max="90" value={customLat} onChange={event=>setCustomLat(event.target.value)}/><input aria-label={t("Longitude","Długość geograficzna")} className="explorer-input max-w-36" type="number" min="-180" max="180" value={customLon} onChange={event=>setCustomLon(event.target.value)}/></>}</div>
      <div className="grid gap-3 md:grid-cols-2"><div className="overview-iss"><h3 className="font-semibold">{t("Next geometric ISS pass","Najbliższy geometryczny przelot ISS")}</h3>{nextPass?<><div className="grid grid-cols-2 gap-2"><Metric label={t("Maximum elevation","Maks. elewacja")} value={fmt(nextPass.elevation)} unit="°"/><Metric label={t("Peak azimuth","Azymut maksimum")} value={fmt(nextPass.azimuth)} unit="°"/></div><p className="text-xs text-muted-foreground">{formatUtc(nextPass.rise)} – {formatUtc(nextPass.set)}</p><p className="text-sm">{nextPass.visible?t("Potentially visible under suitable conditions.","Potencjalnie widoczny przy odpowiednich warunkach."):t("Geometry only; optical visibility conditions are unfavorable.","Przelot geometryczny, warunki widoczności optycznej niekorzystne.")}</p></>:<p className="text-sm text-muted-foreground">{t("No valid pass above 10° in the next 24 hours within the available model window.","Brak poprawnego przelotu powyżej 10° w następnych 24 h w dostępnym oknie modelu.")}</p>}<Link className={linkClass+" text-sm"} to={planLink}>{t("Open pass planner","Otwórz planer przelotów")}</Link></div>
      <div className="overview-iss"><h3 className="font-semibold">{t("Aurora forecast","Prognoza zorzy")}</h3><p className="text-sm text-cyan-200">{aurora.data?.data["Forecast Time"]?formatUtc(aurora.data.data["Forecast Time"]):"—"}</p><p className="text-xs text-muted-foreground">{t("Auroral visibility depends on location, darkness, cloud cover and actual activity. Local weather is unavailable.","Widoczność zorzy zależy od położenia, ciemności, zachmurzenia i aktywności. Brak danych lokalnej pogody.")}</p><Link className={linkClass+" text-sm"} to="/space-weather/aurora">{t("Open aurora map","Otwórz mapę zorzy")}</Link></div></div>
    </Card>
    <section className="space-y-3"><h2 className="text-xl font-semibold">{t("Space trends · last 24 hours","Trendy kosmiczne · ostatnie 24 godziny")}</h2><div className="grid gap-4 lg:grid-cols-2">{kpRows.length?<Series title={t("Planetary Kp · UTC","Planetarny Kp · UTC")} rows={kpRows}/>:<Card className="overview-card"><h3>Kp</h3><p className="overview-empty">{t("No measurements in the last 24 hours.","Brak pomiarów w ostatnich 24 godzinach.")}</p></Card>}{windRows.length?<Series title={t("Solar wind speed · UTC","Prędkość wiatru słonecznego · UTC")} rows={windRows} unit="km/s"/>:<Card className="overview-card"><h3>{t("Solar wind speed","Prędkość wiatru słonecznego")}</h3><p className="overview-empty">{t("No measurements in the last 24 hours.","Brak pomiarów w ostatnich 24 godzinach.")}</p></Card>}</div><p className="text-xs text-muted-foreground">NOAA SWPC · {t("observed product values","wartości produktów obserwacyjnych")}</p></section>
    <Card className="overview-card"><h2 className="flex items-center gap-2 font-semibold"><Star className="size-5 text-cyan-300"/>{t("Your watchlist","Obserwowane obiekty")}</h2>{!watchedAsteroids.length&&!watchedSatellites.length?<div className="overview-empty">{t("Save asteroids or satellites to see their next events here.","Zapisz asteroidy lub satelity, aby zobaczyć ich najbliższe wydarzenia.")}<div className="mt-3 flex gap-3"><Link className={linkClass} to="/asteroids">{t("Asteroid catalog","Katalog asteroid")}</Link><Link className={linkClass} to="/satellites/catalog">{t("Satellite catalog","Katalog satelitów")}</Link></div></div>:<div className="grid gap-3 md:grid-cols-2">{watchedAsteroids.slice(0,5).map(id=>{const object=flybys.find(item=>item.id===id);return <Link key={id} className="overview-watch-row" to={astroLink(id)}><Telescope className="size-4 text-cyan-300"/><div><strong>{object?.name??id}</strong><small>{object?fmt(object.missDistanceLunar,2)+" LD · "+formatUtc(object.closeApproachEpochMs??0)+(object.isPotentiallyHazardous?" · PHA":""):t("No upcoming encounter in this window","Brak nadchodzącego przelotu w tym okresie")}</small></div></Link>})}{watchedSatRows.map(row=><Link key={row.item.id} className="overview-watch-row" to={"/satellites/tracker?"+new URLSearchParams({id:String(row.item.id),group:row.item.group})}><Satellite className="size-4 text-cyan-300"/><div><strong>{row.item.name}</strong><small>{fmt(row.position?.altitude)} km · {row.snapshot?.data.regime??"—"} · {row.pass?formatUtc(row.pass.rise):"—"}</small></div></Link>)}</div>}<Action to="/watchlist">{t("Open watchlist","Otwórz obserwowane")}</Action></Card>
    <div className="grid gap-4 lg:grid-cols-2"><Card className="overview-card"><h2 className="font-semibold">{t("Space fact of the day","Kosmiczna ciekawostka dnia")}</h2><EducationIllustration id={fact.id} label={t(fact.en,fact.pl)} lang={lang}/><h3 className="font-semibold">{t(fact.en,fact.pl)}</h3><p className="text-sm text-muted-foreground">{t(fact.textEn,fact.textPl)}</p><div className="flex flex-wrap gap-3"><Link className={linkClass} to={fact.route}>{t("Learn more","Dowiedz się więcej")}</Link><a className={linkClass} href={fact.source} target="_blank" rel="noreferrer">{t("Source","Źródło")}</a></div></Card>
      {history&&<Card className="overview-card"><h2 className="font-semibold">{t("On this day in space history","Tego dnia w historii kosmosu")}</h2><MissionIllustration id={history.id} name={history.name} lang={lang}/><h3>{history.name} · {history.date[lang==="pl"?1:0]}</h3><p className="text-sm text-muted-foreground">{history.significance[lang==="pl"?1:0]}</p><a className={linkClass} href={history.url} target="_blank" rel="noreferrer">{t("Official source","Oficjalne źródło")}</a></Card>}
      <Card className="overview-card"><h2 className="font-semibold">{t("Data sources and status","Źródła i status danych")}</h2>{([["NASA NeoWs",nasaSource,nasa.failed],["CelesTrak GP",catalog.data,catalog.failed],["NOAA scales",scales.data,scales.failed],["NOAA Kp",kp.data,kp.failed],["NOAA solar wind",wind.data,wind.failed],["NOAA magnetic field",magnetic.data,magnetic.failed],["NOAA aurora",aurora.data,aurora.failed],["NOAA bulletins",bulletin.data,bulletin.failed]] as const).map(([name,source,failed])=><div className="grid gap-1" key={name}><SourceStatus name={name} source={source} failed={failed} loading={!source} lang={lang}/>{source&&<SourceLine name={name} source={source} lang={lang}/>}</div>)}<p className="text-xs text-muted-foreground">{t("Data availability describes source access, not space safety. Satellite positions and passes are model estimates.","Dostępność danych opisuje stan źródeł. Pozycje i przeloty satelitów są szacunkami modelowymi.")}</p></Card>
    </div>
  </div>;
}
