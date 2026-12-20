import { useSearchParams } from "react-router-dom";
import type { Language } from "../lib/i18n";
import type { DashboardNeoItem } from "../types/dashboard";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { downloadJson, formatUtc, inputClass, LoadState, monitoringApi, PageTitle, panelClass, tr, useLoad } from "./shared";
import { Series } from "./series";

type Archive = {
  startDate: string; endDate: string; total: number;
  items: { object: DashboardNeoItem; retrievedAtUtc: string }[];
  syncWindows: { startDate: string; endDate: string; retrievedAtUtc: string; recordCount: number }[];
};

const utcDate = (time: number) => new Date(time).toISOString().slice(0, 10);

export function AsteroidArchive({ lang }: { lang: Language }) {
  const [params, setParams] = useSearchParams();
  const start = params.get("startDate") || utcDate(Date.now() - 30 * 86400000);
  const end = params.get("endDate") || utcDate(Date.now());
  const request = new URLSearchParams({ startDate: start, endDate: end });
  const load = useLoad(request.toString(), () => monitoringApi<Archive>("archive/asteroids?" + request));
  const data = load.data;
  const counts = new Map<string, number>();
  data?.items.forEach(row => counts.set(row.object.closeApproachDate, (counts.get(row.object.closeApproachDate) ?? 0) + 1));
  return <div className="space-y-5">
    <PageTitle title={tr(lang, "Local asteroid archive", "Lokalne archiwum asteroid")}
      description={tr(lang, "NASA NeoWs encounters retained from successful dashboard downloads. Coverage depends on the date windows previously requested.",
        "Zbliżenia NASA NeoWs zachowane po udanych pobraniach dashboardu. Pokrycie zależy od wcześniej pobranych zakresów dat.")} />
    <form className="flex flex-wrap items-end gap-3" key={request.toString()} onSubmit={event => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      setParams({ startDate: String(form.get("startDate")), endDate: String(form.get("endDate")) });
    }}>
      <label className="grid gap-1 text-sm">{tr(lang, "Start date (UTC)", "Data początkowa (UTC)")}
        <input className={inputClass} name="startDate" type="date" defaultValue={start} required /></label>
      <label className="grid gap-1 text-sm">{tr(lang, "End date (UTC)", "Data końcowa (UTC)")}
        <input className={inputClass} name="endDate" type="date" defaultValue={end} required /></label>
      <Button type="submit">{tr(lang, "Load archive", "Wczytaj archiwum")}</Button>
    </form>
    {!data ? load.error === 400 ? <p role="alert">{tr(lang, "Select a valid date range of up to 366 days.", "Wybierz prawidłowy zakres do 366 dni.")}</p>
      : <LoadState lang={lang} {...load} /> : <>
      <Card className={panelClass}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p>{data.total} {tr(lang, "saved encounters", "zapisanych przelotów")}</p>
          <Button variant="outline" onClick={() => downloadJson("nearearth-asteroid-archive.json", { source: "NASA NeoWs", ...data })}>
            {tr(lang, "Export JSON", "Eksportuj JSON")}</Button>
        </div>
        {!!data.items.length && <Series title={tr(lang, "Stored encounters by date", "Zapisane przeloty według daty")} bars
          rows={[...counts.entries()].map(([label, value]) => ({ label, value }))} />}
        {data.items.length < data.total && <p role="status">{tr(lang, "Showing the first 5,000 records. Select a narrower date range for full data.",
          "Wyświetlono pierwsze 5000 rekordów. Wybierz krótszy zakres, aby uzyskać komplet danych.")}</p>}
        {!data.items.length && <p role="status">{tr(lang, "No stored encounters in this window.", "Brak zapisanych przelotów w tym zakresie.")}</p>}
      </Card>
      <Card className={panelClass}>
        <h2 className="font-semibold">{tr(lang, "Recent overlapping sync windows", "Ostatnie pobrania z nakładającymi się zakresami")}</h2>
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead><tr><th className="p-2">{tr(lang, "Window", "Zakres")}</th>
              <th className="p-2">{tr(lang, "Retrieved", "Pobrano")}</th>
              <th className="p-2">{tr(lang, "Records", "Rekordy")}</th></tr></thead>
            <tbody>{data.syncWindows.map(row => <tr key={row.startDate + row.endDate + row.retrievedAtUtc} className="border-t border-border">
              <td className="p-2">{row.startDate} – {row.endDate}</td>
              <td className="p-2">{formatUtc(row.retrievedAtUtc)}</td>
              <td className="p-2">{row.recordCount}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {!data.syncWindows.length && <p>{tr(lang, "No successful downloads recorded for this window.", "Brak zapisanych udanych pobrań dla tego zakresu.")}</p>}
      </Card>
    </>}
  </div>;
}
