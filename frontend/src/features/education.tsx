import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Language } from "../lib/i18n";
import { EducationCard } from "../components/education-card";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Series } from "./series";
import { inputClass, linkClass, PageTitle, panelClass, tr } from "./shared";

import { topics } from './education-topics';

export function Education({ lang, section }: { lang: Language; section: string }) {
  const [params, setParams] = useSearchParams();
  if (section === "lab") return <Simulation lang={lang} />;
  const glossary = section === "glossary";
  const query = params.get("q") ?? "";
  const displayed = topics.filter(([category, ...copy]) => glossary
    ? copy.some(value => value.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()))
    : category === (section || "asteroids"));
  return <div className="space-y-5">
    <PageTitle title={glossary ? tr(lang, "Scientific glossary", "Słownik naukowy") : tr(lang, "Education", "Edukacja")} />
    {glossary && <input className={inputClass} aria-label={tr(lang, "Search glossary", "Przeszukaj słownik")}
      placeholder={tr(lang, "Search terms", "Szukaj pojęć")} value={query}
      onChange={event => setParams(event.target.value ? { q: event.target.value } : {}, { replace: true })} />}
    <div className="grid gap-3 sm:grid-cols-2">{displayed.map(([category, en, pl, textEn, textPl]) => <Card key={en} className={panelClass}>
      <h2 className="font-semibold">{tr(lang, en, pl)}</h2>
      <p className="text-sm text-muted-foreground">{tr(lang, textEn, textPl)}</p>
      <a className={linkClass + " text-xs"} href={category === "space-weather" ? "https://www.swpc.noaa.gov/phenomena"
        : category === "asteroids" ? "https://cneos.jpl.nasa.gov/" : "https://celestrak.org/columns/"} target="_blank" rel="noreferrer">
        {tr(lang, "Reference", "Źródło")}
      </a>
    </Card>)}</div>
    {!displayed.length && <p role="status">{tr(lang, "No terms match.", "Brak pasujących pojęć.")}</p>}
    {!section && <EducationCard lang={lang} />}
    {section === "orbits" && <Link className={linkClass} to="/education/lab">{tr(lang, "Open the simulation lab", "Otwórz laboratorium")}</Link>}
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

