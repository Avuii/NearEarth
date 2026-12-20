import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Language } from "../lib/i18n";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Series } from "./series";
import { GroundTrackMap } from "./ground-track";
import { addPassReminder } from "./monitoring-alerts";
import { dayMs, groundTrack, makeOrbit, screenConjunction, stateAt } from "./orbits";
import type { ScreeningRequest, ScreeningResult } from "./pass-screening.worker";
import { downloadJson, formatUtc, inputClass, linkClass, LoadState, PageTitle,
  panelClass, SourceLine, tr, useLoad } from "./shared";

import { getCatalog, getSatellite, satelliteLink, type WatchedSatellite } from './satellite-api';
import { OrbitPreview } from './orbit-preview';
import { OrbitDensity } from './orbit-density';
import { satelliteGroups as groups } from './satellite-groups';

const debrisGroups = groups.slice(-4);
const regimes = ["LEO", "MEO", "GEO", "HEO", "Other"];
const objectTypes = [["payload", "Payload", "Ładunek użyteczny"], ["rocket", "Rocket body", "Stopień rakiety"],
  ["debris", "Debris", "Odłamek"], ["unknown", "Unknown", "Nieznany"]] as const;
const debrisLayers = [["active", "Active satellites", "Aktywne satelity"], ["inactive", "Inactive satellites", "Nieaktywne satelity"],
  ...objectTypes.slice(1)] as const;

function typeName(value: string, lang: Language) {
  const type = objectTypes.find(item => item[0] === value);
  return type ? tr(lang, type[1], type[2]) : "—";
}

function GroupSelect({ lang, value, onChange, debris = false }: {
  lang: Language; value: string; onChange: (value: string) => void; debris?: boolean;
}) {
  return <select className={inputClass} aria-label={tr(lang, "CelesTrak group", "Grupa CelesTrak")} value={value}
    onChange={event => onChange(event.target.value)}>
    {(debris ? debrisGroups : groups).map(([id, en, pl]) => <option key={id} value={id}>{tr(lang, en, pl)}</option>)}
  </select>;
}

