import { useState } from "react";
import { Link } from "react-router-dom";
import { ExternalLink, Pause, Play, Navigation, CloudSun, Wifi, Radio, ThermometerSun, Flame, Wheat, Telescope, Globe2, Orbit } from "lucide-react";
import type { Language } from "../lib/i18n";
import { Card } from "../components/ui/card";
import { Button } from "../components/ui/button";
import { Earth, IllustrationFrame, OrbitPath, Text, color } from "./illustration-symbols";
import { MissionIllustration } from "./satellite-mission-illustrations";
import { missions, missionCategories, moonSource, anatomySource, type Mission, type MissionCategory, type Bi } from "./satellite-education-data";
import { getSatellite } from "./satellite-api";
import { tr, useLoad } from "./shared";

const local = (value:Bi,lang:Language)=>value[lang==="pl"?1:0];
const sourceClass="inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/30 px-3 py-1.5 text-xs text-cyan-200 hover:border-cyan-300/30";
function SourceLink({url,lang}:{url:string;lang:Language}) {
  return <a className={sourceClass} href={url} target="_blank" rel="noreferrer"><ExternalLink className="size-3.5"/>{tr(lang,"Official source","Oficjalne źródło")}</a>;
}
function MoonSection({lang}:{lang:Language}) {
  const [playing,setPlaying]=useState(true);
  return <Card className="sat-edu-section grid items-center gap-6 lg:grid-cols-[1.05fr_1fr]">
    <div className={"moon-illustration"+(playing?" is-playing":"")}>
      <IllustrationFrame id="lunar-synchronous-orbit" label={tr(lang,"Synchronous lunar rotation","Rotacja synchroniczna Księżyca")} lang={lang}>
        <OrbitPath rx={49} ry={49} angle={0} stroke={color.muted} dash/>
        <Earth r={25}/>
        <g className="edu-lunar-orbit">
          <line x1="120" y1="67" x2="169" y2="67" stroke="#64748b" strokeDasharray="3 4"/>
          <circle cx="169" cy="67" r="13" fill="#8798aa" stroke="#c3d2db"/>
          <circle cx="165" cy="61" r="3" fill="#475569"/><circle cx="174" cy="70" r="4" fill="#56677a"/>
          <circle cx="157.5" cy="67" r="2" fill="#67e8f9"/>
        </g>
      </IllustrationFrame>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-muted-foreground">{tr(lang,"Illustrative proportions; the cyan mark faces Earth.","Proporcje poglądowe. Turkusowy punkt jest skierowany ku Ziemi.")}</p>
        <Button size="sm" variant="outline" aria-pressed={playing} onClick={()=>setPlaying(value=>!value)}>{playing?<Pause className="size-4"/>:<Play className="size-4"/>}{playing?tr(lang,"Pause","Pauza"):tr(lang,"Play","Odtwórz")}</Button></div>
    </div>
    <div className="space-y-3">
      <p className="text-xs font-semibold uppercase tracking-widest text-cyan-300">{tr(lang,"Did you know?","Czy wiesz, że…?")}</p>
      <h2 className="text-2xl font-semibold">{tr(lang,"The Moon · Earth's natural satellite","Księżyc · naturalny satelita Ziemi")}</h2>
      <p className="text-sm leading-relaxed text-muted-foreground">{tr(lang,"A natural satellite forms naturally and orbits another body. An artificial satellite is placed in orbit by people. The Moon is Earth's only permanent natural satellite.","Naturalny satelita powstaje w przyrodzie i krąży wokół innego ciała. Sztucznego umieszczają na orbicie ludzie. Księżyc jest jedynym stałym naturalnym satelitą Ziemi.")}</p>
      <div className="grid grid-cols-2 gap-2">{([["Mean distance","Średnia odległość","384 400 km"],["Diameter","Średnica","3 474 km"],["Orbital period","Okres orbitalny","27,3 d"],["Rotation period","Okres obrotu","27,3 d"]] as const).map(([en,pl,value])=><div key={en} className="explorer-stat"><span>{tr(lang,en,pl)}</span><strong>{value}</strong></div>)}</div>
      <p className="text-sm leading-relaxed text-muted-foreground">{tr(lang,"One rotation takes the same time as one orbit, so nearly the same lunar hemisphere faces Earth. The Moon's gravitational pull contributes to ocean tides, with the Sun also influencing them.","Jeden obrót trwa tyle samo co jeden obieg, dlatego niemal zawsze ta sama półkula jest zwrócona ku Ziemi. Grawitacja Księżyca przyczynia się do pływów oceanicznych, na które wpływa też Słońce.")}</p>
      <SourceLink lang={lang} url={moonSource}/>
    </div>
  </Card>;
}

