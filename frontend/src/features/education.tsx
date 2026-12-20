import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { BookOpen, Orbit, Satellite, Sun, Telescope } from "lucide-react";
import type { Language } from "../lib/i18n";
import { EducationCard } from "../components/education-card";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Series } from "./series";
import { inputClass, linkClass, PageTitle, panelClass, tr } from "./shared";

import { topics } from './education-topics';
import { EducationTopicCard } from "../components/education-topic-card";
import { EducationSources } from "../components/education-sources";
import { educationSources } from "./education-sources-data";
import { SatelliteEducation } from "./satellite-education";
import { SimulationLab } from "./simulation-lab";
import { LabSlider } from "./simulation-controls";

const categoryDetails = {
  asteroids: { icon: Telescope, en: "Asteroids", pl: "Asteroidy", summaryEn: "Near-Earth objects and close approaches.", summaryPl: "Obiekty bliskie Ziemi i ich przeloty." },
  satellites: { icon: Satellite, en: "Satellites", pl: "Satelity", summaryEn: "Artificial satellites and objects tracked in Earth orbit.", summaryPl: "Sztuczne satelity i obiekty śledzone na orbicie Ziemi." },
  orbits: { icon: Orbit, en: "Orbital mechanics", pl: "Mechanika orbitalna", summaryEn: "The parameters and models used to describe orbital motion.", summaryPl: "Parametry i modele opisujące ruch orbitalny." },
  "space-weather": { icon: Sun, en: "Space weather", pl: "Pogoda kosmiczna", summaryEn: "Solar activity and its effects on Earth and spacecraft.", summaryPl: "Aktywność Słońca i jej wpływ na Ziemię oraz satelity." },
  glossary: { icon: BookOpen, en: "Scientific glossary", pl: "Słownik naukowy", summaryEn: "Find the scientific terms used throughout NearEarth.", summaryPl: "Znajdź pojęcia naukowe używane w NearEarth." },
} as const;

export function Education({ lang, section }: { lang: Language; section: string }) {
  const [params, setParams] = useSearchParams();
  if (section === "lab") return <div className="space-y-8"><SimulationLab lang={lang} /><FlybyExercise lang={lang} /><EducationSources lang={lang} {...educationSources(section,lang)}/></div>;
  if (!section) return <EducationCard lang={lang} />;
  const glossary = section === "glossary";
  const query = params.get("q") ?? "";
  const displayed = topics.filter(([category, ...copy]) => glossary
    ? copy.slice(0, 4).some(value => value.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()))
    : category === (section || "asteroids"));
  const details = categoryDetails[section as keyof typeof categoryDetails] ?? categoryDetails.asteroids;
  const CategoryIcon = details.icon;
  return <div className="space-y-5">
    <div className="flex items-start gap-4 rounded-2xl border border-cyan-300/15 bg-gradient-to-r from-[#0a1a1e] to-[#05070b] p-5">
      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-cyan-400/10 text-cyan-300">
        <CategoryIcon className="h-5 w-5" />
      </div>
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{details[lang]}</h1>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{lang === "pl" ? details.summaryPl : details.summaryEn}</p>
      </div>
    </div>
    {glossary && <input className={inputClass} aria-label={tr(lang, "Search glossary", "Przeszukaj słownik")}
      placeholder={tr(lang, "Search terms", "Szukaj pojęć")} value={query}
      onChange={event => setParams(event.target.value ? { q: event.target.value } : {}, { replace: true })} />}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{displayed.map(([category, en, pl, textEn, textPl, id]) => <EducationTopicCard key={id} lang={lang} id={id} label={glossary ? categoryDetails[category][lang] : undefined} title={tr(lang, en, pl)} description={tr(lang, textEn, textPl)} sourceLabel={tr(lang, "Reference", "Źródło")} source={category === "space-weather" ? "https://www.swpc.noaa.gov/phenomena" : category === "asteroids" ? "https://cneos.jpl.nasa.gov/" : "https://celestrak.org/columns/"} />)}</div>
    {!displayed.length && <p role="status">{tr(lang, "No terms match.", "Brak pasujących pojęć.")}</p>}
    {section === "orbits" && <Link className={linkClass} to="/education/lab">{tr(lang, "Open the simulation lab", "Otwórz laboratorium")}</Link>}
    {section === "satellites" && <SatelliteEducation lang={lang}/>}
    <EducationSources lang={lang} {...educationSources(section,lang)}/>
  </div>;
}

const densityProfile = [[100, 5.604e-7], [200, 2.541e-10], [300, 1.916e-11], [400, 2.803e-12], [600, 1.137e-13]] as const;
const standardAtmosphereUrl = "https://ntrs.nasa.gov/citations/19770009539";
function densityAt(altitude: number) {
  const upper = densityProfile.findIndex(([height]) => height >= altitude);
  if (upper === 0) return densityProfile[0][1];
  const [a, first] = densityProfile[upper - 1];
  const [b, last] = densityProfile[upper];
  return Math.exp(Math.log(first) + (Math.log(last) - Math.log(first)) * (altitude - a) / (b - a));
}

