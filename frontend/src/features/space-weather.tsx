import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { Language } from "../lib/i18n";
import { Card } from "../components/ui/card";
import earthMap from "../assets/2k_earth_daymap.jpg";
import { Series } from "./series";
import { downloadJson, formatUtc, inputClass, linkClass, LoadState, monitoringApi, PageTitle, panelClass,
  parseUtc, SourceLine, tr, useLoad, type Snapshot } from "./shared";

type Scalar = string | number | boolean | null;
type Row = Record<string, Scalar>;
type Scale = { Scale: string | number | null; MinorProb?: string; MajorProb?: string; Prob?: string };
type ScaleDay = { DateStamp: string; TimeStamp: string; R: Scale; S: Scale; G: Scale };
export type ScaleProduct = Record<string, ScaleDay>;
type Aurora = { "Observation Time": string; "Forecast Time": string; coordinates: [number, number, number][] };

export function weather<T>(product: string, summary = false) {
  return monitoringApi<Snapshot<T>>("space-weather/" + product + (summary ? "?summary=true" : ""));
}

function useWeather<T>(product: string) { return useLoad(product, () => weather<T>(product)); }
export function numeric(value: Scalar | undefined) {
  if (value === null || value === undefined || typeof value === "boolean" || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}
function timeOf(value: Scalar | undefined) {
  return typeof value === "string" ? parseUtc(value) : NaN;
}
function timeseries(rows: Row[], field: string, filter?: (row: Row) => boolean) {
  return rows.filter(row => !filter || filter(row))
    .map(row => ({ time: timeOf(row.time_tag), value: numeric(row[field]) }))
    .filter(row => Number.isFinite(row.time))
    .sort((a, b) => a.time - b.time)
    .map(row => ({ ...row, label: formatUtc(row.time).slice(5, 16) }));
}

function ProductState({ lang, source }: { lang: Language; source: Snapshot<unknown> }) {
  return <SourceLine lang={lang} source={source} name={source.sourceUrl.includes("/DONKI-API/") ? "NASA DONKI" : "NOAA SWPC"} />;
}

function Scales({ lang }: { lang: Language }) {
  const load = useWeather<ScaleProduct>("scales");
  if (!load.data) return <LoadState lang={lang} {...load} />;
  const source = load.data;
  const scales = [
    ["R", tr(lang, "Radio blackouts", "Zakłócenia radiowe")],
    ["S", tr(lang, "Solar radiation storms", "Burze radiacyjne")],
    ["G", tr(lang, "Geomagnetic storms", "Burze geomagnetyczne")],
  ] as const;
  const current = source.data["0"];
  return <Card className={panelClass}>
    <h2 className="text-lg font-semibold">{tr(lang, "NOAA scales · latest observed", "Skale NOAA · najnowsze obserwacje")}</h2>
    {current && <p className="text-xs text-muted-foreground">{current.DateStamp} {current.TimeStamp} UTC</p>}
    <div className="grid gap-3 sm:grid-cols-3">{scales.map(([key, label]) => <div key={key} className="rounded-lg border border-border p-3">
      <p className="font-mono text-2xl text-cyan-300">{current?.[key]?.Scale == null ? "—" : key + current[key].Scale}</p>
      <p className="text-sm text-muted-foreground">{label}</p>
    </div>)}</div>
    <div className="overflow-x-auto"><table className="w-full whitespace-nowrap text-left text-sm">
      <thead><tr>{[tr(lang, "Forecast (UTC)", "Prognoza (UTC)"), "R1–R2 / R3–R5", "S1+", "G"].map(label =>
        <th scope="col" key={label} className="p-2">{label}</th>)}</tr></thead>
      <tbody>{["1", "2", "3"].map(key => {
        const day = source.data[key];
        return day && <tr key={key} className="border-t border-border"><td className="p-2">{day.DateStamp}</td>
          <td className="p-2">{day.R?.MinorProb ?? "—"}% / {day.R?.MajorProb ?? "—"}%</td>
          <td className="p-2">{day.S?.Prob ?? "—"}%</td>
          <td className="p-2">{day.G?.Scale == null ? "—" : "G" + day.G.Scale}</td></tr>;
      })}</tbody>
    </table></div>
    <p className="text-xs text-muted-foreground">{tr(lang, "0 quiet · 1 minor · 2 moderate · 3 strong · 4 severe · 5 extreme",
      "0 spokojnie · 1 mała · 2 umiarkowana · 3 silna · 4 bardzo silna · 5 ekstremalna")}</p>
    <a className={linkClass + " text-sm"} href="https://www.swpc.noaa.gov/noaa-scales-explanation" target="_blank" rel="noreferrer">
      {tr(lang, "NOAA scale effects by level", "Skutki wg poziomów NOAA")}</a>
    <ProductState lang={lang} source={source} />
  </Card>;
}

function KpChart({ lang, forecast = false }: { lang: Language; forecast?: boolean }) {
  const load = useWeather<Row[]>(forecast ? "kp-forecast" : "kp");
  if (!load.data) return <LoadState lang={lang} {...load} />;
  const rows = timeseries(load.data.data, forecast ? "kp" : "Kp", forecast ? row => row.observed === "predicted" : undefined);
  const latest = rows.filter(row => row.value !== null).at(-1);
  const storms = rows.filter(row => (row.value ?? -1) >= 5).length;
  return <div className="space-y-2">
    <Series title={forecast ? tr(lang, "Forecast planetary Kp (UTC)", "Prognozowany planetarny Kp (UTC)") :
      tr(lang, "Recent planetary Kp estimate (UTC)", "Ostatnie szacunki planetarnego Kp (UTC)")} rows={rows} />
    {latest && !forecast && <p className="text-sm text-muted-foreground">
      Kp {latest.value} · {formatUtc(latest.time)} · {tr(lang, "Intervals with Kp ≥ 5", "Przedziały z Kp ≥ 5")} {storms}</p>}
    {!latest && <p role="status">{tr(lang, "No values in this product.", "Brak wartości w tym produkcie.")}</p>}
    <ProductState lang={lang} source={load.data} />
    <button className={linkClass + " text-xs"} onClick={() => downloadJson("nearearth-kp.json", load.data)}>
      {tr(lang, "Export JSON", "Eksportuj JSON")}</button>
  </div>;
}

function KpArchive({ lang }: { lang: Language }) {
  const load = useWeather<Row[]>("kp-archive");
  const [days, setDays] = useState(90);
  if (!load.data) return <LoadState lang={lang} {...load} />;
  const source = load.data;
  const samples = timeseries(source.data, "Kp").flatMap(row => row.value === null ? [] : [{ ...row, value: row.value }]);
  const last = samples.at(-1);
  const first = samples[0];
  const dayMs = 86_400_000;
  const endDay = last ? Math.floor(last.time / dayMs) : 0;
  const startDay = first ? Math.max(Math.floor(first.time / dayMs), endDay - days + 1) : endDay;
  const filtered = samples.filter(row => row.time >= startDay * dayMs);
  const peakByDay = new Map<number, number>();
  for (const sample of filtered) {
    const day = Math.floor(sample.time / dayMs);
    peakByDay.set(day, Math.max(peakByDay.get(day) ?? 0, sample.value));
  }
  const daily = Array.from({ length: endDay - startDay + 1 }, (_, i) => {
    const time = (startDay + i) * dayMs;
    return { time, label: new Date(time).toISOString().slice(0, 10), value: peakByDay.get(startDay + i) ?? null };
  });
  return <section className="space-y-3">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <h2 className="text-lg font-semibold">{tr(lang, "Definitive Kp archive", "Archiwum ostatecznych wartości Kp")}</h2>
      <label className="grid gap-1 text-sm">{tr(lang, "Days through latest archived date", "Dni do ostatniej daty w archiwum")}
        <select className={inputClass} value={days} onChange={event => setDays(Number(event.target.value))}>
          {[30, 90, 365].map(option => <option key={option} value={option}>{option}</option>)}
        </select>
      </label>
    </div>
    {last ? <>
      <Series title={tr(lang, "Daily maximum of available Kp values (UTC)", "Dobowe maksimum dostępnych wartości Kp (UTC)")} rows={daily} />
      <p className="text-sm text-muted-foreground">
        {daily[0].label} – {daily.at(-1)?.label} UTC · {filtered.filter(row => row.value >= 5).length} / {filtered.length}{" "}
        {tr(lang, "three-hour intervals at Kp ≥ 5", "przedziałów trzygodzinnych z Kp ≥ 5")}
      </p>
      <button className={linkClass + " text-xs"} onClick={() => downloadJson("nearearth-gfz-kp.json", {
        ...source, provider: "GFZ Helmholtz Centre for Geosciences", license: "CC BY 4.0",
        data: filtered.map(sample => ({ timeTagUtc: new Date(sample.time).toISOString(), kp: sample.value })),
      })}>{tr(lang, "Export three-hour samples", "Eksportuj próbki trzygodzinne")}</button>
    </> : <p role="status">{tr(lang, "No definitive observations in this product.", "Brak ostatecznych obserwacji w tym produkcie.")}</p>}
    <SourceLine lang={lang} source={source} name="GFZ Helmholtz Centre for Geosciences · CC BY 4.0" />
    <p className="text-xs text-muted-foreground">{tr(lang, "GFZ publishes definitive values monthly.",
      "GFZ publikuje ostateczne wartości co miesiąc.")}</p>
  </section>;
}

const solarFields = {
  wind: [["proton_speed", "Speed", "Prędkość", "km/s"], ["proton_density", "Proton density", "Gęstość protonów", "cm⁻³"],
    ["proton_temperature", "Temperature", "Temperatura", "K"]],
  magnetic: [["bt", "Magnetic field strength", "Natężenie pola magnetycznego", "nT"],
    ["bz_gsm", "Bz (GSM)", "Bz (GSM)", "nT"]],
} as const;

function SolarWind({ lang, product, compact = false }: { lang: Language; product: keyof typeof solarFields; compact?: boolean }) {
  const load = useWeather<Row[]>(product);
  if (!load.data) return <LoadState lang={lang} {...load} />;
  const source = load.data;
  return <div className="space-y-3">
    <div className="grid gap-3 sm:grid-cols-2">{solarFields[product].slice(0, compact ? 1 : undefined).map(([field, en, pl, unit]) => {
      const rows = timeseries(source.data, field, row => row.active === true && row.overall_quality === 0).slice(-180);
      const latest = rows.filter(row => row.value !== null).at(-1);
      return <div key={field}>
        <Series title={tr(lang, en, pl) + " (UTC)"} unit={unit} rows={rows} />
        <p className="mt-1 text-xs text-muted-foreground">{latest ? `${latest.value} ${unit} · ${formatUtc(latest.time)}`
          : tr(lang, "No usable observations", "Brak dostępnych obserwacji")}</p>
      </div>;
    })}</div>
    <ProductState lang={lang} source={source} />
  </div>;
}

export function WeatherWarnings({ lang }: { lang: Language }) {
  const load = useWeather<Row[]>("warnings");
  const [onlyActive, setOnlyActive] = useState(false);
  if (!load.data) return <LoadState lang={lang} {...load} />;
  const currentTime = Date.now();
  const rows = load.data.data.map(row => {
    const period = String(row.message ?? "").match(/Valid (?:To|Until):\s*(\d{4} [A-Za-z]{3} \d{1,2}) (\d{2})(\d{2}) UTC/i);
    const expires = period ? Date.parse(period[1] + " " + period[2] + ":" + period[3] + " UTC") : NaN;
    return { row, expires };
  }).filter(({ expires }) => !onlyActive || expires > currentTime)
    .sort((a, b) => timeOf(b.row.issue_datetime) - timeOf(a.row.issue_datetime)).slice(0, 12);
  return <Card className={panelClass}>
    <h2 className="text-lg font-semibold">{tr(lang, "Recent official bulletins", "Ostatnie oficjalne komunikaty")}</h2>
    <label className="text-sm text-muted-foreground"><input type="checkbox" checked={onlyActive}
      onChange={event => setOnlyActive(event.target.checked)} /> {tr(lang, "Only bulletins with a current published validity end",
        "Tylko komunikaty z aktualnym opublikowanym terminem ważności")}</label>
    {!rows.length && <p>{tr(lang, "No bulletins returned.", "Brak komunikatów.")}</p>}
    {rows.map(({ row, expires }, index) => <details key={index} className="rounded-md border border-border p-2 text-sm">
      <summary className="cursor-pointer">{row.product_id} · {String(row.issue_datetime)} UTC
        {expires > currentTime && <span className="ml-2 text-amber-300">{tr(lang, "Valid until", "Ważny do")} {formatUtc(expires)}</span>}
      </summary>
      <p className="mt-2 whitespace-pre-wrap break-words text-muted-foreground">{row.message}</p>
    </details>)}
    <ProductState lang={lang} source={load.data} />
  </Card>;
}

export function weatherEventTime(row: Row) {
  return timeOf(row.beginTime ?? row.startTime ?? row.eventTime ?? row.peakTime ?? row.modelCompletionTime);
}
export function weatherEventId(row: Row) {
  return row.flrID ?? row.activityID ?? row.sepID ?? row.simulationID ?? "";
}

function SolarEvents({ lang, product }: { lang: Language; product: "flares" | "cmes" | "particles" | "arrivals" }) {
  const [params] = useSearchParams();
  const load = useWeather<Row[]>(product);
  if (!load.data) return <LoadState lang={lang} {...load} />;
  const name = {
    flares: tr(lang, "Solar flares", "Rozbłyski słoneczne"), cmes: tr(lang, "Coronal mass ejections", "Koronalne wyrzuty masy"),
    particles: tr(lang, "Solar energetic particle events", "Zdarzenia wysokoenergetycznych cząstek słonecznych"),
    arrivals: tr(lang, "Modeled Earth shock arrivals", "Modelowane dotarcie fali do Ziemi")
  }[product];
  const rows = load.data.data.filter(row => Number.isFinite(weatherEventTime(row)) &&
    (product !== "arrivals" || ((row.isEarthGB === true || row.isEarthMinorImpact === true) &&
      Number.isFinite(timeOf(row.estimatedShockArrivalTime))))).sort((a, b) => weatherEventTime(b) - weatherEventTime(a));
  const selected = params.get("product") === product ? params.get("event") : null;
  const displayed = selected ? rows.filter(row => weatherEventId(row) === selected) : rows.slice(0, 25);
  return <Card className={panelClass}>
    <h2 className="text-lg font-semibold">{name}</h2>
    {displayed.length ? <ol className="grid gap-2 text-sm">{displayed.map((row, index) =>
      <li key={String(weatherEventId(row)) + index} className="border-b border-border pb-2">
        <time>{formatUtc(weatherEventTime(row))}</time> <span className="ml-2 text-cyan-300">{row.classType}</span>
        <span className="ml-2 break-all text-xs text-muted-foreground">{weatherEventId(row)}</span>
        {product === "arrivals" && <p className="mt-1 text-xs text-muted-foreground">
          {tr(lang, "Modeled arrival", "Modelowane dotarcie")} · {formatUtc(timeOf(row.estimatedShockArrivalTime))}
        </p>}
        {typeof row.link === "string" && row.link.startsWith("https://ccmc.gsfc.nasa.gov/DONKI/view/") &&
          <a className={linkClass + " ml-2 text-xs"} href={row.link} target="_blank" rel="noreferrer">DONKI</a>}
      </li>)}</ol> : <p>{tr(lang, "No events returned for the source window.", "Brak zdarzeń w przedziale źródłowym.")}</p>}
    <ProductState lang={lang} source={load.data} />
    {product === "flares" && !selected && <Series title={tr(lang, "Flare classes in the retrieved window", "Klasy rozbłysków w pobranym okresie")} bars
      rows={["A", "B", "C", "M", "X"].map(label => ({ label,
        value: rows.filter(row => typeof row.classType === "string" && row.classType.startsWith(label)).length }))} />}
  </Card>;
}

function AuroraMap({ lang }: { lang: Language }) {
  const load = useWeather<Aurora>("aurora");
  const canvas = useRef<HTMLCanvasElement>(null);
  const [hemisphere, setHemisphere] = useState("global");
  const [site, setSite] = useState<{ lat: number; lon: number } | null>(null);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    const product = load.data?.data;
    if (!context || !Array.isArray(product?.coordinates)) return;
    context.clearRect(0, 0, 360, 180);
    for (const [lon, lat, intensity] of product.coordinates) {
      if (intensity <= 0 || intensity > 100 || lat < -90 || lat > 90 ||
        (hemisphere === "north" && lat < 0) || (hemisphere === "south" && lat > 0)) continue;
      context.fillStyle = `rgba(69, 255, 152, ${Math.min(0.92, Math.sqrt(intensity / 100))})`;
      context.fillRect(((lon + 180) % 360 + 360) % 360, Math.min(179, 90 - lat), 1, 1);
    }
  }, [load.data, hemisphere]);
  if (!load.data) return <LoadState lang={lang} {...load} />;
  const product = load.data.data;
  const sitePoint = site && product.coordinates?.find(([lon, lat]) => lat === Math.round(site.lat)
    && ((lon + 360) % 360) === ((Math.round(site.lon) + 360) % 360));
  return <Card className={panelClass}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">{tr(lang, "OVATION aurora forecast", "Prognoza zorzy OVATION")}</h2>
      <select className={inputClass} value={hemisphere} onChange={event => setHemisphere(event.target.value)}
        aria-label={tr(lang, "Hemisphere", "Półkula")}>
        <option value="global">{tr(lang, "Both hemispheres", "Obie półkule")}</option>
        <option value="north">{tr(lang, "Northern hemisphere", "Półkula północna")}</option>
        <option value="south">{tr(lang, "Southern hemisphere", "Półkula południowa")}</option>
      </select>
    </div>
    <div className="relative mx-auto aspect-[2/1] max-w-4xl overflow-hidden rounded-md border border-border">
      <img src={earthMap} alt="" className="absolute inset-0 h-full w-full opacity-55" />
      <canvas ref={canvas} width={360} height={180} className="absolute inset-0 h-full w-full"
        aria-label={tr(lang, "Map of OVATION forecast intensity. Brighter green marks higher estimated intensity.",
          "Mapa intensywności OVATION. Jaśniejsza zieleń oznacza wyższą prognozowaną intensywność.")} role="img" />
      {site && <span className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-slate-900"
        style={{ left: (site.lon + 180) / 3.6 + "%", top: (90 - site.lat) / 1.8 + "%" }} aria-hidden="true" />}
    </div>
    <p className="text-sm">{tr(lang, "Observation", "Obserwacja")} {product["Observation Time"]} · {tr(lang, "Forecast", "Prognoza")} {product["Forecast Time"]}</p>
    <p className="text-sm text-muted-foreground">{tr(lang, "Brighter green indicates higher modeled auroral intensity. Visibility depends on darkness, cloud cover, local conditions and forecast uncertainty.",
      "Jaśniejsza zieleń oznacza większą modelowaną intensywność zorzy. Widoczność zależy od ciemności, zachmurzenia, warunków lokalnych i niepewności prognozy.")}</p>
    <details>
      <summary className={linkClass + " cursor-pointer text-sm"}>{tr(lang, "Check an observation location", "Sprawdź miejsce obserwacji")}</summary>
      <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const lat = Number(form.get("lat"));
        const lon = Number(form.get("lon"));
        if (Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) setSite({ lat, lon });
      }}>
        <label className="grid gap-1 text-sm">{tr(lang, "Latitude (°)", "Szerokość (°)")}
          <input className={inputClass} name="lat" type="number" min={-90} max={90} step="any" required /></label>
        <label className="grid gap-1 text-sm">{tr(lang, "Longitude (°)", "Długość (°)")}
          <input className={inputClass} name="lon" type="number" min={-180} max={180} step="any" required /></label>
        <button type="submit" className={inputClass + " hover:bg-secondary"}>{tr(lang, "Check grid cell", "Sprawdź punkt siatki")}</button>
      </form>
      {site && <p role="status" className="mt-2 text-sm">{site.lat}°, {site.lon}° · {sitePoint && sitePoint[2] >= 0
        ? tr(lang, "Nearest OVATION grid intensity", "Intensywność najbliższego punktu OVATION") + " " + sitePoint[2] + " / 100"
        : tr(lang, "No grid value at this location.", "Brak wartości siatki w tym miejscu.")}</p>}
    </details>
    <ProductState lang={lang} source={load.data} />
  </Card>;
}