function Simulation({ lang }: { lang: Language }) {
  const [perigee, setPerigee] = useState(400);
  const [ecc, setEcc] = useState(0.3);
  const [inclination, setInclination] = useState(25);
  const [phase, setPhase] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showCircle, setShowCircle] = useState(true);
  const [rotation, setRotation] = useState(true);
  const canvas = useRef<HTMLCanvasElement>(null);
  const radius = 6378.137;
  const mu = 398600.4418;
  const a = (radius + perigee) / (1 - ecc);
  const period = 2 * Math.PI * Math.sqrt(a ** 3 / mu);
  const apogee = a * (1 + ecc) - radius;
  const mean = phase / 100 * 2 * Math.PI;
  let anomaly = mean;
  for (let i = 0; i < 7; i++) anomaly -= (anomaly - ecc * Math.sin(anomaly) - mean) / (1 - ecc * Math.cos(anomaly));
  const distance = a * (1 - ecc * Math.cos(anomaly));
  const velocity = Math.sqrt(mu * (2 / distance - 1 / a));
  useEffect(() => {
    if (!playing) return;
    const interval = window.setInterval(() => setPhase(value => (value + 0.35) % 100), 50);
    return () => window.clearInterval(interval);
  }, [playing]);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, 800, 420);
    const scale = 175 / (apogee + radius);
    const tilt = Math.cos(inclination * Math.PI / 180);
    const position = (angle: number) => [400 + scale * a * (Math.cos(angle) - ecc),
      210 + scale * a * Math.sqrt(1 - ecc * ecc) * Math.sin(angle) * tilt] as const;
    if (showCircle) {
      context.strokeStyle = "#94a3b8";
      context.setLineDash([6, 5]);
      context.beginPath();
      context.ellipse(400, 210, (radius + perigee) * scale, (radius + perigee) * scale * tilt, 0, 0, 2 * Math.PI);
      context.stroke();
      context.setLineDash([]);
    }
    context.fillStyle = "#164e63";
    context.beginPath(); context.arc(400, 210, radius * scale, 0, 2 * Math.PI); context.fill();
    context.strokeStyle = "#38bdf8";
    context.beginPath();
    for (let i = 0; i <= 180; i++) {
      const [x, y] = position(i * 2 * Math.PI / 180);
      if (!i) context.moveTo(x, y);
      else context.lineTo(x, y);
    }
    context.stroke();
    const [x, y] = position(anomaly);
    context.fillStyle = "#facc15";
    context.beginPath(); context.arc(x, y, 5, 0, 2 * Math.PI); context.fill();
    if (rotation) {
      const earthAngle = phase / 100 * period / 86164 * 2 * Math.PI;
      context.fillStyle = "#7dd3fc";
      context.beginPath();
      context.arc(400 + Math.cos(earthAngle) * radius * scale, 210 + Math.sin(earthAngle) * radius * scale, 4, 0, 2 * Math.PI);
      context.fill();
    }
  }, [a, anomaly, apogee, ecc, inclination, perigee, phase, period, rotation, showCircle]);
  return <div className="space-y-5">
    <PageTitle title={tr(lang, "Simulation lab", "Laboratorium symulacji")}
      description={tr(lang, "Educational two-body model. Adjust one idealized orbit and compare it with a circular orbit at its perigee altitude.",
        "Edukacyjny model dwóch ciał. Dopasuj orbitę idealną i porównaj ją z orbitą kołową na wysokości jej perygeum.")} />
    <Card className={panelClass}>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm">{tr(lang, "Perigee", "Perygeum")} · {perigee} km
          <input type="range" min={150} max={8000} step={50} value={perigee} onChange={event => setPerigee(Number(event.target.value))} /></label>
        <label className="grid gap-1 text-sm">{tr(lang, "Eccentricity", "Mimośród")} · {ecc.toFixed(2)}
          <input type="range" min={0} max={0.8} step={0.01} value={ecc} onChange={event => setEcc(Number(event.target.value))} /></label>
        <label className="grid gap-1 text-sm">{tr(lang, "Inclination", "Inklinacja")} · {inclination}°
          <input type="range" min={0} max={89} value={inclination} onChange={event => setInclination(Number(event.target.value))} /></label>
      </div>
      <canvas ref={canvas} width={800} height={420} className="mx-auto w-full max-w-3xl rounded-md bg-slate-950/70"
        role="img" aria-label={tr(lang, "Projected two-body orbit", "Rzut orbity dwóch ciał")} />
      <div className="flex flex-wrap items-center gap-4">
        <Button size="sm" variant="outline" onClick={() => setPlaying(!playing)}>
          {playing ? tr(lang, "Pause", "Pauza") : tr(lang, "Play", "Odtwórz")}</Button>
        <input aria-label={tr(lang, "Orbital phase", "Faza orbitalna")} type="range" min={0} max={100} step={0.1} value={phase}
          onChange={event => { setPlaying(false); setPhase(Number(event.target.value)); }} />
        <label className="text-sm"><input type="checkbox" checked={showCircle} onChange={event => setShowCircle(event.target.checked)} /> {tr(lang, "Circular reference", "Orbita kołowa")}</label>
        <label className="text-sm"><input type="checkbox" checked={rotation} onChange={event => setRotation(event.target.checked)} /> {tr(lang, "Earth rotation marker", "Znacznik obrotu Ziemi")}</label>
      </div>
      <p className="text-sm">{tr(lang, "Apogee", "Apogeum")} {apogee.toFixed(0)} km · {tr(lang, "Period", "Okres")} {(period / 60).toFixed(1)} min · {tr(lang, "Speed", "Prędkość")} {velocity.toFixed(2)} km/s</p>
      <Link className={linkClass} to="/space-weather/atmosphere">{tr(lang, "Explore atmospheric drag", "Przeanalizuj opór atmosferyczny")}</Link>
    </Card>
    <FlybyExercise lang={lang} />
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
        <label className="grid gap-1 text-sm">{tr(lang, "Closest altitude", "Najmniejsza wysokość")} · {altitude} km
          <input type="range" min={500} max={60000} step={500} value={altitude} onChange={event => setAltitude(Number(event.target.value))} />
        </label>
        <label className="grid gap-1 text-sm">{tr(lang, "Relative speed", "Prędkość względna")} · {speed} km/s
          <input type="range" min={2} max={70} value={speed} onChange={event => setSpeed(Number(event.target.value))} />
        </label>
        <label className="grid gap-1 text-sm">{tr(lang, "Time from closest approach", "Czas od największego zbliżenia")} · {offset} min
          <input type="range" min={-60} max={60} value={offset} onChange={event => setOffset(Number(event.target.value))} />
        </label>
      </div>
      <p className="text-sm">{tr(lang, "Distance from Earth’s center", "Odległość od środka Ziemi")} · {Math.round(distance(offset)).toLocaleString(lang)} km</p>
    </Card>
    <Series title={tr(lang, "Distance by minutes from closest approach", "Odległość według minut od największego zbliżenia")} unit="km"
      rows={Array.from({ length: 41 }, (_, index) => index * 3 - 60).map(label => ({ label, value: Math.round(distance(label)) }))} />
  </section>;
}