const parts: {name:Bi;description:Bi;point:[number,number];hot:[number,number]}[]=[
  {name:["Solar panels","Panele słoneczne"],description:["Convert sunlight into electrical energy.","Przekształcają światło słoneczne w energię elektryczną."],point:[81,144],hot:[30,65]},
  {name:["Communication antennas","Anteny komunikacyjne"],description:["Transmit telemetry and receive commands or communications.","Nadają telemetrię i odbierają polecenia lub sygnały łączności."],point:[250,51],hot:[248,20]},
  {name:["Spacecraft bus","Platforma satelitarna"],description:["Provides the structural frame and shared spacecraft services.","Stanowi konstrukcję nośną i zapewnia wspólne systemy satelity."],point:[166,88],hot:[126,53]},
  {name:["Onboard computer","Komputer pokładowy"],description:["Executes commands, processes information and coordinates subsystems.","Wykonuje polecenia, przetwarza dane i koordynuje podsystemy."],point:[208,112],hot:[166,20]},
  {name:["Batteries","Akumulatory"],description:["Store energy for operation in eclipse or during high demand.","Magazynują energię na czas zaćmień lub zwiększonego zapotrzebowania."],point:[208,151],hot:[111,233]},
  {name:["Scientific payload","Instrumenty naukowe i ładunek"],description:["Carries out the mission through cameras, sensors or other instruments.","Realizuje misję za pomocą kamer, czujników lub innych instrumentów."],point:[272,169],hot:[338,224]},
  {name:["Propulsion","Układ napędowy"],description:["Changes velocity for orbit corrections or disposal maneuvers.","Zmienia prędkość podczas korekt orbity lub manewrów zakończenia misji."],point:[238,219],hot:[244,271]},
  {name:["Reaction wheels","Koła reakcyjne"],description:["Rotate the spacecraft by exchanging angular momentum.","Obracają satelitę poprzez wymianę momentu pędu."],point:[258,116],hot:[352,63]},
  {name:["Attitude sensors","Czujniki orientacji"],description:["Determine the spacecraft's pointing direction.","Określają kierunek ustawienia satelity."],point:[290,80],hot:[406,45]},
  {name:["Thermal control","Kontrola termiczna"],description:["Radiators and insulation keep components within temperature limits.","Radiatory i izolacja utrzymują temperaturę podzespołów w odpowiednim zakresie."],point:[306,145],hot:[435,220]},
];
function SatelliteAnatomy({lang}:{lang:Language}) {
  const [selected,setSelected]=useState(0);
  const stroke=(index:number)=>index===selected?"#67e8f9":"#7f9db3";
  return <Card className="sat-edu-section space-y-4">
    <div><h2 className="text-2xl font-semibold">{tr(lang,"Satellite anatomy","Jak zbudowany jest satelita?")}</h2><p className="mt-1 text-sm text-muted-foreground">{tr(lang,"Choose a numbered component to discover its role. This is an example spacecraft; equipment varies between missions.","Wybierz oznaczony element, aby poznać jego funkcję. To przykładowa konstrukcja; wyposażenie różni się zależnie od misji.")}</p></div>
    <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
      <div className="sat-edu-diagram">
        <svg viewBox="0 0 480 290" role="group" aria-label={tr(lang,"Interactive spacecraft construction","Interaktywna budowa satelity")}>
          <g stroke={stroke(0)} strokeWidth={selected===0?2.5:1}><path d="M142 144H165M314 144H337" strokeWidth="5"/>{[24,337].map(x=><g key={x}><rect x={x} y="109" width="118" height="70" rx="4" fill="#23496d"/>{[1,2,3,4,5].map(i=><path key={i} d={`M${x+i*19.6} 109v70`} stroke="#759cb9" strokeWidth=".8"/>)}<path d={`M${x} 132h118m-118 24h118`} stroke="#759cb9" strokeWidth=".8"/></g>)}</g>
          <path d="M166 78H314V202H166Z" fill="#202c39" stroke={stroke(2)} strokeWidth={selected===2?3:1.5}/>
          <path d="M166 78 193 64H324L314 78Z" fill="#506276" stroke={stroke(2)}/>
          <path d="M242 64V48M226 42Q250 65 274 42" stroke={stroke(1)} fill="none" strokeWidth="3"/><path d="M250 44V29" stroke={stroke(1)} strokeWidth="2"/>
          <rect x="181" y="94" width="54" height="37" rx="4" fill="#225c55" stroke={stroke(3)} strokeWidth={selected===3?3:1}/><rect x="195" y="104" width="20" height="17" rx="2" fill="#111e2a"/><path d="M184 101h9m26 20h12M185 123h7m25-21h13" stroke="#9de0c7"/>
          <rect x="181" y="136" width="54" height="34" rx="4" fill="#475d78" stroke={stroke(4)} strokeWidth={selected===4?3:1}/>{[187,202,217].map(x=><rect key={x} x={x} y="142" width="10" height="22" rx="2" fill="#87a6b0"/>)}
          <g fill="#4a637c" stroke={stroke(7)} strokeWidth={selected===7?3:1}>{[248,267,286].map(x=><circle key={x} cx={x} cy="115" r="9"/>)}</g>
          <path d="M284 80h14l7 12-9 12h-16Z" fill="#8195a5" stroke={stroke(8)} strokeWidth={selected===8?3:1}/><circle cx="291" cy="85" r="4" fill="#0b1722"/>
          <rect x="243" y="137" width="48" height="49" rx="4" fill="#788a9b" stroke={stroke(5)} strokeWidth={selected===5?3:1}/><circle cx="267" cy="160" r="16" stroke="#c4d6e5" fill="#182e45"/><circle cx="267" cy="160" r="8" fill="#3c7c97"/>
          <path d="M299 117H314V180H299Z" fill="#8f9ca8" stroke={stroke(9)} strokeWidth={selected===9?3:1}/>{[125,133,141,149,157,165,173].map(y=><path key={y} d={`M301 ${y}h11`} stroke="#303e4d"/>)}
          <g stroke={stroke(6)} strokeWidth={selected===6?3:1}><path d="M224 202h28v13l14 20h-56l14-20Z" fill="#8196a6"/><path d="M217 235h42" stroke="#b3c2ce"/></g>
          {parts.map((part,index)=><g key={index} role="button" tabIndex={0} className="sat-hotspot" aria-label={local(part.name,lang)} aria-pressed={selected===index} onClick={()=>setSelected(index)} onKeyDown={event=>{if(event.key==="Enter"||event.key===" "){event.preventDefault();setSelected(index);}}}>
            <path d={`M${part.point[0]} ${part.point[1]}L${part.hot[0]} ${part.hot[1]}`} stroke={selected===index?"#67e8f9":"#71899d"} strokeDasharray="3 3" fill="none"/>
            <circle cx={part.hot[0]} cy={part.hot[1]} r="13" fill={selected===index?"#67e8f9":"#15283a"} stroke="#67e8f9"/>
            <text x={part.hot[0]} y={part.hot[1]+4} fontSize="11" textAnchor="middle" fill={selected===index?"#08121c":"#e2e8f0"}>{index+1}</text>
          </g>)}
        </svg>
      </div>
      <div className="space-y-3"><div className="rounded-xl border border-cyan-300/20 bg-cyan-300/5 p-4"><p className="text-xs text-cyan-300">{selected+1} / {parts.length}</p><h3 className="mt-1 text-lg font-semibold">{local(parts[selected].name,lang)}</h3><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{local(parts[selected].description,lang)}</p></div>
        <div className="grid grid-cols-2 gap-1">{parts.map((part,index)=><button type="button" key={index} onClick={()=>setSelected(index)} aria-pressed={selected===index} className="sat-part-button"><span>{index+1}</span>{local(part.name,lang)}</button>)}</div>
      </div>
    </div>
    <SourceLink url={anatomySource} lang={lang}/>
  </Card>;
}

