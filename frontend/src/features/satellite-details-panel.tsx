import { useState } from "react";
import { Link } from "react-router-dom";
import { Clipboard, Eye, LocateFixed, Orbit, PanelRightClose, Star, Target } from "lucide-react";
import type { Language } from "../lib/i18n";
import { Button } from "../components/ui/button";
import { earthRadius, dayMs, type Elements, type stateAt } from "./orbits";
import { objectType, objectColors } from "./earth-orbit-scene";
import { satelliteLink, type Metadata, type WatchedSatellite } from "./satellite-api";
import { formatUtc, SourceLine, tr, type Source } from "./shared";

export function objectTypeLabel(type: string, lang: Language) {
  return type === "payload" ? tr(lang, "Payload / satellite", "Satelita / ładunek użyteczny")
    : type === "rocket" ? tr(lang, "Rocket body", "Stopień rakiety")
    : type === "debris" ? tr(lang, "Debris", "Odłamek")
    : tr(lang, "Unclassified", "Niesklasyfikowany");
}

export function SatelliteDetailsPanel({ compact=false, lang, object, metadata, source, metadataSource, group, state, time, following, isolated, trajectory,
  watched, onWatch, onFollow, onFocus, onIsolate, onTrajectory, onMap, onClose }: {
  compact?: boolean; lang: Language; object: Elements; metadata?: Metadata; source?: Source; metadataSource?: Source; group: string;
  state: ReturnType<typeof stateAt>; time: number; following: boolean; isolated: boolean; trajectory: boolean;
  watched: boolean; onWatch?: (item: WatchedSatellite) => void; onFollow: () => void; onFocus: () => void; onIsolate: () => void;
  onTrajectory: () => void; onMap: () => void; onClose: () => void;
}) {
  const [tab, setTab] = useState("overview");
  const [copyStatus, setCopyStatus] = useState("");
  const t = (en: string, pl: string) => tr(lang, en, pl);
  const fmt = (value: number | undefined, digits = 2, unit = "") => Number.isFinite(value) ? value!.toLocaleString(lang, { maximumFractionDigits: digits }) + unit : "—";
  const age = Math.abs(time - Date.parse(object.epochUtc)) / dayMs;
  const epochAge = (Date.now() - Date.parse(object.epochUtc)) / dayMs;
  const type = objectType(metadata);
  const sections: Record<string, [string, string | number][]> = {
    overview: [
      ["NORAD ID", object.noradId], [t("International designator", "Oznaczenie międzynarodowe"), object.designator || "—"],
      [t("Object type", "Typ obiektu"), objectTypeLabel(type, lang)], [t("Orbit classification", "Klasyfikacja orbity"), object.regime],
      [t("SATCAT operator / owner code", "Kod operatora / właściciela SATCAT"), metadata?.ownerCode || "—"],
      [t("Launch date", "Data startu"), metadata?.launchDate || "—"],
      [t("SATCAT operational status code", "Kod stanu operacyjnego SATCAT"), metadata?.operationalStatus || "—"],
    ],
    position: [
      [t("Latitude", "Szerokość geograficzna"), fmt(state?.latitude, 3, "°")], [t("Longitude", "Długość geograficzna"), fmt(state?.longitude, 3, "°")],
      [t("Altitude", "Wysokość"), fmt(state?.altitude, 2, " km")], [t("Orbital speed", "Prędkość orbitalna"), fmt(state?.speed, 3, " km/s")],
      [t("Simulation time", "Czas symulacji"), formatUtc(time)],
      ["TEME r (km)", state ? Object.values(state.position).map(value => value.toFixed(2)).join(", ") : "—"],
    ],
    orbit: [
      [t("Inclination", "Inklinacja"), fmt(object.inclination, 3, "°")], [t("Eccentricity", "Mimośród"), fmt(object.eccentricity, 7)],
      [t("Approx. perigee", "Przybliżone perygeum"), fmt(object.perigeeKm, 2, " km")],
      [t("Approx. apogee", "Przybliżone apogeum"), fmt(object.apogeeKm, 2, " km")],
      [t("Period", "Okres"), fmt(object.periodMinutes, 2, " min")],
      [t("Approx. semi-major axis", "Przybliżona półoś wielka"), fmt(earthRadius + (object.perigeeKm + object.apogeeKm) / 2, 2, " km")],
      ["RAAN", fmt(object.raan, 3, "°")], [t("Argument of perigee", "Argument perygeum"), fmt(object.argumentOfPerigee, 3, "°")],
      [t("Mean anomaly", "Anomalia średnia"), fmt(object.meanAnomaly, 3, "°")],
      [t("Mean motion", "Ruch średni"), fmt(object.meanMotion, 8, " rev/day")],
    ],
    quality: [
      [t("Element epoch", "Epoka elementów"), formatUtc(object.epochUtc)],
      [t("Age relative to now", "Wiek względem teraz"), fmt(epochAge, 2, " d")],
      [t("Propagation offset", "Odchylenie czasu od epoki"), fmt(age, 2, " d")],
      [t("Retrieved", "Pobrano"), source?.retrievedAtUtc ? formatUtc(source.retrievedAtUtc) : "—"],
      [t("Propagation model", "Model propagacji"), "SGP4 / TEME"],
    ],
  };
  const tabs = [["overview", t("Overview", "Ogólne")], ["position", t("Position", "Położenie")], ["orbit", t("Orbit", "Orbita")], ["quality", t("Data quality", "Jakość danych")]];
  return <aside className="explorer-details">
    <header className="flex items-start justify-between gap-2">
      <div className="min-w-0"><span className="text-xs text-cyan-300">NORAD {object.noradId}</span><h2 className="break-words text-lg font-semibold">{object.name}</h2></div>
      <button className="lab-view-button" title={t("Collapse details", "Zwiń szczegóły")} aria-label={t("Collapse details", "Zwiń szczegóły")} onClick={onClose}><PanelRightClose className="size-4"/></button>
    </header>
    <div className="flex flex-wrap gap-2 text-xs"><span className="explorer-pill" style={{ color: objectColors[type] }}>{objectTypeLabel(type,lang)}</span><span className="explorer-pill">{object.regime}</span></div>
    <div className="grid grid-cols-2 gap-2">
      <div className="explorer-stat"><span>{t("Altitude", "Wysokość")}</span><strong>{fmt(state?.altitude,1," km")}</strong></div>
      <div className="explorer-stat"><span>{t("Speed", "Prędkość")}</span><strong>{fmt(state?.speed,3," km/s")}</strong></div>
    </div>
    {!compact&&<><nav className="explorer-tabs" aria-label={t("Object details", "Szczegóły obiektu")}>{tabs.map(([id,text])=><button key={id} type="button" aria-pressed={tab===id} onClick={()=>setTab(id)}>{text}</button>)}</nav>
    <dl className="explorer-data">{sections[tab].map(([label,value])=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    {tab==="orbit"&&<p className="text-xs text-muted-foreground">{t("Mean elements and derived approximate parameters.", "Elementy średnie oraz przybliżone parametry wyprowadzone z modelu.")}</p>}
    {(tab==="overview"||tab==="quality")&&<div className="space-y-1">
      {source?<SourceLine lang={lang} source={source} name="CelesTrak GP"/>:<p className="text-xs text-muted-foreground">CelesTrak GP</p>}
      {metadataSource&&<SourceLine lang={lang} source={metadataSource} name="CelesTrak SATCAT"/>}
      {metadataSource?.status==="unavailable"&&<p className="text-xs text-amber-300">{t("SATCAT metadata unavailable.","Metadane SATCAT niedostępne.")}</p>}
    </div>}
    </>}
    {(!state||age>3||epochAge>3||source?.status==="stale")&&<p className="rounded-lg border border-amber-400/25 bg-amber-400/5 p-2 text-xs text-amber-200" role="status">{!state?t("Position unavailable outside the ±7-day SGP4 window.", "Pozycja niedostępna poza oknem SGP4 ±7 dni."):t("Element age or propagation distance reduces prediction confidence.", "Wiek elementów lub odległość od epoki zmniejsza wiarygodność prognozy.")}</p>}
    <div className="grid grid-cols-2 gap-2">
      <Button size="sm" variant="outline" aria-pressed={following} onClick={onFollow}><Target className="size-4"/>{following?t("Stop following", "Zakończ śledzenie"):t("Follow object", "Śledź obiekt")}</Button>
      <Button size="sm" variant="outline" onClick={onFocus}><LocateFixed className="size-4"/>{t("Center", "Wycentruj")}</Button>
      {!compact&&<><Button size="sm" variant="outline" aria-pressed={trajectory} onClick={onTrajectory}><Orbit className="size-4"/>{t("Trajectory", "Trajektoria")}</Button>
      <Button size="sm" variant="outline" aria-pressed={isolated} onClick={onIsolate}><Eye className="size-4"/>{isolated?t("All objects","Wszystkie obiekty"):t("Isolate","Izoluj")}</Button>
      <Button size="sm" variant="outline" onClick={onMap}>{t("Ground track","Ślad naziemny")}</Button></>}
      {onWatch&&<Button size="sm" variant="outline" aria-pressed={watched} onClick={()=>onWatch({id:object.noradId,name:object.name,group,updatedAt:new Date().toISOString()})}><Star className="size-4"/>{watched?t("Unwatch","Usuń z obserwowanych"):t("Watch","Obserwuj")}</Button>}
      {!compact&&<Button size="sm" variant="outline" onClick={async()=>{try{await navigator.clipboard.writeText(String(object.noradId));setCopyStatus(t("Copied","Skopiowano"));}catch{setCopyStatus(t("Copy unavailable","Kopiowanie niedostępne"));}}}><Clipboard className="size-4"/>NORAD ID</Button>}
      <Link to={satelliteLink(object.noradId,group)} className="lab-view-button justify-center">{t("Full details","Pełne szczegóły")}</Link>
    </div>
    {copyStatus&&<p role="status" className="text-xs text-cyan-300">{copyStatus}</p>}
  </aside>;
}
