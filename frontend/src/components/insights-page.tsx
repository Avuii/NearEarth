import { useSearchParams } from "react-router-dom";
import { Button } from "./ui/button";
import { getDashboardRangeData } from "../services/nearEarthApi";
import type { Language } from "../lib/i18n";
import { Series } from "../features/series";
import { downloadJson, inputClass, LoadState, PageTitle, SourceLine, tr, useLoad } from "../features/shared";

function histogram(values: number[], thresholds: number[]) {
  values = values.filter(value => Number.isFinite(value) && value > 0);
  const counts = Array(thresholds.length + 1).fill(0) as number[];
  for (const value of values) {
    const index = thresholds.findIndex(upper => value < upper);
    counts[index < 0 ? thresholds.length : index]++;
  }
  return counts.map((value, index) => ({
    label: index === thresholds.length ? `≥${thresholds[index - 1]}` :
      index === 0 ? `<${thresholds[0]}` : `${thresholds[index - 1]}–<${thresholds[index]}`,
    value,
  }));
}

export function InsightsPage({ lang }: { lang: Language }) {
  const [params, setParams] = useSearchParams();
  const start = params.get("startDate") || new Date().toISOString().slice(0, 10);
  const days = Math.min(30, Math.max(1, Number(params.get("days")) || 7));
  const pha = params.get("pha") === "1";
  const load = useLoad(start + days, () => getDashboardRangeData(days, start));
  const data = load.data;
  const rows = data?.objects.filter(item => !pha || item.isPotentiallyHazardous) ?? [];
  return <div className="space-y-5">
    <PageTitle title={tr(lang, "Asteroid statistics", "Statystyki asteroid")}
      description={tr(lang, "Distributions derived from NASA NeoWs close-approach records in the selected UTC window.",
        "Rozkłady obliczone z danych NASA NeoWs o zbliżeniach w wybranym przedziale UTC.")} />
    <form className="flex flex-wrap items-end gap-3" key={params.toString()} onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      setParams({ startDate: String(form.get("startDate")), days: String(form.get("days")), pha: form.has("pha") ? "1" : "0" });
    }}>
      <label className="grid gap-1 text-sm">{tr(lang, "Start date (UTC)", "Data początkowa (UTC)")}
        <input className={inputClass} type="date" name="startDate" defaultValue={start} required /></label>
      <label className="grid gap-1 text-sm">{tr(lang, "Days", "Dni")}
        <input className={inputClass} type="number" name="days" min={1} max={30} defaultValue={days} required /></label>
      <label className="py-2 text-sm"><input type="checkbox" name="pha" defaultChecked={pha} /> PHA</label>
      <Button type="submit" variant="outline">{tr(lang, "Apply", "Zastosuj")}</Button>
    </form>
    {!data ? <LoadState lang={lang} {...load} /> : <>
      <SourceLine lang={lang} name="NASA NeoWs" source={{ sourceUrl: "https://api.nasa.gov/", status: "available", retrievedAtUtc: data.lastSyncedAtUtc }} />
      <p className="text-sm text-muted-foreground">{data.startDate} – {data.endDate} UTC · {rows.length} {tr(lang, "records", "rekordów")}</p>
      {!rows.length ? <p role="status">{tr(lang, "No records match the selected filters.", "Brak rekordów pasujących do filtrów.")}</p> : <>
        <div className="grid gap-4 lg:grid-cols-2">
          <Series title={tr(lang, "Close approaches per UTC day", "Zbliżenia w każdej dobie UTC")} bars
            rows={data.dailyApproaches.map(day => ({ label: day.date, value: pha ? day.hazardousCount : day.count }))} />
          <Series title={tr(lang, "Miss-distance distribution", "Rozkład odległości przelotu")} unit="LD" bars
            rows={histogram(rows.map(item => item.missDistanceLunar), [1, 5, 10, 25, 50])} />
          <Series title={tr(lang, "Estimated mean diameter distribution", "Rozkład oszacowanej średnicy")} unit="m" bars
            rows={histogram(rows.map(item => item.diameterAverageMeters), [20, 50, 140, 500, 1000])} />
          <Series title={tr(lang, "Relative speed distribution", "Rozkład prędkości względnej")} unit="km/s" bars
            rows={histogram(rows.map(item => item.velocityKilometersPerSecond), [5, 10, 20, 30])} />
        </div>
        <p className="text-sm">{rows.filter(item => item.isPotentiallyHazardous).length} / {rows.length}
          {" "}{tr(lang, "records classed as PHA", "rekordów z klasyfikacją PHA")}</p>
        <Button variant="outline" onClick={() => downloadJson("nearearth-asteroid-statistics.json",
          { source: "NASA NeoWs", startDate: data.startDate, endDate: data.endDate, retrievedAtUtc: data.lastSyncedAtUtc, objects: rows })}>
          {tr(lang, "Export JSON", "Eksportuj JSON")}</Button>
      </>}
    </>}
  </div>;
}