export function SatelliteCatalog({ lang, view, watched, onWatch }: { lang: Language; view: "overview" | "catalog" | "tracker" | "debris"; watched?: WatchedSatellite[]; onWatch?: (item: WatchedSatellite) => void }) {
  const [params, setParams] = useSearchParams();
  const debris = view === "debris";
  const available = debris ? debrisGroups : groups;
  const group = available.find(item => item[0] === params.get("group"))?.[0] ?? available[0][0];
  const q = params.get("q")?.slice(0, 100) ?? "";
  const regime = regimes.find(value => value === params.get("regime")) ?? "";
  const sort = ["name", "id", "epoch", "inclination"].find(value => value === params.get("sort")) ?? "name";
  const objectType = objectTypes.find(item => item[0] === params.get("type"))?.[0] ?? "";
  const layerParam = params.get("layers");
  const layers = debrisLayers.map(([key]) => key).filter(key => layerParam === null || layerParam.split(",").includes(key));
  const page = Math.max(1, Math.min(10000, Number.parseInt(params.get("page") ?? "1", 10) || 1));
  const [draft, setDraft] = useState(q);
  useEffect(() => { setDraft(q); }, [q]);
  function update(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setParams(next);
  }
  const enriched = view === "catalog" || debris;
  const request = new URLSearchParams({ group, q, sort, page: String(page), size: view === "tracker" || debris ? "200" : "25" });
  if (regime) request.set("regime", regime);
  if (enriched) request.set("metadata", "true");
  if (enriched && objectType) request.set("objectType", objectType);
  if (debris && layers.length < debrisLayers.length) request.set("layers", layers.join(",") || "none");
  if (view === "tracker" || debris) request.set("sceneSize", "2000");
  const key = request.toString();
  const load = useLoad(key, () => getCatalog(key));
  const headings = {
    overview: tr(lang, "Satellite overview", "Przegląd satelitów"),
    catalog: tr(lang, "Satellite catalog", "Katalog satelitów"),
    tracker: tr(lang, "Earth orbit tracker", "Śledzenie orbit Ziemi"),
    debris: tr(lang, "Space debris", "Śmieci kosmiczne"),
  };
  const data = load.data;
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / (data?.size ?? 25)));
  return <div className="space-y-5">
    <PageTitle title={headings[view]} description={debris
      ? tr(lang, "Explore objects in the extended GEO protected zone and three tracked fragmentation events. Public catalogs cover only part of the debris population.",
        "Przeanalizuj obiekty w rozszerzonej strefie ochronnej GEO i trzy śledzone zdarzenia rozpadu. Katalogi publiczne obejmują tylko część populacji odłamków.")
      : tr(lang, "Browse CelesTrak general perturbations data by source group and derived orbital regime.",
        "Przeglądaj dane orbitalne CelesTrak według grup źródłowych i obliczonego typu orbity.")} />
    <div className="flex flex-wrap items-end gap-3">
      <GroupSelect lang={lang} value={group} debris={debris} onChange={value => update("group", value)} />
      <form className="flex gap-2" onSubmit={event => { event.preventDefault(); update("q", draft.trim()); }}>
        <input className={inputClass + " min-w-0"} aria-label={tr(lang, "Name or NORAD ID", "Nazwa lub numer NORAD")}
          placeholder={tr(lang, "Name or NORAD ID", "Nazwa lub numer NORAD")} maxLength={100} value={draft}
          onChange={event => setDraft(event.target.value)} />
        <Button type="submit" variant="outline">{tr(lang, "Search", "Szukaj")}</Button>
      </form>
      <select aria-label={tr(lang, "Orbital regime", "Typ orbity")} className={inputClass} value={regime}
        onChange={event => update("regime", event.target.value)}>
        <option value="">{tr(lang, "All regimes", "Wszystkie orbity")}</option>
        {regimes.map(value => <option key={value}>{value}</option>)}
      </select>
      <select aria-label={tr(lang, "Sort", "Sortowanie")} className={inputClass} value={sort}
        onChange={event => update("sort", event.target.value)}>
        <option value="name">{tr(lang, "Name", "Nazwa")}</option><option value="id">NORAD ID</option>
        <option value="epoch">{tr(lang, "Newest epoch", "Najnowsza epoka")}</option>
        <option value="inclination">{tr(lang, "Inclination", "Inklinacja")}</option>
      </select>
      {enriched && <select aria-label={tr(lang, "Object type", "Typ obiektu")} className={inputClass} value={objectType}
        onChange={event => update("type", event.target.value)}>
        <option value="">{tr(lang, "All object types", "Wszystkie typy obiektów")}</option>
        {objectTypes.map(([value, en, pl]) => <option key={value} value={value}>{tr(lang, en, pl)}</option>)}
      </select>}
    </div>
    {debris && <fieldset className="flex flex-wrap gap-4 rounded-md border border-border px-3 py-2">
      <legend className="px-1 text-sm">{tr(lang, "Object layers", "Warstwy obiektów")}</legend>
      {debrisLayers.map(([key, en, pl]) => <label key={key} className="text-sm">
        <input type="checkbox" checked={layers.includes(key)} onChange={event => {
          const next = event.target.checked ? [...layers, key] : layers.filter(value => value !== key);
          update("layers", next.length === debrisLayers.length ? "" : next.join(",") || "none");
        }} /> {tr(lang, en, pl)}
      </label>)}
    </fieldset>}
    {!data ? <LoadState lang={lang} {...load} /> : <>
      <SourceLine source={data} lang={lang} name="CelesTrak GP" />
      {data.metadataSource && (data.metadataSource.status === "unavailable"
        ? <p role="status" className="text-sm text-amber-300">{tr(lang, "SATCAT metadata unavailable", "Metadane SATCAT niedostępne")}</p>
        : <SourceLine source={data.metadataSource} lang={lang} name="CelesTrak SATCAT" />)}
      <p className="text-sm text-muted-foreground">{data.total.toLocaleString(lang)} {tr(lang, "matching orbital objects", "pasujących obiektów orbitalnych")}</p>
      {(view === "overview" || debris) && <div className="grid gap-3 lg:grid-cols-3">
        <Series title={tr(lang, "Orbital regimes", "Typy orbit")} bars
          rows={Object.entries(data.distribution).map(([label, value]) => ({ label, value }))} />
        <Series title={tr(lang, "Inclination distribution", "Rozkład inklinacji")} unit="°" bars
          rows={Object.entries(data.inclination).map(([label, value]) => ({ label, value }))} />
        <Series title={tr(lang, "Estimated perigee distribution", "Rozkład szacowanego perygeum")} unit="km" bars
          rows={Object.entries(data.altitude).map(([label, value]) => ({ label, value }))} />
      </div>}
      {(view === "catalog" || debris) && data.metadataSource?.retrievedAtUtc && <details className="rounded-md border border-border p-3">
        <summary className="cursor-pointer">{tr(lang, "SATCAT distributions", "Rozkłady SATCAT")}</summary>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <Series title={tr(lang, "Object classes", "Klasy obiektów")} bars rows={Object.entries(data.layers ?? {})
            .map(([key, value]) => ({ label: tr(lang, debrisLayers.find(layer => layer[0] === key)?.[1] ?? key,
              debrisLayers.find(layer => layer[0] === key)?.[2] ?? key), value }))} />
          <Series title={tr(lang, "Launch year where available", "Rok startu według dostępnych danych")} bars
            rows={Object.entries(data.launchYears ?? {}).map(([label, value]) => ({ label, value }))} />
        </div>
      </details>}
      {debris && data.density && <OrbitDensity density={data.density} lang={lang} />}
      {(view === "tracker" || debris) && <OrbitPreview lang={lang} objects={data.sceneItems ?? data.items} catalogTotal={data.total} group={group} catalog={data} watched={watched} onWatch={onWatch} />}
      {data.items.length > 0 ? <Card className="overflow-x-auto bg-black/65">
        <table className="w-full whitespace-nowrap text-left text-sm">
          <thead className="bg-secondary/60 text-muted-foreground"><tr>
            {[tr(lang, "Object", "Obiekt"), "NORAD ID", tr(lang, "Regime", "Typ orbity"),
              tr(lang, "Inclination", "Inklinacja"), tr(lang, "Period", "Okres"),
              tr(lang, "Element epoch", "Epoka elementów"), ...(enriched ? [tr(lang, "Object type", "Typ obiektu")] : [])].map(label =>
              <th key={label} scope="col" className="px-4 py-3">{label}</th>)}
          </tr></thead>
          <tbody>{data.items.map(item => <tr className="border-t border-border" key={item.noradId}>
            <td className="px-4 py-2"><Link className={linkClass} to={satelliteLink(item.noradId, group)}>{item.name}</Link></td>
            <td className="px-4 py-2">{item.noradId}</td><td className="px-4 py-2">{item.regime}</td>
            <td className="px-4 py-2">{item.inclination.toFixed(2)}°</td>
            <td className="px-4 py-2">{item.periodMinutes.toFixed(1)} min</td>
            <td className="px-4 py-2">{formatUtc(item.epochUtc)}</td>
            {enriched && <td className="px-4 py-2">{typeName(data.metadata?.[item.noradId]?.objectType ?? "", lang)}</td>}
          </tr>)}</tbody>
        </table>
      </Card> : <p role="status">{tr(lang, "No objects on this page.", "Brak obiektów na tej stronie.")}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => update("page", String(page - 1))}>{tr(lang, "Previous", "Poprzednia")}</Button>
        <span>{page} / {totalPages}</span>
        <Button size="sm" variant="outline" disabled={page >= totalPages} onClick={() => update("page", String(page + 1))}>{tr(lang, "Next", "Następna")}</Button>
        <Button size="sm" variant="outline" onClick={() => downloadJson("nearearth-satellites.json", { ...data, group })}>
          {tr(lang, "Export page", "Eksportuj stronę")}
        </Button>
      </div>
    </>}
  </div>;
}

