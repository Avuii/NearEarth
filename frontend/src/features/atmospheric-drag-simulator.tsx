import { useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "../components/ui/card";
import { LabSlider, LabToggle } from "./simulation-controls";
import { IllustrationFrame, Earth, Satellite, Vector, LocalText, Dot } from "./illustration-symbols";
import { densityAt, dragAcceleration } from "./atmospheric-drag-data";
import { Series } from "./series";
import { PageTitle, tr, linkClass } from "./shared";
import type { Language } from "../lib/i18n";
const presets=[
  {id:"1u",en:"CubeSat 1U",pl:"CubeSat 1U",mass:1.3,area:.01,cd:2.2},
  {id:"3u",en:"CubeSat 3U",pl:"CubeSat 3U",mass:4,area:.03,cd:2.2},
  {id:"observation",en:"Observation satellite",pl:"Satelita obserwacyjny",mass:150,area:1.2,cd:2.2},
  {id:"large",en:"Large orbital object",pl:"Duży obiekt orbitalny",mass:1000,area:12,cd:2.2},
] as const;
function Parameter({label,unit,value,set,min,max,step,lang,logarithmic=false}:{label:string;unit:string;value:string;set:(value:string)=>void;min:number;max:number;step:number;lang:Language;logarithmic?:boolean}) {
  const n=Number(value);
  const actual=Number.isFinite(n)?Math.min(max,Math.max(min,n)):min;
  const display=(number:number)=>logarithmic?10**number:number;
  return <div className="drag-parameter"><LabSlider label={label} value={logarithmic?Math.log10(actual):actual} min={logarithmic?Math.log10(min):min} max={logarithmic?Math.log10(max):max} step={logarithmic?.025:step} onChange={number=>set(String(Number(display(number).toPrecision(5))))} format={number=>display(number).toLocaleString(lang,{maximumFractionDigits:3})+" "+unit}/><input aria-label={label+" ("+unit+")"} type="number" min={min} max={max} step="any" className="explorer-input" value={value} onChange={event=>set(event.target.value)}/></div>;
}
function AtmosphereVisualization({altitude,drag,lang}:{altitude:number;drag:number|null;lang:Language}) {
  const y=95-(altitude-100)/500*58;
  const particleOpacity=Math.max(.15,Math.min(.8,(600-altitude)/500));
  const dragLength=drag===null?14:Math.max(14,Math.min(54,22+10*Math.log10(Math.max(drag,1e-10)/1e-8)));
  return <IllustrationFrame id="atmospheric-drag-lab" label={tr(lang,"Atmospheric drag on an orbiting satellite","Opór atmosferyczny satelity")} lang={lang}>
    {[65,78,91,104].map((r,index)=><circle key={r} cx="39" cy="112" r={r} stroke={["#5fb9ce","#3b8fbb","#30719a","#254d68"][index]} fill="none" strokeOpacity={.65-index*.1}/>)}
    <Earth x={39} y={112} r={53}/>
    <g className="edu-flow" opacity={particleOpacity}>{[[89,24],[111,43],[158,16],[192,61],[210,102],[124,93],[180,116],[213,25]].map(([x,y])=><Dot key={x} x={x} y={y} r={1.6} fill="#b9eadc"/>)}</g>
    <Satellite x={155} y={y} s={.75}/><Vector x1={166} y1={y-17} x2={221} y2={y-17}/><LocalText x={196} y={y-22} en="motion" pl="ruch"/>
    <g stroke="#f59e0b" fill="#f59e0b"><path d={"M141 "+(y+18)+"H"+(141-dragLength)} strokeWidth="2"/><path d={"M"+(141-dragLength)+" "+(y+18)+"l7 -4v8Z"}/></g>
    <LocalText x={119} y={y+32} en="drag" pl="opór"/><path d={"M82 112L141 "+y} stroke="#a5f3fc" strokeDasharray="3 3" fill="none"/><text x="10" y="13" fill="#a5f3fc" fontSize="9">h = {altitude} km</text>
  </IllustrationFrame>;
}
export function AtmosphericDragSimulator({lang}:{lang:Language}) {
  const t=(en:string,pl:string)=>tr(lang,en,pl);
  const [altitude,setAltitude]=useState("400"),[speed,setSpeed]=useState("7.5");
  const [mass,setMass]=useState(""),[area,setArea]=useState(""),[cd,setCd]=useState(""),[ratioInput,setRatioInput]=useState("");
  const [advanced,setAdvanced]=useState(false),[preset,setPreset]=useState("custom");
  const height=Number(altitude),density=altitude.trim()?densityAt(height):null;
  const m=Number(mass),a=Number(area),c=Number(cd);
  const physicalValid=mass.trim()!==""&&area.trim()!==""&&cd.trim()!==""&&m>=.1&&m<=10000&&a>=.001&&a<=100&&c>=.1&&c<=5;
  const ratio=advanced?ratioInput.trim()&&Number(ratioInput)>0&&Number(ratioInput)<=100?Number(ratioInput):null:physicalValid?c*a/m:null;
  const acceleration=ratio!==null&&density!==null&&speed.trim()?dragAcceleration(height,Number(speed),ratio):null;
  const force=acceleration!==null&&m>=.1&&m<=10000?acceleration*m:null;
  const chartRows=Array.from({length:51},(_,index)=>{const h=100+index*10;return {altitude:h,density:densityAt(h),acceleration:ratio!==null&&speed.trim()?dragAcceleration(h,Number(speed),ratio):null};});
  const update=(set:(value:string)=>void)=>(value:string)=>{set(value);setPreset("custom");};
  const selectPreset=(id:string)=>{setPreset(id);const choice=presets.find(item=>item.id===id);if(choice){setMass(String(choice.mass));setArea(String(choice.area));setCd(String(choice.cd));setAdvanced(false);}};
  const sci=(value:number|null)=>value===null||!Number.isFinite(value)?"—":value.toExponential(3);
  return <div className="space-y-4"><PageTitle title={t("Atmospheric Drag Simulator","Symulator oporu atmosferycznego")} description={t("Static reference atmosphere and instantaneous drag for an educational spacecraft configuration.","Statyczna atmosfera referencyjna i chwilowy opór dla edukacyjnej konfiguracji satelity.")}/>
    <div className="science-workspace"><Card className="solar-panel"><h2 className="font-semibold">{t("Atmosphere and spacecraft","Atmosfera i satelita")}</h2><AtmosphereVisualization altitude={density!==null?height:400} drag={acceleration} lang={lang}/><p className="text-xs text-muted-foreground">{t("Illustrative geometry and particles. Motion and drag vectors are symbolic.","Geometria i cząstki poglądowe. Wektory ruchu i oporu mają charakter symboliczny.")}</p><div className="grid gap-2 grid-cols-2"><div className="explorer-stat"><span>{t("Geometry altitude","Wysokość geometryczna")}</span><strong>{density!==null?height+" km":"—"}</strong></div><div className="explorer-stat"><span>{t("Density reference","Gęstość referencyjna")}</span><strong>{sci(density)} kg/m³</strong></div></div></Card>
      <Card className="solar-panel"><h2 className="font-semibold">{t("Parameters","Parametry")}</h2><label className="solar-field">{t("Educational presets","Przykładowe presety edukacyjne")}<select className="lab-select" value={preset} onChange={event=>selectPreset(event.target.value)}><option value="custom">{t("Custom configuration","Własna konfiguracja")}</option>{presets.map(item=><option key={item.id} value={item.id}>{t(item.en,item.pl)}</option>)}</select></label>
        <Parameter lang={lang} label={t("Geometric altitude","Wysokość geometryczna")} unit="km" min={100} max={600} step={10} value={altitude} set={setAltitude}/>
        <Parameter lang={lang} label={t("Speed relative to atmosphere","Prędkość względem atmosfery")} unit="km/s" min={.1} max={20} step={.1} value={speed} set={setSpeed}/>
        <LabToggle label={t("Advanced CdA/m input","Zaawansowany współczynnik CdA/m")} checked={advanced} onChange={setAdvanced}/>
        {advanced?<Parameter lang={lang} label="CdA/m" unit="m²/kg" min={.001} max={100} step={.01} value={ratioInput} set={setRatioInput}/>:<><Parameter lang={lang} label={t("Mass","Masa")} logarithmic unit="kg" min={.1} max={10000} step={.1} value={mass} set={update(setMass)}/><Parameter lang={lang} label={t("Cross-sectional area","Powierzchnia przekroju")} logarithmic unit="m²" min={.001} max={100} step={.01} value={area} set={update(setArea)}/><Parameter lang={lang} label={t("Drag coefficient","Współczynnik oporu")} unit="Cd" min={.1} max={5} step={.1} value={cd} set={update(setCd)}/></>}
        {advanced&&<label className="solar-field">{t("Optional mass for force","Opcjonalna masa do obliczenia siły")}<input className="explorer-input" type="number" min={.1} max={10000} step="any" value={mass} onChange={event=>setMass(event.target.value)}/></label>}
        {acceleration===null&&<p role="status" className="text-xs text-muted-foreground">{t("Set spacecraft parameters to calculate drag. Valid altitude range: 100–600 km.","Ustaw parametry satelity, aby obliczyć opór. Zakres wysokości 100–600 km.")}</p>}
      </Card></div>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{[[t("Reference density","Gęstość referencyjna"),sci(density),"kg/m³"],["CdA/m",sci(ratio),"m²/kg"],[t("Drag force","Siła oporu"),sci(force),"N"],[t("Drag acceleration","Przyspieszenie oporowe"),sci(acceleration),"m/s²"]].map(([label,value,unit])=><Card className="solar-telemetry" key={label}><span>{label}</span><strong>{value} <small>{unit}</small></strong></Card>)}</div>
    <div className="grid gap-3 lg:grid-cols-2"><Series title={t("Density vs altitude (km) · logarithmic axis","Gęstość a wysokość (km) · oś logarytmiczna")} unit="kg/m³" rows={chartRows} value="density" numericX="altitude" logarithmic referenceX={density!==null?height:undefined} compact lang={lang}/>
      {acceleration!==null?<Series title={t("Drag acceleration vs altitude (km)","Przyspieszenie oporowe a wysokość (km)")} unit="m/s²" rows={chartRows} value="acceleration" numericX="altitude" logarithmic referenceX={height} compact lang={lang}/>:<Card className="solar-panel"><h2 className="font-semibold">{t("Drag acceleration profile","Profil przyspieszenia oporowego")}</h2><p className="solar-empty">{t("Configure spacecraft parameters to display the profile.","Ustaw parametry satelity, aby zobaczyć profil.")}</p></Card>}</div>
    <Card className="solar-panel"><h2 className="font-semibold">{t("Solar activity and thermospheric drag","Aktywność słoneczna a opór termosfery")}</h2><p className="text-sm text-muted-foreground">{t("Solar and geomagnetic activity can heat and expand the thermosphere, increasing density at a given altitude. This static reference interpolates between documented altitudes logarithmically and has no solar or location inputs. The result uses atmospheric-relative speed converted from km/s to m/s.","Aktywność słoneczna i geomagnetyczna może ogrzewać i rozszerzać termosferę, zwiększając gęstość na danej wysokości. Ten statyczny profil interpoluje logarytmicznie między wysokościami referencyjnymi i nie ma wejść aktywności Słońca ani lokalizacji. Obliczenie wykorzystuje prędkość względem atmosfery przeliczoną z km/s na m/s.")}</p><a className={linkClass} href="https://ntrs.nasa.gov/citations/19770009539" target="_blank" rel="noreferrer">U.S. Standard Atmosphere, 1976</a><Link className={linkClass} to="/education/orbits">{t("Orbital mechanics and atmospheric drag","Mechanika orbitalna i opór atmosferyczny")}</Link></Card>
  </div>;
}
