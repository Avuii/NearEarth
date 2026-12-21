import { useEffect, useRef, useState } from "react";
import { LocateFixed, MapPin, Maximize, Minimize, Minus, Plus, RotateCcw, Search } from "lucide-react";
import { eciToEcf, gstime } from "satellite.js";
import earthMap from "../assets/2k_earth_daymap.jpg";
import type { Language } from "../lib/i18n";
import { LabToggle } from "./simulation-controls";
import { sunDirection } from "./orbits";
import { tr } from "./shared";
import { auroraValue, mapPoint, project, type AuroraGrid, type Projection } from "./observation-geo";
export { makeAuroraGrid, auroraValue } from "./observation-geo";

export type ObservationLocation = { name:string; lat:string; lon:string };
export const observationCities = [
  ["Warszawa",52.2297,21.0122],["Kraków",50.0647,19.945],["Gdańsk",54.352,18.6466],["Wrocław",51.1079,17.0385],
  ["Poznań",52.4064,16.9252],["Łódź",51.7592,19.456],["Tromsø",69.6492,18.9553],["Reykjavík",64.1466,-21.9426],
  ["Helsinki",60.1699,24.9384],["Stockholm",59.3293,18.0686],["Oslo",59.9139,10.7522],["London",51.5072,-.1276],
  ["Berlin",52.52,13.405],["Paris",48.8566,2.3522],["Rome",41.9028,12.4964],["Madrid",40.4168,-3.7038],
  ["New York",40.7128,-74.006],["Toronto",43.6532,-79.3832],["Fairbanks",64.8378,-147.7164],["Anchorage",61.2181,-149.9003],
  ["Vancouver",49.2827,-123.1207],["Tokyo",35.6762,139.6503],["Sydney",-33.8688,151.2093],["Hobart",-42.8821,147.3272],
  ["Dunedin",-45.8788,170.5028],["Santiago",-33.4489,-70.6693],["Cape Town",-33.9249,18.4241],
] as const;
export const defaultLocation:ObservationLocation={name:"Warszawa",lat:"52.2297",lon:"21.0122"};
export function validLocation(location:ObservationLocation) {
  return location.lat.trim()!==""&&location.lon.trim()!==""&&Number.isFinite(Number(location.lat))&&Number.isFinite(Number(location.lon))&&Math.abs(Number(location.lat))<=90&&Math.abs(Number(location.lon))<=180;
}
export function readObservationLocation():ObservationLocation {
  try {const value=JSON.parse(localStorage.getItem("nearearth-observation-location")??"null");if(value&&typeof value.name==="string"&&typeof value.lat==="string"&&typeof value.lon==="string"&&validLocation(value))return value;}catch{}
  return defaultLocation;
}
export function saveObservationLocation(value:ObservationLocation) {
  if(validLocation(value))try{localStorage.setItem("nearearth-observation-location",JSON.stringify(value));}catch{}
}
const normalizeSearch=(value:string)=>value.toLowerCase().normalize("NFD").replace(/\p{Diacritic}/gu,"").replace(/ł/g,"l");
export function ObservationLocationSelector({lang,location,onChange}:{lang:Language;location:ObservationLocation;onChange:(value:ObservationLocation)=>void}) {
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  const [query,setQuery]=useState("");
  const [geoError,setGeoError]=useState(false);
  const [locating,setLocating]=useState(false);
  const [manual,setManual]=useState(true);
  const matches=observationCities.filter(([name])=>normalizeSearch(name).includes(normalizeSearch(query))).slice(0,8);
  const selectCity=([name,lat,lon]:typeof observationCities[number])=>{onChange({name,lat:String(lat),lon:String(lon)});setQuery("");};
  const locate=()=>{
    setGeoError(false);setLocating(true);
    if(!navigator.geolocation){setGeoError(true);setLocating(false);return;}
    navigator.geolocation.getCurrentPosition(position=>{onChange({name:t("My location","Moja lokalizacja"),lat:position.coords.latitude.toFixed(5),lon:position.coords.longitude.toFixed(5)});setLocating(false);},()=>{setGeoError(true);setLocating(false);},{timeout:10000});
  };
  return <div className="observation-location-controls"><div className="flex items-center gap-2"><MapPin className="size-4 text-cyan-300"/><strong>{location.name||t("Custom location","Własna lokalizacja")}</strong><span className="text-xs text-muted-foreground">{location.lat}°, {location.lon}°</span></div>
    <div className="relative"><div className="flex items-center gap-2"><Search className="size-4 text-cyan-300"/><input className="explorer-input" type="search" value={query} aria-label={t("Search city","Szukaj miasta")} placeholder={t("Search local city list","Przeszukaj listę miast")} onChange={event=>setQuery(event.target.value)} /></div>
      {query.trim()&&<div className="explorer-results">{matches.length?matches.map(city=><button type="button" key={city[0]} onClick={()=>selectCity(city)}>{city[0]}<span>{city[1]}°, {city[2]}°</span></button>):<p>{t("No city in the local list. Enter coordinates.","Brak miasta na lokalnej liście. Wpisz współrzędne.")}</p>}</div>}</div>
    <div className="flex flex-wrap gap-2">{observationCities.slice(0,3).map(city=><button type="button" className="lab-view-button" key={city[0]} onClick={()=>selectCity(city)}>{city[0]}</button>)}<button type="button" className="lab-view-button" disabled={locating} onClick={locate}><LocateFixed className="size-4"/>{t("Use my location","Użyj mojej lokalizacji")}</button></div>
    <LabToggle label={t("Custom coordinates","Własne współrzędne")} checked={manual} onChange={setManual}/>
    {manual&&<div className="grid gap-2 grid-cols-2"><label className="solar-field">{t("Latitude (°)","Szerokość (°)")}<input type="number" step="any" min={-90} max={90} required className="explorer-input" value={location.lat} onChange={event=>onChange({...location,name:t("Custom location","Własna lokalizacja"),lat:event.target.value})}/></label>
      <label className="solar-field">{t("Longitude (°)","Długość (°)")}<input type="number" step="any" min={-180} max={180} required className="explorer-input" value={location.lon} onChange={event=>onChange({...location,name:t("Custom location","Własna lokalizacja"),lon:event.target.value})}/></label></div>}
    {geoError&&<p role="status" className="text-xs text-amber-300">{t("Location unavailable. Enter coordinates manually.","Lokalizacja niedostępna. Wprowadź współrzędne ręcznie.")}</p>}
  </div>;
}

