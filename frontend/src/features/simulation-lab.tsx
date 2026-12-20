import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, ArrowUpToLine, Axis3D, CircleGauge, Clock, Gauge, Maximize, Minimize,
  Orbit, Pause, Play, RotateCcw, SkipBack, Target } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import type { Language } from "../lib/i18n";
import { Button } from "../components/ui/button";
import { Series } from "./series";
import { LabSlider, LabToggle } from "./simulation-controls";
import { defaultOrbit, earthMu, orbitalModel, orbitPresets, orbitState, type OrbitParameters } from "./orbital-simulation";
import { OrbitalViewport, type OrbitLayers, type OrbitView } from "./orbital-viewport";
import { tr } from "./shared";

const defaultLayers: OrbitLayers = { reference: true, rotation: true, grid: true, labels: true, velocity: false, trail: false };
const speeds = [0.25, 0.5, 1, 2, 5, 10, 100];

export function SimulationLab({ lang }: { lang: Language }) {
  const [params] = useSearchParams();
  const requestedPreset = orbitPresets.find(item=>item.id===params.get("preset"));
  const [parameters, setParameters] = useState<OrbitParameters>(requestedPreset?.parameters ?? defaultOrbit);
  const [preset, setPreset] = useState(requestedPreset?.id ?? "custom");
  const [elapsed, setElapsed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [view, setView] = useState<OrbitView>("3d");
  const [layers, setLayers] = useState(defaultLayers);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState(false);
  const workspace = useRef<HTMLDivElement>(null);
  const model = useMemo(() => orbitalModel(parameters), [parameters]);
  const state = orbitState(model, elapsed);
  const phase = elapsed > 0 && elapsed % model.period < 1e-8 ? model.period : elapsed % model.period;
  const number = (value: number, digits = 0) => value.toLocaleString(lang === "pl" ? "pl-PL" : "en-US",
    { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const duration = (seconds: number) => {
    const total = Math.floor(seconds);
    return [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60].map(value => String(value).padStart(2, "0")).join(":");
  };
  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    let previous = performance.now();
    const tick = (now: number) => {
      if (now - previous >= 40) {
        const dt = Math.min(now - previous, 250) / 1000;
        previous = now;
        setElapsed(value => value + dt * speed);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, speed]);
  useEffect(() => {
    const update = () => setFullscreen(document.fullscreenElement === workspace.current);
    document.addEventListener("fullscreenchange", update);
    return () => document.removeEventListener("fullscreenchange", update);
  }, []);

  const updateParameter = (key: keyof OrbitParameters, value: number) => {
    setPreset("custom");
    const next = { ...parameters, [key]: value };
    setElapsed(current => current / model.period * orbitalModel(next).period);
    setParameters(next);
  };
  const choosePreset = (id: string) => {
    setPreset(id);
    const selected = orbitPresets.find(item => item.id === id);
    if (!selected) return;
    setParameters(selected.parameters);
    setElapsed(0);
  };
  const restart = () => { setElapsed(0); setPlaying(false); };
  const reset = () => {
    setParameters(defaultOrbit); setPreset("custom"); setLayers(defaultLayers); setSpeed(1); setView("3d"); restart();
  };
  const toggleFullscreen = async () => {
    setFullscreenError(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (workspace.current) await workspace.current.requestFullscreen();
    } catch { setFullscreenError(true); }
  };
  const rows = useMemo(() => Array.from({ length: 121 }, (_, i) => {
    const time = i / 120 * model.period;
    const sample = orbitState(model, time);
    return { label: Math.round(time / 60), altitude: sample.altitude, speed: sample.speed,
      referenceAltitude: model.perigee, referenceSpeed: Math.sqrt(earthMu / model.radius) };
  }), [model]);
  const telemetry = [
    { icon: ArrowDownToLine, label: tr(lang, "Perigee altitude", "Perygeum"), value: number(model.perigee), unit: "km" },
    { icon: ArrowUpToLine, label: tr(lang, "Apogee altitude", "Apogeum"), value: number(model.apogee), unit: "km" },
    { icon: Clock, label: tr(lang, "Orbital period", "Okres orbitalny"), value: number(model.period / 60, 1), unit: "min" },
    { icon: Gauge, label: tr(lang, "Current velocity", "Aktualna prędkość"), value: number(state.speed, 3), unit: "km/s" },
    { icon: Target, label: tr(lang, "Current altitude", "Aktualna wysokość"), value: number(state.altitude, 1), unit: "km" },
    { icon: Orbit, label: tr(lang, "Semi-major axis", "Półoś wielka"), value: number(model.semiMajor), unit: "km" },
    { icon: CircleGauge, label: tr(lang, "Eccentricity", "Mimośród"), value: number(model.eccentricity, 2), unit: "" },
    { icon: Axis3D, label: tr(lang, "Inclination", "Inklinacja"), value: number(model.inclination, 1), unit: "°" },
  ];
  const layerLabels: Record<keyof OrbitLayers, string> = {
    reference: tr(lang, "Reference orbit", "Orbita referencyjna"),
    rotation: tr(lang, "Earth rotation", "Obrót Ziemi"),
    grid: tr(lang, "Spatial grid", "Siatka przestrzenna"),
    labels: tr(lang, "Orbital labels", "Etykiety orbitalne"),
    velocity: tr(lang, "Velocity vector", "Wektor prędkości"),
    trail: tr(lang, "Trajectory trail", "Ślad trajektorii"),
  };

  return <section className="space-y-5">
    <div className="lab-shell" ref={workspace}>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{tr(lang, "Orbital laboratory", "Laboratorium orbitalne")}</h1>
          <p className="mt-1 text-sm text-slate-400">{tr(lang, "Explore orbital mechanics with an idealized two-body model.", "Eksperymentuj z mechaniką orbitalną w idealizowanym modelu dwóch ciał.")}</p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-cyan-400/15 bg-cyan-400/5 px-2.5 py-1 text-xs text-cyan-200"><Orbit className="h-3.5 w-3.5" /> Simulation Lab</span>
      </header>
      <div className="lab-workspace">
        <OrbitalViewport model={model} elapsed={elapsed} layers={layers} view={view} onView={setView} lang={lang} />
        <aside className="lab-parameters">
          <h2 className="font-semibold">{tr(lang, "Orbital parameters", "Parametry orbity")}</h2>
          <label className="grid gap-1.5 text-xs text-slate-400">{tr(lang, "Educational preset", "Preset edukacyjny")}
            <select className="lab-select" value={preset} onChange={event => choosePreset(event.target.value)}>
              <option value="custom">{tr(lang, "Custom orbit", "Własna orbita")}</option>
              {orbitPresets.map(item => <option key={item.id} value={item.id}>{item.id === "polar" ? tr(lang, "Polar orbit", "Orbita polarna") : item.name}</option>)}
            </select>
          </label>
          {preset==="sso"&&<p className="text-xs text-amber-200">{tr(lang,"The two-body model does not include the nodal precession needed for Sun-synchronous motion.","Model dwóch ciał nie uwzględnia precesji węzła wymaganej dla orbity heliosynchronicznej.")}</p>}
          <LabSlider label={tr(lang, "Perigee", "Perygeum")} hint={tr(lang, "Minimum altitude above Earth's reference radius", "Minimalna wysokość nad referencyjnym promieniem Ziemi")}
            value={model.perigee} min={150} max={36000} step={1} format={n => number(n) + " km"} onChange={n => updateParameter("perigee", n)} />
          <LabSlider label={tr(lang, "Eccentricity", "Mimośród")} hint={tr(lang, "Zero is circular, larger values elongate the orbit", "Zero oznacza orbitę kołową, a większy mimośród wydłuża elipsę")}
            value={model.eccentricity} min={0} max={0.9} step={0.01} format={n => number(n, 2)} onChange={n => updateParameter("eccentricity", n)} />
          <LabSlider label={tr(lang, "Inclination", "Inklinacja")} hint={tr(lang, "Angle between orbital plane and equator", "Kąt między płaszczyzną orbity a równikiem")}
            value={model.inclination} min={0} max={180} step={0.1} format={n => number(n, 1) + "°"} onChange={n => updateParameter("inclination", n)} />
          <div className="grid gap-2 border-t border-slate-700/60 pt-3">
            {(Object.keys(layerLabels) as Array<keyof OrbitLayers>).map(key => <LabToggle key={key} label={layerLabels[key]}
              checked={layers[key]} onChange={checked => setLayers(current => ({ ...current, [key]: checked }))} />)}
          </div>
          <Button type="button" variant="outline" className="mt-auto w-full" onClick={reset}>
            <RotateCcw className="h-4 w-4" />{tr(lang, "Restore defaults", "Przywróć ustawienia")}
          </Button>
        </aside>
      </div>
      <div className="lab-playback">
        <div className="flex shrink-0 items-center gap-2">
          <button type="button" className="lab-play-button" title={playing ? tr(lang, "Pause", "Pauza") : tr(lang, "Play", "Odtwórz")}
            aria-label={playing ? tr(lang, "Pause", "Pauza") : tr(lang, "Play", "Odtwórz")} onClick={() => setPlaying(value => !value)}>
            {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          </button>
          <button type="button" className="lab-view-button" title={tr(lang, "Restart", "Od początku")} aria-label={tr(lang, "Restart", "Od początku")} onClick={restart}><SkipBack className="h-4 w-4" /></button>
        </div>
        <div className="min-w-0 flex-1">
          <LabSlider label={tr(lang, "Simulation timeline", "Oś czasu symulacji")} value={phase} min={0} max={model.period} step={1} limits={false}
            format={duration} onChange={value => { setPlaying(false); setElapsed(Math.floor(elapsed / model.period) * model.period + value); }} />
          <div className="flex justify-between gap-2 font-mono text-[10px] text-slate-400"><span>{duration(elapsed)}</span><span>{tr(lang, "One orbit", "Pełny obieg")} {duration(model.period)}</span></div>
        </div>
        <select className="lab-select w-20" aria-label={tr(lang, "Playback speed", "Prędkość odtwarzania")} value={speed} onChange={event => setSpeed(Number(event.target.value))}>
          {speeds.map(value => <option key={value} value={value}>{value}×</option>)}
        </select>
        <button type="button" className="lab-view-button" aria-label={fullscreen ? tr(lang, "Exit fullscreen", "Wyjdź z pełnego ekranu") : tr(lang, "Fullscreen", "Pełny ekran")}
          title={fullscreen ? tr(lang, "Exit fullscreen", "Wyjdź z pełnego ekranu") : tr(lang, "Fullscreen", "Pełny ekran")} onClick={toggleFullscreen}>
          {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
        </button>
      </div>
      {fullscreenError && <p role="status" className="text-xs text-amber-300">{tr(lang, "Fullscreen is unavailable in this browser.", "Tryb pełnoekranowy jest niedostępny w tej przeglądarce.")}</p>}
      <div className="lab-telemetry">
        {telemetry.map(({ icon: Icon, label, value, unit }) => <article key={label} className="lab-metric">
          <div className="flex items-center gap-2 text-xs text-slate-300"><Icon className="h-4 w-4 shrink-0 text-cyan-300/75" /><span>{label}</span></div>
          <p className="mt-2 font-mono text-lg font-semibold tabular-nums text-cyan-200">{value} <span className="text-xs font-normal text-slate-400">{unit}</span></p>
        </article>)}
      </div>
      <p className="text-xs leading-relaxed text-slate-400">{tr(lang, "Idealized Earth-centered Keplerian orbit. Distances use a common scene scale; marker and arrow sizes are illustrative.", "Idealizowana orbita keplerowska wokół Ziemi. Odległości mają wspólną skalę sceny, rozmiary znaczników i wektorów są poglądowe.")}</p>
    </div>
    <section className="space-y-3">
      <h2 className="text-xl font-semibold">{tr(lang, "Orbital analysis", "Analiza orbitalna")}</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <Series title={tr(lang, "Altitude by orbital time (min)", "Wysokość względem czasu orbitalnego (min)")} unit="km"
          rows={rows} value="altitude" comparison={layers.reference ? { key: "referenceAltitude", name: tr(lang, "Circular reference", "Orbita referencyjna") } : undefined} />
        <Series title={tr(lang, "Velocity by orbital time (min)", "Prędkość względem czasu orbitalnego (min)")} unit="km/s"
          rows={rows} value="speed" comparison={layers.reference ? { key: "referenceSpeed", name: tr(lang, "Circular reference", "Orbita referencyjna") } : undefined} />
      </div>
      <Link className="text-sm text-cyan-300 hover:underline" to="/space-weather/atmosphere">{tr(lang, "Explore atmospheric drag", "Przeanalizuj opór atmosferyczny")}</Link>
    </section>
  </section>;
}
