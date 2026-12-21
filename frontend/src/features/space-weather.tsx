import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import type { Language } from "../lib/i18n";
import { Card } from "../components/ui/card";
import { ObservationMap, makeAuroraGrid, readObservationLocation } from "./observation-location";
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
  const [page, setPage] = useState(1);
  if (!load.data) return <LoadState lang={lang} {...load} />;
  const now = Date.now();
  const rows = load.data.data.map(row => {
    const message = String(row.message ?? "");
    const period = message.match(/Valid (?:To|Until):\s*(\d{4} [A-Za-z]{3} \d{1,2}) (\d{2})(\d{2}) UTC/i);
    const expires = period ? Date.parse(period[1] + " " + period[2] + ":" + period[3] + " UTC") : NaN;
    const headline = message.match(/^(?:(?:EXTENDED |CONTINUED )?WARNING|ALERT|WATCH|SUMMARY|ADVISORY):\s*(.+)$/im);
    const type = headline?.[0].split(":")[0] ?? "Information";
    const title = headline?.[1] ?? String(row.product_id ?? "NOAA SWPC");
    return { row, expires, type, title, message };
  }).filter(({ expires }) => !onlyActive || expires > now)
    .sort((a, b) => timeOf(b.row.issue_datetime) - timeOf(a.row.issue_datetime));
  const pages = Math.max(1, Math.ceil(rows.length / 10));
  const currentPage = Math.min(page, pages);
  return <Card className={panelClass}>
    <h2 className="text-lg font-semibold">{tr(lang, "Recent official bulletins", "Ostatnie oficjalne komunikaty")}</h2>
    <label className="text-sm text-muted-foreground"><input type="checkbox" checked={onlyActive}
      onChange={event => { setOnlyActive(event.target.checked); setPage(1); }} /> {tr(lang, "Only bulletins with a current published validity end", "Tylko komunikaty z aktualnym opublikowanym terminem ważności")}</label>
    {!rows.length && <p className="solar-empty">{tr(lang, "No matching bulletins.", "Brak pasujących komunikatów.")}</p>}
    {rows.slice((currentPage - 1) * 10, currentPage * 10).map(({ row, expires, type, title, message }, index) => <details key={String(row.product_id) + String(row.issue_datetime) + index} className="notification-row block">
      <summary className="cursor-pointer"><span className="explorer-pill text-cyan-300">{type}</span> <span className="font-semibold">{title}</span>
        <p className="mt-2 text-xs text-muted-foreground">NOAA SWPC · {row.product_id} · {formatUtc(timeOf(row.issue_datetime))}</p>
        {Number.isFinite(expires) && <span className="text-xs text-muted-foreground">{tr(lang, "Valid until", "Ważny do")} {formatUtc(expires)}</span>}
      </summary>
      <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">{message}</p>
      <a className={linkClass} href="https://www.spaceweather.gov/products/alerts-watches-and-warnings" target="_blank" rel="noreferrer">{tr(lang, "Official NOAA source", "Oficjalne źródło NOAA")}</a>
    </details>)}
    {pages > 1 && <div className="flex items-center justify-end gap-3"><button className="lab-view-button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>←</button><span>{currentPage}/{pages}</span><button className="lab-view-button" disabled={currentPage === pages} onClick={() => setPage(currentPage + 1)}>→</button></div>}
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

function AuroraMap({lang}:{lang:Language}) {
  const load=useWeather<Aurora>("aurora");
  const [location,setLocation]=useState(readObservationLocation);
  const product=load.data?.data;
  const grid=useMemo(()=>product&&Array.isArray(product.coordinates)?makeAuroraGrid(product.coordinates):undefined,[product]);
  if(!load.data||!product)return <LoadState lang={lang} {...load}/>;
  return <Card className={panelClass}>
    <h2 className="font-semibold">{tr(lang,"OVATION aurora forecast","Prognoza zorzy OVATION")}</h2>
    <ObservationMap lang={lang} location={location} onChange={setLocation} aurora={grid} forecastTime={parseUtc(product["Forecast Time"])}/>
    <p className="text-sm">{tr(lang,"Observation","Obserwacja")} {product["Observation Time"]} · {tr(lang,"Forecast","Prognoza")} {product["Forecast Time"]}</p>
    <ProductState lang={lang} source={load.data}/>
  </Card>;
}

export function SpaceWeatherPage({ lang, view }: { lang: Language; view: string }) {
  const overview = view === "overview";
  const geo = view === "geomagnetic";
  return <div className="space-y-5">
    <PageTitle title={geo ? tr(lang,"Geomagnetic activity","Aktywność geomagnetyczna") : view==="aurora" ? tr(lang,"Aurora forecast","Prognoza zorzy") : tr(lang, "Space weather", "Pogoda kosmiczna")}
      description={tr(lang, "NOAA observations and forecasts alongside NASA’s solar event catalog.",
        "Obserwacje i prognozy NOAA oraz katalog zdarzeń słonecznych NASA.")} />
    {(overview || geo) && <>
      <Scales lang={lang} />
      <div className="grid gap-4 lg:grid-cols-2"><KpChart lang={lang} /><KpChart lang={lang} forecast /></div>
    </>}
    {geo && <KpArchive lang={lang} />}
    {overview && <>
      <SolarWind lang={lang} product="wind" compact={overview} />
      <div className="grid gap-4 lg:grid-cols-3">
        <SolarEvents lang={lang} product="flares" /><SolarEvents lang={lang} product="cmes" /><SolarEvents lang={lang} product="particles" />
      </div>
    </>}
    {(overview || view === "aurora") && <AuroraMap lang={lang} />}
    {(overview || geo) && <WeatherWarnings lang={lang} />}
  </div>;
}