export function SpaceWeatherPage({ lang, view }: { lang: Language; view: string }) {
  const overview = view === "overview";
  const geo = view === "geomagnetic";
  const solar = view === "solar";
  return <div className="space-y-5">
    <PageTitle title={tr(lang, "Space weather", "Pogoda kosmiczna")}
      description={tr(lang, "NOAA observations and forecasts alongside NASA’s solar event catalog.",
        "Obserwacje i prognozy NOAA oraz katalog zdarzeń słonecznych NASA.")} />
    {(overview || geo) && <>
      <Scales lang={lang} />
      <div className="grid gap-4 lg:grid-cols-2"><KpChart lang={lang} /><KpChart lang={lang} forecast /></div>
    </>}
    {geo && <KpArchive lang={lang} />}
    {(overview || solar) && <>
      <SolarWind lang={lang} product="wind" compact={overview} />
      {solar && <SolarWind lang={lang} product="magnetic" />}
      <div className="grid gap-4 lg:grid-cols-3">
        <SolarEvents lang={lang} product="flares" /><SolarEvents lang={lang} product="cmes" /><SolarEvents lang={lang} product="particles" />
      </div>
      {solar && <SolarEvents lang={lang} product="arrivals" />}
    </>}
    {(overview || view === "aurora") && <AuroraMap lang={lang} />}
    {(overview || geo) && <WeatherWarnings lang={lang} />}
  </div>;
}
