import { lazy, Suspense, useMemo } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Language } from "../lib/i18n";
import { getDashboardData } from "../services/nearEarthApi";
import { Card } from "../components/ui/card";
import { getCatalog, getSatellite, satelliteLink } from "./satellite-api";
import { OrbitPreview } from "./orbit-preview";
import { dayMs, makeOrbit, predictPasses, stateAt } from "./orbits";
import { numeric, weather, type ScaleProduct } from "./space-weather";
import { formatUtc, linkClass, LoadState, PageTitle, panelClass, SourceLine, tr, useLoad } from "./shared";

const SolarSystem = lazy(() => import("../components/orbital-visualization").then(module => ({ default: module.OrbitalVisualization })));
type NumericProduct = Record<string, string | number | boolean | null>[];

export function MissionOverview({ lang, watched }: { lang: Language; watched: number }) {
  const [params, setParams] = useSearchParams();
  const earth = params.get("view") === "earth";
  const nasa = useLoad("mission-nasa", () => getDashboardData());
  const catalog = useLoad("mission-catalog", () => getCatalog("size=25"));
  const iss = useLoad("mission-iss", () => getSatellite(25544));
  const scales = useLoad("mission-scales", () => weather<ScaleProduct>("scales"));
  const kp = useLoad("mission-kp", () => weather<NumericProduct>("kp"));
  const wind = useLoad("mission-wind", () => weather<NumericProduct>("wind"));
  const aurora = useLoad("mission-aurora", () => weather<{ "Forecast Time": string }>("aurora", true));
  const bulletin = useLoad("mission-bulletins", () => weather<Array<{ issue_datetime: string; product_id: string }>>("warnings"));
  const flybys = (nasa.data?.objects ?? []).filter(item => (item.closeApproachEpochMs ?? 0) >= Date.now())
    .sort((a, b) => (a.closeApproachEpochMs ?? 0) - (b.closeApproachEpochMs ?? 0));
  const closest = flybys.reduce<(typeof flybys)[number] | null>((best, item) =>
    item.missDistanceLunar > 0 && (!best || item.missDistanceLunar < best.missDistanceLunar) ? item : best, null);
  const hazardous = new Set(flybys.filter(item => item.isPotentiallyHazardous).map(item => item.id)).size;
  const currentScales = scales.data?.data["0"];
  const kpRow = kp.data?.data.slice().reverse().find(row => numeric(row.Kp) !== null);
  const windRow = wind.data?.data.find(row => row.active === true && row.overall_quality === 0 && numeric(row.proton_speed) !== null);
  const issPosition = iss.data ? stateAt(makeOrbit(iss.data.data), Date.now()) : null;
  const nextPass = useMemo(() => {
    if (!iss.data) return null;
    const now = Date.now();
    return predictPasses(iss.data.data, 52.2297, 21.0122, 10, now, now + dayMs)?.find(pass => !pass.clipped);
  }, [iss.data]);
  const newest = bulletin.data?.data[0];
  return <div className="space-y-6">
    <PageTitle title={tr(lang, "Mission overview", "Przegląd misji")}
      description={tr(lang, "Near-Earth flybys, active orbital objects and space weather in one view.",
        "Przeloty obiektów bliskich Ziemi, aktywne obiekty orbitalne i pogoda kosmiczna w jednym widoku.")} />
    <Card className={panelClass}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-semibold">{tr(lang, "Orbital visualization", "Wizualizacja orbit")}</h2>
        <Link className={linkClass + " text-sm"} to="/watchlist">{tr(lang, "Watched objects", "Obserwowane obiekty")} · {watched}</Link>
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label={tr(lang, "Orbital view", "Widok orbit")}>
        {[["solar", tr(lang, "Solar System", "Układ Słoneczny")], ["earth", tr(lang, "Earth orbit", "Orbity Ziemi")]].map(([id, label]) =>
          <button key={id} className="rounded-md border border-border px-3 py-2 text-sm aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            aria-pressed={earth === (id === "earth")} onClick={() => setParams(id === "earth" ? { view: "earth" } : {})}>{label}</button>)}
      </div>
      {earth ? catalog.data ? <OrbitPreview lang={lang} objects={catalog.data.items} /> : <LoadState lang={lang} {...catalog} />
        : <Suspense fallback={<LoadState lang={lang} />}><SolarSystem lang={lang} apiAsteroids={nasa.data?.objects ?? []} /></Suspense>}
    </Card>
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className={panelClass}>
        <h2 className="font-semibold"><Link className={linkClass} to="/asteroids">{tr(lang, "Asteroid monitoring", "Monitoring asteroid")}</Link></h2>
        {nasa.data ? <>
          <p className="text-2xl">{flybys.length} {tr(lang, "upcoming flybys", "nadchodzących przelotów")}</p>
          <p className="text-sm text-muted-foreground">{nasa.data.startDate} – {nasa.data.endDate} UTC · {hazardous} PHA</p>
          {closest && <p className="text-sm">{tr(lang, "Closest", "Najbliższa")} <Link className={linkClass}
            to={`/asteroids/object/${encodeURIComponent(closest.id)}`}>{closest.name}</Link> · {closest.missDistanceLunar.toFixed(2)} LD</p>}
          <ol className="space-y-1 text-sm">{flybys.slice(0, 5).map(item => <li key={item.id + item.closeApproachDateFull}>
            <Link className={linkClass} to={`/asteroids/object/${encodeURIComponent(item.id)}`}>{item.name}</Link>
            <span className="ml-2 text-muted-foreground">{item.closeApproachEpochMs && formatUtc(item.closeApproachEpochMs)}</span>
          </li>)}</ol>
          <SourceLine lang={lang} name="NASA NeoWs" source={{ sourceUrl: "https://api.nasa.gov/", status: "available", retrievedAtUtc: nasa.data.lastSyncedAtUtc }} />
        </> : <LoadState lang={lang} {...nasa} />}
      </Card>
      <Card className={panelClass}>
        <h2 className="font-semibold"><Link className={linkClass} to="/satellites">{tr(lang, "Satellite monitoring", "Monitoring satelitów")}</Link></h2>
        {catalog.data ? <>
          <p className="text-2xl">{catalog.data.total.toLocaleString(lang)} {tr(lang, "active group", "w grupie aktywnych")}</p>
          <p className="text-sm text-muted-foreground">{Object.entries(catalog.data.distribution).map(([regime, count]) => regime + " " + count).join(" · ")}</p>
          <SourceLine lang={lang} name="CelesTrak GP" source={catalog.data} />
        </> : <LoadState lang={lang} {...catalog} />}
        <p className="text-sm"><Link className={linkClass} to={satelliteLink(25544)}>ISS</Link>
          {issPosition && ` · ${issPosition.latitude.toFixed(1)}°, ${issPosition.longitude.toFixed(1)}° · ${issPosition.altitude.toFixed(0)} km (SGP4)`}</p>
        <Link className={linkClass + " text-sm"} to="/satellites/passes">{tr(lang, "Plan an observation", "Zaplanuj obserwację")}</Link>
        {nextPass && <p className="text-xs text-muted-foreground">{tr(lang, "Next ISS pass from Warsaw ≥ 10°", "Następny przelot ISS nad Warszawą ≥ 10°")}
          {" · "}{formatUtc(nextPass.rise)}</p>}
      </Card>
      <Card className={panelClass}>
        <h2 className="font-semibold"><Link className={linkClass} to="/space-weather">{tr(lang, "Space weather", "Pogoda kosmiczna")}</Link></h2>
        <p className="text-2xl font-mono">{(["R", "S", "G"] as const).map(key => key + (currentScales?.[key]?.Scale ?? "—")).join(" · ")}</p>
        {scales.data && <SourceLine lang={lang} name="NOAA SWPC" source={scales.data} />}
        {!scales.data && scales.error !== undefined && <p className="text-sm text-amber-300">
          {tr(lang, "NOAA scales unavailable", "Skale NOAA niedostępne")}</p>}
        <p className="text-sm">Kp {numeric(kpRow?.Kp) ?? "—"} · {tr(lang, "Solar wind", "Wiatr słoneczny")} {numeric(windRow?.proton_speed) ?? "—"} km/s</p>
        {aurora.data?.data["Forecast Time"] && <p className="text-sm"><Link className={linkClass} to="/space-weather/aurora">
          {tr(lang, "Aurora forecast", "Prognoza zorzy")}</Link> · {formatUtc(aurora.data.data["Forecast Time"])}</p>}
        <p className="text-sm"><Link className={linkClass} to="/alerts/space-weather">{tr(lang, "Official bulletins", "Oficjalne komunikaty")}</Link>
          {newest && " · " + newest.product_id + " · " + newest.issue_datetime + " UTC"}</p>
      </Card>
    </div>
  </div>;
}