export function SatelliteExplorerPage({lang,watched,onWatch}: {lang:Language;watched:WatchedSatellite[];onWatch:(item:WatchedSatellite)=>void}) {
  const [params]=useSearchParams();
  const group=groups.find(item=>item[0]===params.get("group"))?.[0]??"active";
  const id=Number(params.get("id"));
  return <div className="space-y-4">
    <PageTitle title={tr(lang,"Earth orbit tracker","Śledzenie orbit Ziemi")} description={tr(lang,"Explore CelesTrak orbital objects using SGP4 propagation.","Eksploruj obiekty orbitalne CelesTrak za pomocą propagacji SGP4.")}/>
    <OrbitPreview lang={lang} objects={[]} catalogMode group={group} initialId={Number.isSafeInteger(id)&&id>0?id:undefined} initialQuery={params.get("q")??""} initialRegime={params.get("regime")??undefined} watched={watched} onWatch={onWatch}/>
  </div>;
}

export function SatelliteDetail({ id, group, lang, watched, onWatch }: {
  id: number; group?: string; lang: Language; watched: boolean; onWatch: (item: WatchedSatellite) => void;
}) {
  const load = useLoad(id + ":" + group, () => getSatellite(id, group, true));
  const snapshot = load.data;
  const object = snapshot?.data;
  const observedAt = useMemo(() => Date.now(), [object]);
  const orbit = useMemo(() => object ? makeOrbit(object) : null, [object]);
  const estimate = orbit ? stateAt(orbit, observedAt) : null;
  const profile = useMemo(() => orbit ? groundTrack(orbit, observedAt, 0, 72).flatMap(({ time, state }) =>
    state ? [{ label: formatUtc(time).slice(11, 16), altitude: state.altitude, speed: state.speed }] : []) : [], [orbit, observedAt]);
  if (!snapshot || !object) return <LoadState lang={lang} {...load} />;
  const sourceGroup = group ?? (id === 25544 ? "stations" : "active");
  const metadata = [
    ["NORAD", id], [tr(lang, "International designator", "Oznaczenie międzynarodowe"), object.designator || "—"],
    [tr(lang, "Element epoch", "Epoka elementów"), formatUtc(object.epochUtc)],
    [tr(lang, "Orbital regime", "Typ orbity"), object.regime],
    [tr(lang, "Inclination", "Inklinacja"), object.inclination + "°"],
    [tr(lang, "Eccentricity", "Mimośród"), object.eccentricity],
    ["RAAN", object.raan + "°"], [tr(lang, "Argument of perigee", "Argument perygeum"), object.argumentOfPerigee + "°"],
    [tr(lang, "Mean anomaly", "Anomalia średnia"), object.meanAnomaly + "°"],
    [tr(lang, "Mean motion", "Ruch średni"), object.meanMotion + " rev/day"],
    [tr(lang, "Period", "Okres"), object.periodMinutes.toFixed(2) + " min"],
    [tr(lang, "Approximate perigee / apogee", "Przybliżone perygeum / apogeum"),
      `${object.perigeeKm.toFixed(1)} / ${object.apogeeKm.toFixed(1)} km`],
    ...(snapshot.metadata ? [
      [tr(lang, "Object type", "Typ obiektu"), typeName(snapshot.metadata.objectType, lang)],
      [tr(lang, "SATCAT status code", "Kod stanu SATCAT"), snapshot.metadata.operationalStatus || "—"],
      [tr(lang, "SATCAT operator code", "Kod operatora SATCAT"), snapshot.metadata.ownerCode || "—"],
      [tr(lang, "Launch date", "Data startu"), snapshot.metadata.launchDate || "—"],
    ] : []),
  ];
  return <div className="space-y-5">
    <PageTitle title={id === 25544 ? "ISS · " + object.name : object.name} />
    <div className="flex flex-wrap items-center gap-4">
      <Button variant="outline" aria-pressed={watched} onClick={() => onWatch({
        id, name: object.name, group: sourceGroup, updatedAt: new Date().toISOString()
      })}>{watched ? tr(lang, "Remove from watchlist", "Usuń z obserwowanych") : tr(lang, "Add to watchlist", "Dodaj do obserwowanych")}</Button>
      <Link className={linkClass} to={`/satellites/passes?id=${id}&group=${encodeURIComponent(sourceGroup)}`}>
        {tr(lang, "Plan a pass", "Zaplanuj obserwację")}</Link>
      <Link className={linkClass} to={`/satellites/catalog?group=${encodeURIComponent(sourceGroup)}`}>
        {tr(lang, "Source group", "Grupa źródłowa")}</Link>
    </div>
    <SourceLine source={snapshot} lang={lang} name="CelesTrak GP" />
    {snapshot.metadataSource?.retrievedAtUtc && <SourceLine source={snapshot.metadataSource} lang={lang} name="CelesTrak SATCAT" />}
    <Card className={panelClass}>
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {metadata.map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {estimate && <div className="border-t border-border pt-3 text-sm">
        <h2>{tr(lang, "SGP4 vectors at ", "Wektory SGP4 dla ")}{formatUtc(observedAt)}</h2>
        <p className="mt-2 break-words text-muted-foreground">TEME r · {Object.values(estimate.position).map(value => value.toFixed(2)).join(", ")} km</p>
        <p className="break-words text-muted-foreground">TEME v · {Object.values(estimate.velocity).map(value => value.toFixed(4)).join(", ")} km/s</p>
      </div>}
    </Card>
    <OrbitPreview lang={lang} objects={[object]} group={sourceGroup} onWatch={onWatch} watched={watched?[{id,name:object.name,group:sourceGroup,updatedAt:object.epochUtc}]:[]} />
    <GroundTrackMap lang={lang} object={object} time={observedAt} />
    <div className="grid gap-4 xl:grid-cols-2">
      <Series title={tr(lang, "Modeled altitude profile (UTC)", "Modelowany profil wysokości (UTC)")} unit="km" rows={profile} value="altitude" />
      <Series title={tr(lang, "Modeled speed profile (UTC)", "Modelowany profil prędkości (UTC)")} unit="km/s" rows={profile} value="speed" />
    </div>
  </div>;
}

function utcInput(time: number) { return new Date(time).toISOString().slice(0, 16); }

type PlannerRequest = Omit<ScreeningRequest, "objects"> & { ids: number[]; group: string; sampleSize: number };
const maxPlannerObjects = 32;

export function PassPlanner({ lang }: { lang: Language }) {
  const [params] = useSearchParams();
  const [id, setId] = useState(params.get("id") ?? "25544");
  const [group, setGroup] = useState(params.get("group") ?? (id === "25544" ? "stations" : "active"));
  const [groupSample, setGroupSample] = useState(false);
  const [sampleSize, setSampleSize] = useState("12");
  const [lat, setLat] = useState(params.get("lat") ?? "52.2297");
  const [lon, setLon] = useState(params.get("lon") ?? "21.0122");
  const [min, setMin] = useState("10");
  const [from, setFrom] = useState(() => utcInput(Date.now()));
  const [to, setTo] = useState(() => utcInput(Date.now() + dayMs));
  const [geoError, setGeoError] = useState(false);
  const [request, setRequest] = useState<PlannerRequest | null>(null);
  const [selectionError, setSelectionError] = useState(false);
  const [calculation, setCalculation] = useState<{ request: PlannerRequest; result?: ScreeningResult } | null>(null);
  const [selected, setSelected] = useState<{ id: number; peak: number } | null>(null);
  const [calendarDay, setCalendarDay] = useState("");
  const [scheduled, setScheduled] = useState<string[]>([]);
  const key = request ? request.group + ":" + (request.ids.join(",") || request.sampleSize) + ":" + request.ids.length : "idle";
  const load = useLoad(key, async () => {
    if (!request) return null;
    if (request.ids.length !== 1) {
      const filters = new URLSearchParams({ group: request.group, size: String(request.ids.length || request.sampleSize), sort: "epoch" });
      if (request.ids.length) filters.set("noradIds", request.ids.join(","));
      const result = await getCatalog(filters.toString());
      return { source: result, objects: result.items };
    }
    const result = await getSatellite(request.ids[0], request.group);
    return { source: result, objects: [result.data] };
  });
  const snapshot = load.data;
  useEffect(() => {
    if (!snapshot || !request) return;
    const worker = new Worker(new URL("./pass-screening.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<ScreeningResult>) => {
      setCalculation({ request, result: data });
      worker.terminate();
    };
    worker.onerror = () => {
      setCalculation({ request });
      worker.terminate();
    };
    worker.postMessage({ ...request, objects: snapshot.objects } satisfies ScreeningRequest);
    return () => worker.terminate();
  }, [snapshot, request]);
  const screening = calculation?.request === request ? calculation?.result : undefined;
  const missingIds = request?.ids.filter(noradId => snapshot && !snapshot.objects.some(object => object.noradId === noradId));
  const passes = screening?.passes;
  const days = [...new Set(passes?.map(pass => utcInput(pass.peak).slice(0, 10)))];
  const visiblePasses = passes?.filter(pass => !calendarDay || utcInput(pass.peak).startsWith(calendarDay));
  const selectedObject = snapshot?.objects.find(object => object.noradId === selected?.id);
  function locate() {
    setGeoError(false);
    if (!navigator.geolocation) { setGeoError(true); return; }
    navigator.geolocation.getCurrentPosition(position => {
      setLat(position.coords.latitude.toFixed(5));
      setLon(position.coords.longitude.toFixed(5));
    }, () => setGeoError(true), { timeout: 10000 });
  }
  return <div className="space-y-5">
    <PageTitle title={tr(lang, "Pass predictions", "Prognozy przelotów")}
      description={tr(lang, "Enter a location and a UTC window of up to three days. Rise and set use your minimum elevation.",
        "Podaj lokalizację i przedział UTC do trzech dni. Początek i koniec zależą od minimalnej elewacji.")} />
    <form className="grid gap-3 rounded-xl border border-border bg-black/65 p-4 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={event => {
        event.preventDefault();
        const values = id.split(",").map(value => value.trim());
        if (!groupSample && (values.length > maxPlannerObjects || values.some(value => !/^[1-9][0-9]{0,8}$/.test(value)))) {
          setSelectionError(true);
          return;
        }
        setSelectionError(false);
        setSelected(null);
        setCalendarDay("");
        setRequest({ ids: groupSample ? [] : [...new Set(values.map(Number))], sampleSize: Number(sampleSize), group,
          lat: Number(lat), lon: Number(lon), min: Number(min),
          from: Date.parse(from + "Z"), to: Date.parse(to + "Z") });
      }}>
      <div className="grid gap-2">
        <label className="text-sm"><input type="checkbox" checked={groupSample}
          onChange={event => setGroupSample(event.target.checked)} /> {tr(lang, "Sample a source group", "Próbka grupy źródłowej")}</label>
        {!groupSample && <label className="grid gap-1 text-sm">{tr(lang, "NORAD IDs (comma-separated)", "Numery NORAD (po przecinku)")}
          <input className={inputClass} maxLength={350} required value={id} onChange={event => setId(event.target.value)} /></label>}
        {groupSample && <label className="grid gap-1 text-sm">{tr(lang, "Number of newest element sets", "Liczba najnowszych zestawów elementów")}
          <input className={inputClass} type="number" min={1} max={maxPlannerObjects} required
            value={sampleSize} onChange={event => setSampleSize(event.target.value)} /></label>}
      </div>
      <label className="grid gap-1 text-sm">{tr(lang, "Source group", "Grupa źródłowa")}<GroupSelect lang={lang} value={group} onChange={setGroup} /></label>
      <label className="grid gap-1 text-sm">{tr(lang, "Latitude (°)", "Szerokość (°)")}<input className={inputClass} type="number" min={-90} max={90} step="any" required value={lat} onChange={event => setLat(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">{tr(lang, "Longitude (°)", "Długość (°)")}<input className={inputClass} type="number" min={-180} max={180} step="any" required value={lon} onChange={event => setLon(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">{tr(lang, "Start (UTC)", "Początek (UTC)")}<input className={inputClass} type="datetime-local" required value={from} onChange={event => setFrom(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">{tr(lang, "End (UTC)", "Koniec (UTC)")}<input className={inputClass} type="datetime-local" required value={to} onChange={event => setTo(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">{tr(lang, "Minimum elevation (°)", "Minimalna elewacja (°)")}<input className={inputClass} type="number" min={0} max={89} required value={min} onChange={event => setMin(event.target.value)} /></label>
      <div className="flex items-end gap-2">
        <Button type="submit">{tr(lang, "Calculate", "Oblicz")}</Button>
        <Button type="button" variant="outline" onClick={locate}>{tr(lang, "Use my location", "Użyj mojej lokalizacji")}</Button>
      </div>
    </form>
    {selectionError && <p role="alert">{tr(lang, "Enter up to 32 valid NORAD IDs separated by commas.",
      "Wpisz do 32 poprawnych numerów NORAD oddzielonych przecinkami.")}</p>}
    {geoError && <p role="status">{tr(lang, "Location unavailable. Enter coordinates manually.", "Lokalizacja niedostępna. Wpisz współrzędne ręcznie.")}</p>}
    {request && !snapshot && <LoadState lang={lang} {...load} />}
    {snapshot && <>
      <SourceLine source={snapshot.source} lang={lang} name="CelesTrak GP" />
      {request?.ids.length === 1 && snapshot.objects[0] && <p className="text-sm text-muted-foreground">
        {snapshot.objects[0].name} · {tr(lang, "Element epoch", "Epoka elementów")} {formatUtc(snapshot.objects[0].epochUtc)}
      </p>}
      {!!missingIds?.length && <p role="status" className="text-sm text-amber-300">
        {tr(lang, "IDs missing from the selected group", "Numerów nie ma w wybranej grupie")} · {missingIds.join(", ")}
      </p>}
      <p className="text-sm text-muted-foreground">{tr(lang,
        "Optical potential at maximum elevation uses satellite sunlight and a Sun elevation below −6°. Weather, brightness and local obstructions can change visibility.",
        "Ocena w maksimum elewacji uwzględnia oświetlenie satelity i Słońce poniżej −6°. Pogoda, jasność i przeszkody wpływają na widoczność.")}</p>
      {days.length > 0 && <div className="flex flex-wrap items-center gap-2" role="group"
        aria-label={tr(lang, "Observation days (UTC)", "Dni obserwacji (UTC)")}>
        {[["", tr(lang, "All dates", "Wszystkie daty")], ...days.map(date => [date, date])].map(([date, label]) =>
          <button key={date} type="button" aria-pressed={calendarDay === date}
            className="rounded-md border border-border px-3 py-2 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            onClick={() => { setCalendarDay(date); setSelected(null); }}>{label}</button>)}
      </div>}
      {!screening ? <p role="status">{calculation?.request === request
        ? tr(lang, "Could not calculate predictions.", "Nie udało się obliczyć prognoz.")
        : tr(lang, "Calculating predictions…", "Obliczanie prognoz…")}</p>
        : !screening.usable ? <p role="status">{tr(lang, "Choose a valid window within seven days of an orbital epoch.", "Wybierz poprawny przedział w granicach siedmiu dni od epoki orbity.")}</p>
        : passes?.length === 0 ? <p role="status">{tr(lang, "No passes reach this elevation in the selected window.", "W tym okresie żaden przelot nie osiąga wybranej elewacji.")}</p>
        : <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{visiblePasses?.map(pass => {
          const passKey = pass.object.noradId + ":" + pass.rise;
          return <li key={passKey}>
          <Card className={panelClass}>
            <button className={linkClass} onClick={() => setSelected({ id: pass.object.noradId, peak: pass.peak })}>{formatUtc(pass.peak)}</button>
            {request?.ids.length !== 1 && <p className="text-sm">{pass.object.name} · NORAD {pass.object.noradId} · {formatUtc(pass.object.epochUtc)}</p>}
            <p className="text-sm">{tr(lang, "Rise", "Początek")} {formatUtc(pass.rise)}<br />{tr(lang, "Set", "Koniec")} {formatUtc(pass.set)}</p>
            <p className="text-sm">{pass.elevation.toFixed(1)}° · {pass.azimuth.toFixed(1)}° az · {pass.range.toFixed(0)} km · {((pass.set - pass.rise) / 60000).toFixed(1)} min</p>
            <p className="text-xs text-muted-foreground">{pass.visible ? tr(lang, "Optical potential", "Możliwa widoczność") :
              tr(lang, "Daylight or shadow at peak", "Dzień lub cień w maksimum")}
              {pass.clipped && " · " + tr(lang, "Partial window", "Fragment przelotu")}</p>
            {!pass.clipped && pass.rise > Date.now() && request && <Button size="sm" variant="outline"
              disabled={scheduled.includes(passKey)} onClick={() => {
                addPassReminder({ objectId: pass.object.noradId, group: request.group, name: pass.object.name, rise: pass.rise });
                setScheduled(values => [...values, passKey]);
              }}>{scheduled.includes(passKey) ? tr(lang, "Reminder set", "Ustawiono przypomnienie") :
                tr(lang, "Set in-app reminder", "Ustaw przypomnienie")}</Button>}
          </Card>
        </li>;
        })}</ol>}
      {selectedObject && selected && <>
        <OrbitPreview lang={lang} objects={[selectedObject]} initialTime={selected.peak} />
        <GroundTrackMap lang={lang} object={selectedObject} time={selected.peak} />
      </>}
    </>}
  </div>;
}

export function Conjunctions({ lang }: { lang: Language }) {
  const [first, setFirst] = useState("25544");
  const [second, setSecond] = useState("");
  const [groupA, setGroupA] = useState("stations");
  const [groupB, setGroupB] = useState("active");
  const [start, setStart] = useState(() => utcInput(Date.now()));
  const [hours, setHours] = useState("12");
  const [threshold, setThreshold] = useState("10");
  const [request, setRequest] = useState<{ a: number; b: number; groupA: string; groupB: string; start: number; end: number; threshold: number }>();
  const load = useLoad(request, () => request ? Promise.all([
    getSatellite(request.a, request.groupA), getSatellite(request.b, request.groupB),
  ]) : Promise.resolve(null));
  const data = load.data;
  const result = data && request ? screenConjunction(data[0].data, data[1].data, request.start, request.end) : null;
  return <div className="space-y-5">
    <PageTitle title={tr(lang, "Educational conjunction screening", "Edukacyjne wyszukiwanie koniunkcji")}
      description={tr(lang, "Compare two SGP4 trajectories. This estimates geometric proximity for exploration. Operational decisions require verified conjunction data and uncertainties.",
        "Porównaj dwie trajektorie SGP4 i oszacuj geometryczną bliskość. Decyzje operacyjne wymagają zweryfikowanych danych i oszacowania niepewności.")} />
    <form className="grid gap-3 rounded-xl border border-border bg-black/65 p-4 sm:grid-cols-2 lg:grid-cols-4"
      onSubmit={event => {
        event.preventDefault();
        const begin = Date.parse(start + "Z");
        setRequest({ a: Number(first), b: Number(second), groupA, groupB, start: begin,
          end: begin + Number(hours) * 3600000, threshold: Number(threshold) });
      }}>
      <label className="grid gap-1 text-sm">{tr(lang, "First NORAD ID", "Pierwszy numer NORAD")}
        <input type="number" min={1} max={999999999} required className={inputClass} value={first} onChange={event => setFirst(event.target.value)} /></label>
      <GroupSelect lang={lang} value={groupA} onChange={setGroupA} />
      <label className="grid gap-1 text-sm">{tr(lang, "Second NORAD ID", "Drugi numer NORAD")}
        <input type="number" min={1} max={999999999} required className={inputClass} value={second} onChange={event => setSecond(event.target.value)} /></label>
      <GroupSelect lang={lang} value={groupB} onChange={setGroupB} />
      <label className="grid gap-1 text-sm">{tr(lang, "Start (UTC)", "Początek (UTC)")}<input type="datetime-local" required className={inputClass} value={start} onChange={event => setStart(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">{tr(lang, "Window (hours)", "Przedział (godziny)")}<input type="number" min={1} max={24} required className={inputClass} value={hours} onChange={event => setHours(event.target.value)} /></label>
      <label className="grid gap-1 text-sm">{tr(lang, "Threshold (km)", "Próg (km)")}<input type="number" min={0.1} max={10000} step="any" required className={inputClass} value={threshold} onChange={event => setThreshold(event.target.value)} /></label>
      <Button className="self-end" type="submit">{tr(lang, "Compare", "Porównaj")}</Button>
    </form>
    {request && !data && <LoadState lang={lang} {...load} />}
    {data && request && <Card className={panelClass}>
      {data.map((item, index) => <div key={index}>
        <p>{item.data.name} · {formatUtc(item.data.epochUtc)}</p><SourceLine source={item} lang={lang} name="CelesTrak GP" />
      </div>)}
      {result ? <>
        <p>{result.separation <= request.threshold ? tr(lang, "Within selected threshold", "W granicach wybranego progu") :
          tr(lang, "Above selected threshold", "Powyżej wybranego progu")}</p>
        <p>{formatUtc(result.time)} · {result.separation.toFixed(2)} km · {result.relativeSpeed.toFixed(3)} km/s</p>
      </> : <p>{tr(lang, "Use distinct objects and a window within seven days of both epochs.",
        "Wybierz różne obiekty i przedział w granicach siedmiu dni od obu epok.")}</p>}
      <p className="text-sm text-muted-foreground">{tr(lang, "30-second sampling with local refinement. Short minima may be missed. The inputs carry no covariance.",
        "Próbkowanie co 30 sekund i lokalne doprecyzowanie. Krótkie minima mogą zostać pominięte. Dane wejściowe nie zawierają kowariancji.")}</p>
    </Card>}
    {data && result && <OrbitPreview lang={lang} objects={data.map(item => item.data)} initialTime={result.time} />}
  </div>;
}