type MapLayers={aurora:boolean;night:boolean;cities:boolean;grid:boolean;observer:boolean};
const rad=Math.PI/180;
function sunFixed(time:number) {return eciToEcf(sunDirection(time),gstime(new Date(time)));}
export function sunAltitudeAt(lat:number,lon:number,time:number) {
  if(![lat,lon,time].every(Number.isFinite))return NaN;
  const sun=sunFixed(time);
  return Math.asin(Math.max(-1,Math.min(1,Math.cos(lat*rad)*(Math.cos(lon*rad)*sun.x+Math.sin(lon*rad)*sun.y)+Math.sin(lat*rad)*sun.z)))/rad;
}

export function ObservationMap({lang,location,onChange,aurora,forecastTime}:{lang:Language;location:ObservationLocation;onChange:(value:ObservationLocation)=>void;aurora?:AuroraGrid;forecastTime?:number}) {
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  const canvas=useRef<HTMLCanvasElement>(null),root=useRef<HTMLDivElement>(null);
  const [texture,setTexture]=useState<ImageData>();
  const [mode,setMode]=useState<Projection>("world");
  const [layers,setLayers]=useState<MapLayers>({aurora:true,night:true,cities:false,grid:false,observer:true});
  const [settings,setSettings]=useState(false);
  const [zoom,setZoom]=useState(1);
  const [pan,setPan]=useState({x:0,y:0});
  const [hover,setHover]=useState<{lat:number;lon:number}|null>(null);
  const [fullscreen,setFullscreen]=useState(false);
  const [expanded,setExpanded]=useState(false);
  const down=useRef<{x:number;y:number;panX:number;panY:number;drag:boolean}|null>(null);
  const width=mode==="world"?720:480,height=mode==="world"?360:480;
  useEffect(()=>{
    const image=new Image();let active=true;
    image.onload=()=>{if(!active)return;const buffer=document.createElement("canvas");buffer.width=720;buffer.height=360;const ctx=buffer.getContext("2d");if(ctx){ctx.drawImage(image,0,0,720,360);setTexture(ctx.getImageData(0,0,720,360));}};
    image.src=earthMap;return()=>{active=false;};
  },[]);
  useEffect(()=>{
    const onFull=()=>setFullscreen(document.fullscreenElement===root.current);
    const onKey=(event:KeyboardEvent)=>{if(event.key==="Escape")setExpanded(false);};
    document.addEventListener("fullscreenchange",onFull);document.addEventListener("keydown",onKey);
    return()=>{document.removeEventListener("fullscreenchange",onFull);document.removeEventListener("keydown",onKey);};
  },[]);
  useEffect(()=>{
    const ctx=canvas.current?.getContext("2d");if(!ctx||!texture)return;
    const frame=ctx.createImageData(width,height);
    const time=forecastTime??Date.now();
    const sun=Number.isFinite(time)?sunFixed(time):undefined;
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      const point=mapPoint(x+.5,y+.5,width,height,mode);
      if(!point)continue;
      const i=(y*width+x)*4;
      const tx=Math.min(texture.width-1,Math.floor((point.lon+180)/360*texture.width)),ty=Math.min(texture.height-1,Math.max(0,Math.floor((90-point.lat)/180*texture.height)));
      const j=(ty*texture.width+tx)*4;
      let dim=.65;
      if(layers.night&&sun&&Math.cos(point.lat*rad)*(Math.cos(point.lon*rad)*sun.x+Math.sin(point.lon*rad)*sun.y)+Math.sin(point.lat*rad)*sun.z<0)dim=.30;
      let r=texture.data[j]*dim,g=texture.data[j+1]*dim,b=texture.data[j+2]*dim;
      const value=aurora&&layers.aurora?auroraValue(aurora,point.lat,point.lon):undefined;
      if(value!==undefined&&value>0){const alpha=Math.min(.92,Math.sqrt(value/100));r=r*(1-alpha)+70*alpha;g=g*(1-alpha)+255*alpha;b=b*(1-alpha)+160*alpha;}
      if(layers.grid&&(Math.abs(point.lat-Math.round(point.lat/30)*30)<.35||Math.abs(point.lon-Math.round(point.lon/30)*30)<.35)){r=r*.6+60;g=g*.6+90;b=b*.6+110;}
      frame.data[i]=r;frame.data[i+1]=g;frame.data[i+2]=b;frame.data[i+3]=255;
    }
    ctx.putImageData(frame,0,0);
    if(layers.cities){ctx.font="10px sans-serif";ctx.fillStyle="#e2e8f0";for(const [name,lat,lon] of observationCities){const point=project(lat,lon,width,height,mode);if(!point)continue;ctx.fillRect(point.x-1,point.y-1,3,3);ctx.fillText(name,point.x+4,point.y-3);}}
    if(layers.observer&&validLocation(location)){const point=project(Number(location.lat),Number(location.lon),width,height,mode);if(point){ctx.beginPath();ctx.arc(point.x,point.y,5,0,Math.PI*2);ctx.fillStyle="#22d3ee";ctx.fill();ctx.strokeStyle="#fff";ctx.lineWidth=1.5;ctx.stroke();}}
  },[texture,width,height,mode,layers,aurora,forecastTime,location.lat,location.lon]);
  const reset=()=>{setZoom(1);setPan({x:0,y:0});};
  const pointerLocation=(event:{clientX:number;clientY:number})=>{const rect=canvas.current?.getBoundingClientRect();return rect?mapPoint((event.clientX-rect.left)/rect.width*width,(event.clientY-rect.top)/rect.height*height,width,height,mode):null;};
  const toggleFull=async()=>{if(expanded){setExpanded(false);return;}if(document.fullscreenElement===root.current){await document.exitFullscreen();return;}try{if(!root.current?.requestFullscreen)throw new Error();await root.current.requestFullscreen();}catch{setExpanded(true);}};
  const selectPoint=(point:{lat:number;lon:number})=>onChange({name:t("Map location","Punkt na mapie"),lat:point.lat.toFixed(4),lon:point.lon.toFixed(4)});
  const hoverValue=hover&&aurora?auroraValue(aurora,hover.lat,hover.lon):undefined;
  const layerOptions:[keyof MapLayers,string,string][]=[["aurora","Auroral oval","Owal zorzowy"],["night","Day / night","Dzień / noc"],["cities","Cities","Miasta"],["grid","Geographic grid","Siatka geograficzna"],["observer","Observer","Obserwator"]];
  return <div ref={root} className={"observation-map"+(expanded?" explorer-expanded":"")}><div className="flex flex-wrap items-center justify-between gap-2"><div className="explorer-tabs">{([["world","World","Świat"],["north","Northern hemisphere","Półkula północna"],["south","Southern hemisphere","Półkula południowa"]] as const).map(([id,en,pl])=><button key={id} type="button" aria-pressed={mode===id} onClick={()=>{setMode(id);reset();}}>{t(en,pl)}</button>)}</div><div className="flex gap-1"><button type="button" className="lab-view-button" aria-label={t("Zoom in","Przybliż")} onClick={()=>setZoom(value=>Math.min(5,value*1.25))}><Plus className="size-4"/></button><button type="button" className="lab-view-button" aria-label={t("Zoom out","Oddal")} onClick={()=>{setZoom(value=>Math.max(1,value/1.25));setPan({x:0,y:0});}}><Minus className="size-4"/></button><button type="button" className="lab-view-button" aria-label={t("Reset map","Reset mapy")} onClick={reset}><RotateCcw className="size-4"/></button><button type="button" className="lab-view-button" aria-label={t("Map layers","Warstwy mapy")} aria-expanded={settings} onClick={()=>setSettings(value=>!value)}>{t("Layers","Warstwy")}</button><button type="button" className="lab-view-button" aria-label={fullscreen||expanded?t("Exit fullscreen","Wyjdź z pełnego ekranu"):t("Fullscreen","Pełny ekran")} onClick={toggleFull}>{fullscreen||expanded?<Minimize className="size-4"/>:<Maximize className="size-4"/>}</button></div></div>
    {settings&&<div className="grid gap-2 sm:grid-cols-2">{layerOptions.filter(([key])=>key!=="aurora"||!!aurora).map(([key,en,pl])=><LabToggle key={key} label={t(en,pl)} checked={layers[key]} onChange={value=>setLayers(current=>({...current,[key]:value}))}/>)}</div>}
    <div className="observation-map-viewport" style={{aspectRatio:mode==="world"?"2/1":"1/1",maxWidth:mode==="world"?undefined:"560px"}}>
      <canvas ref={canvas} width={width} height={height} role="img" aria-label={aurora?t("Map of OVATION forecast intensity. Brighter green marks higher estimated intensity.","Mapa intensywności OVATION. Jaśniejsza zieleń oznacza wyższą prognozowaną intensywność."):t("Map to select observation location","Mapa wyboru lokalizacji obserwacji")} style={{transform:"translate("+pan.x+"px,"+pan.y+"px) scale("+zoom+")"}}
        onPointerDown={event=>{down.current={x:event.clientX,y:event.clientY,panX:pan.x,panY:pan.y,drag:false};event.currentTarget.setPointerCapture(event.pointerId);}}
        onPointerMove={event=>{const state=down.current;if(state&&Math.hypot(event.clientX-state.x,event.clientY-state.y)>5){state.drag=true;if(zoom>1)setPan({x:state.panX+event.clientX-state.x,y:state.panY+event.clientY-state.y});}if(!state)setHover(pointerLocation(event));}}
        onPointerUp={event=>{const state=down.current;down.current=null;if(state&&!state.drag){const point=pointerLocation(event);if(point)selectPoint(point);}}} onPointerCancel={()=>{down.current=null;}} onPointerLeave={()=>setHover(null)}/>
      {hover&&<div className="map-hover">{hover.lat.toFixed(1)}°, {hover.lon.toFixed(1)}°{aurora&&" · "+(hoverValue===undefined?"—":hoverValue+" / 100")}</div>}
    </div>
    {aurora&&<div className="aurora-legend"><span>0</span><i/><span>100</span><span>{t("OVATION model intensity","Intensywność modelu OVATION")}</span></div>}
  </div>;
}