function MissionCard({mission,lang}:{mission:Mission;lang:Language}) {
  const availability=useLoad(mission.norad?mission.id:"no-"+mission.id,()=>mission.norad&&mission.group?getSatellite(mission.norad,mission.group):Promise.resolve(undefined));
  const canExplore=!!availability.data && availability.data.data.noradId===mission.norad;
  const route=mission.group?"/satellites/tracker?"+new URLSearchParams({group:mission.group,...(mission.norad?{id:String(mission.norad)}:{}),...(mission.query?{q:mission.query}:{})}):"";
  return <article className="education-topic-card flex min-w-0 flex-col gap-3 rounded-2xl border border-white/10 bg-gradient-to-b from-[#101316] to-[#080a0d] p-4 transition hover:border-cyan-300/25">
    <MissionIllustration id={mission.id} name={mission.name} lang={lang}/>
    <span className="text-xs font-semibold uppercase tracking-wider text-cyan-300/80">{local(mission.kind,lang)}</span>
    <h3 className="font-semibold">{mission.name}</h3>
    <dl className="text-xs text-muted-foreground"><div>{local(mission.date,lang)}</div><div className="mt-1">{mission.operator}</div></dl>
    <p className="text-sm text-muted-foreground">{local(mission.purpose,lang)}</p>
    <p className="text-sm leading-relaxed">{local(mission.significance,lang)}</p>
    <p className="flex-1 rounded-lg bg-cyan-300/5 p-2 text-xs leading-relaxed text-cyan-100/85"><strong>{tr(lang,"Did you know?","Ciekawostka")}</strong> {local(mission.fact,lang)}</p>
    {mission.ended&&<p className="text-xs text-muted-foreground">{local(mission.ended,lang)}</p>}
    {mission.norad&&availability.error!==undefined&&<p className="text-xs text-muted-foreground">{tr(lang,"Current catalog position unavailable.","Aktualna pozycja w katalogu niedostępna.")}</p>}
    <div className="flex flex-wrap gap-2"><SourceLink url={mission.url} lang={lang}/>{route&&(!mission.norad||canExplore)&&<Link className={sourceClass} to={route}><Orbit className="size-3.5"/>{mission.norad?tr(lang,"Explore orbit","Zobacz na orbicie"):tr(lang,"Explore catalog","Przeglądaj katalog")}</Link>}</div>
  </article>;
}
function MissionGallery({lang}:{lang:Language}) {
  const [category,setCategory]=useState<MissionCategory|"all">("all");
  return <section className="space-y-4">
    <div><h2 className="text-2xl font-semibold">{tr(lang,"Notable satellites & missions","Najważniejsze satelity i misje")}</h2><p className="mt-1 text-sm text-muted-foreground">{tr(lang,"Milestones in the history and practical use of space technology.","Kamienie milowe w historii i zastosowaniach technologii kosmicznych.")}</p></div>
    <div className="explorer-tabs">{(["all",...Object.keys(missionCategories)] as (MissionCategory|"all")[]).map(id=><button type="button" key={id} aria-pressed={category===id} onClick={()=>setCategory(id)}>{id==="all"?tr(lang,"All","Wszystkie"):local(missionCategories[id],lang)}</button>)}</div>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{missions.filter(mission=>category==="all"||mission.categories.includes(category)).map(mission=><MissionCard key={mission.id} mission={mission} lang={lang}/>)}</div>
  </section>;
}