export function Atmosphere({ lang }: { lang: Language }) {
  const [altitude, setAltitude] = useState(400);
  const [speed, setSpeed] = useState("7.5");
  const [ratio, setRatio] = useState("");
  const density = densityAt(altitude);
  const hasInputs = Number(speed) > 0 && Number(speed) <= 20 && Number(ratio) > 0 && Number(ratio) <= 100;
  const drag = hasInputs ? 0.5 * density * Math.pow(1000 * Number(speed), 2) * Number(ratio) : null;
  return <div className="space-y-5">
    <PageTitle title={tr(lang, "Atmospheric environment", "Środowisko atmosferyczne")}
      description={tr(lang, "Explore a static thermosphere reference and estimate drag for an explicitly specified spacecraft scenario.",
        "Przeanalizuj statyczny profil termosfery oraz oszacuj opór dla jawnie określonego scenariusza satelity.")} />
    <Series title={tr(lang, "Model reference density versus altitude (km)", "Gęstość modelowa względem wysokości (km)")} unit="log₁₀(kg/m³)"
      rows={Array.from({ length: 51 }, (_, i) => ({ label: 100 + i * 10, value: Math.log10(densityAt(100 + i * 10)) }))} />
    <Card className={panelClass}>
      <label className="grid max-w-md gap-2">{tr(lang, "Geometric altitude", "Wysokość geometryczna")} · {altitude} km
        <input type="range" min={100} max={600} value={altitude} onChange={event => setAltitude(Number(event.target.value))} />
      </label>
      <p>{tr(lang, "Reference density", "Gęstość referencyjna")} {density.toExponential(3)} kg/m³</p>
      <div className="flex flex-wrap gap-3">
        <label className="grid gap-1 text-sm">{tr(lang, "Atmospheric-relative speed (km/s)", "Prędkość względem atmosfery (km/s)")}
          <input className={inputClass} type="number" min={0} max={20} step="any" value={speed} onChange={event => setSpeed(event.target.value)} /></label>
        <label className="grid gap-1 text-sm">Cᴅ A / m (m²/kg)
          <input className={inputClass} type="number" min={0} max={100} step="any" value={ratio} onChange={event => setRatio(event.target.value)} /></label>
      </div>
      <p>{drag === null ? tr(lang, "Enter a valid speed and drag area-to-mass coefficient.", "Podaj poprawną prędkość i współczynnik Cᴅ A / m.")
        : tr(lang, "Instantaneous drag acceleration ", "Chwilowe przyspieszenie oporu ") + drag.toExponential(3) + " m/s²"}</p>
      <p className="text-sm text-muted-foreground">{tr(lang,
        "Density is interpolated logarithmically between reference altitudes. Solar and geomagnetic activity can heat and expand the thermosphere, raising density and drag at a fixed altitude. This static reference has no date or location inputs.",
        "Gęstość interpolowano logarytmicznie między wysokościami referencyjnymi. Aktywność słoneczna i geomagnetyczna może ogrzać i rozszerzyć termosferę, zwiększając gęstość i opór na danej wysokości. Profil statyczny nie ma wejścia daty ani lokalizacji.")}</p>
      <a className={linkClass} href={standardAtmosphereUrl} target="_blank" rel="noreferrer">U.S. Standard Atmosphere, 1976</a>
    </Card>
  </div>;
}

function FlybyExercise({ lang }: { lang: Language }) {
  const [altitude, setAltitude] = useState(10000);
  const [speed, setSpeed] = useState(15);
  const [offset, setOffset] = useState(0);
  const distance = (minutes: number) => Math.hypot(6378.137 + altitude, speed * minutes * 60);
  return <section className="space-y-4">
    <PageTitle title={tr(lang, "Asteroid flyby exercise", "Ćwiczenie z przelotu asteroidy")}
      description={tr(lang, "Explore Earth-centered distance as an idealized asteroid passes at constant relative velocity. The exercise uses straight-line motion and omits gravitational deflection.",
        "Przeanalizuj odległość od środka Ziemi podczas przelotu idealizowanej asteroidy ze stałą prędkością względną. Ćwiczenie używa ruchu prostoliniowego i pomija odchylenie grawitacyjne.")} />
    <Card className={panelClass}>
      <div className="grid gap-3 sm:grid-cols-3">
        <LabSlider label={tr(lang, "Closest altitude", "Najmniejsza wysokość")} min={500} max={60000} step={500} value={altitude}
          format={n => n.toLocaleString(lang) + " km"} onChange={setAltitude} />
        <LabSlider label={tr(lang, "Relative speed", "Prędkość względna")} min={2} max={70} value={speed}
          format={n => n + " km/s"} onChange={setSpeed} />
        <LabSlider label={tr(lang, "Time from closest approach", "Czas od największego zbliżenia")} min={-60} max={60} value={offset}
          format={n => n + " min"} onChange={setOffset} />
      </div>
      <p className="text-sm">{tr(lang, "Distance from Earth’s center", "Odległość od środka Ziemi")} · {Math.round(distance(offset)).toLocaleString(lang)} km</p>
    </Card>
    <Series title={tr(lang, "Distance by minutes from closest approach", "Odległość według minut od największego zbliżenia")} unit="km"
      rows={Array.from({ length: 41 }, (_, index) => index * 3 - 60).map(label => ({ label, value: Math.round(distance(label)) }))} />
  </section>;
}