const orbitTypes: {id:string;name:Bi;height:Bi;period:Bi;inclination:Bi;use:Bi;rx:number;ry:number;angle:number;color:string}[]=[
  {id:"leo",name:["Low Earth orbit","Niska orbita"],height:["Below 2,000 km","Poniżej 2 000 km"],period:["Example: ~93 min","Przykład: ~93 min"],inclination:["Varies","Zmienna"],use:["Earth imaging and crewed missions.","Obserwacja Ziemi i misje załogowe."],rx:39,ry:27,angle:0,color:"#67e8f9"},
  {id:"meo",name:["Medium Earth orbit","Średnia orbita"],height:["Example: 20,200 km","Przykład: 20 200 km"],period:["Example: ~12 h","Przykład: ~12 h"],inclination:["Example: 55°","Przykład: 55°"],use:["Navigation constellations.","Konstelacje nawigacyjne."],rx:66,ry:36,angle:-18,color:"#60a5fa"},
  {id:"geo",name:["Geostationary orbit","Orbita geostacjonarna"],height:["35,786 km","35 786 km"],period:["One sidereal day","Doba gwiazdowa"],inclination:["0° · circular","0° · kołowa"],use:["Fixed-region communication and weather imaging.","Łączność i obserwacja pogody nad stałym obszarem."],rx:94,ry:15,angle:0,color:"#fbbf24"},
  {id:"heo",name:["Highly elliptical orbit","Silnie eliptyczna orbita"],height:["Strongly varying","Silnie zmienna"],period:["Example: ~9.6 h","Przykład: ~9,6 h"],inclination:["Example: 63.4°","Przykład: 63,4°"],use:["Long coverage near apogee.","Długa obserwacja obszaru w pobliżu apogeum."],rx:88,ry:29,angle:-25,color:"#a78bfa"},
  {id:"polar",name:["Polar orbit","Orbita polarna"],height:["Depends on mission","Zależy od misji"],period:["Example: ~101 min","Przykład: ~101 min"],inclination:["Near 90°","Blisko 90°"],use:["Global mapping, including polar regions.","Globalne mapowanie, w tym obszarów polarnych."],rx:50,ry:18,angle:90,color:"#5eead4"},
  {id:"sso",name:["Sun-synchronous orbit","Orbita heliosynchroniczna"],height:["Example: 705 km","Przykład: 705 km"],period:["Example: ~99 min","Przykład: ~99 min"],inclination:["Example: 98.2°","Przykład: 98,2°"],use:["Repeated imaging under similar solar illumination.","Powtarzalne obrazowanie przy podobnym oświetleniu słonecznym."],rx:58,ry:24,angle:80,color:"#f3a5dc"},
];
function OrbitComparison({lang}:{lang:Language}) {
  const [selected,setSelected]=useState(orbitTypes[0]);
  return <Card className="sat-edu-section space-y-4">
    <div><h2 className="text-2xl font-semibold">{tr(lang,"Satellite orbit types","Rodzaje orbit satelitarnych")}</h2><p className="mt-1 text-sm text-muted-foreground">{tr(lang,"Altitude, shape and inclination describe different characteristics. Polar and Sun-synchronous orbits can also be LEO.","Wysokość, kształt i inklinacja opisują różne cechy. Orbity polarne i heliosynchroniczne mogą jednocześnie należeć do LEO.")}</p></div>
    <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">{orbitTypes.map(item=><button type="button" key={item.id} aria-pressed={selected.id===item.id} className="sat-orbit-choice" onClick={()=>setSelected(item)}><svg viewBox="0 0 240 135" aria-hidden="true"><circle cx="120" cy="67" r="23" fill="#194b70" stroke="#72b5c8"/><path d="M101 57 112 46 126 57 116 73 106 75Z" fill="#6ba6a1"/><OrbitPath x={item.id==="heo"?141:120} rx={item.rx} ry={item.ry} angle={item.angle} stroke={item.color}/></svg><span>{item.id.toUpperCase()}</span></button>)}</div>
    <div className="grid items-center gap-4 lg:grid-cols-2">
      <IllustrationFrame id={"satellite-orbit-"+selected.id} label={local(selected.name,lang)} lang={lang}><Earth r={26}/><OrbitPath rx={105} ry={14} angle={0} stroke={color.muted} dash/><OrbitPath x={selected.id==="heo"?141:120} rx={selected.rx} ry={selected.ry} angle={selected.angle} stroke={selected.color}/><Text x={37} y={112}>{selected.id.toUpperCase()}</Text></IllustrationFrame>
      <div className="space-y-3"><h3 className="text-xl font-semibold">{selected.id.toUpperCase()} · {local(selected.name,lang)}</h3>
        <dl className="grid gap-2 grid-cols-2">{([["Altitude","Wysokość",selected.height],["Orbital period","Okres orbitalny",selected.period],["Inclination","Inklinacja",selected.inclination]] as const).map(([en,pl,value])=><div className="explorer-stat" key={en}><span>{tr(lang,en,pl)}</span><strong>{local(value,lang)}</strong></div>)}</dl>
        <p className="text-sm text-muted-foreground">{local(selected.use,lang)}</p>
        {selected.id==="sso"&&<p className="text-xs text-amber-200">{tr(lang,"The lab models two-body motion; solar synchronicity requires nodal precession, which is not modeled.","Laboratorium modeluje ruch dwóch ciał. Heliosynchroniczność wymaga precesji węzłów, której model nie uwzględnia.")}</p>}
        <Link className={sourceClass} to={"/education/lab?preset="+selected.id}><Orbit className="size-4"/>{tr(lang,"Try in the lab","Wypróbuj w laboratorium")}</Link>
        <SourceLink lang={lang} url="https://science.nasa.gov/earth/earth-observatory/catalog-of-earth-satellite-orbits/"/>
      </div>
    </div>
  </Card>;
}
const applications = [
  [Navigation,"Car navigation","Nawigacja samochodowa","GNSS signals help determine position and routes.","Sygnały GNSS pomagają wyznaczać pozycję i trasy."],
  [CloudSun,"Weather forecasts","Prognozowanie pogody","Images and soundings track storms and clouds.","Obrazy i sondowania pozwalają śledzić burze i chmury."],
  [Wifi,"Satellite internet","Internet satelitarny","Broadband links connect remote areas.","Łącza szerokopasmowe łączą odległe regiony."],
  [Radio,"Telecommunications","Telekomunikacja","Satellites relay voice, video and data.","Satelity przekazują głos, obraz i dane."],
  [ThermometerSun,"Climate monitoring","Monitoring klimatu","Repeated observations show environmental change.","Powtarzalne obserwacje pokazują zmiany środowiska."],
  [Flame,"Fires and floods","Pożary i powodzie","Remote sensing maps affected areas.","Teledetekcja mapuje dotknięte obszary."],
  [Wheat,"Agriculture","Rolnictwo","Spectral images reveal vegetation conditions.","Obrazy spektralne pokazują stan roślinności."],
  [Telescope,"Astronomy","Astronomia","Space telescopes observe distant objects.","Teleskopy kosmiczne obserwują odległe obiekty."],
  [Globe2,"Earth surface monitoring","Monitoring powierzchni Ziemi","Images support mapping and land-use analysis.","Obrazy wspierają mapowanie i analizę użytkowania gruntów."],
] as const;
function Applications({lang}:{lang:Language}) {
  return <section className="space-y-4"><h2 className="text-2xl font-semibold">{tr(lang,"What do we use satellites for?","Do czego wykorzystujemy satelity?")}</h2>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{applications.map(([Icon,en,pl,descEn,descPl])=><Card key={en} className="flex gap-3 rounded-xl border-white/10 bg-[#0b1118] p-4"><div className="flex size-11 shrink-0 items-center justify-center rounded-full bg-cyan-400/10 text-cyan-300"><Icon className="size-5"/></div><div><h3 className="font-semibold">{tr(lang,en,pl)}</h3><p className="mt-1 text-sm text-muted-foreground">{tr(lang,descEn,descPl)}</p></div></Card>)}</div></section>;
}
export function SatelliteEducation({lang}:{lang:Language}) {
  return <div className="space-y-8"><MoonSection lang={lang}/><SatelliteAnatomy lang={lang}/><MissionGallery lang={lang}/><OrbitComparison lang={lang}/><Applications lang={lang}/></div>;
}
