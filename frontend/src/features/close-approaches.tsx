import { useState } from "react";
import type { Language } from "../lib/i18n";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { downloadJson, inputClass, linkClass, LoadState, monitoringApi, PageTitle, panelClass, SourceLine, tr, useLoad,
  type Snapshot } from "./shared";

type Approach = {
  designation: string; name: string; orbitId: string; julianDateTdb: number; calendarDateTdb: string;
  distanceAu: number; minimumDistanceAu: number; maximumDistanceAu: number; relativeVelocityKmS: number; diameterKm: number | null;
};
type Window = { startDate: string; endDate: string; total: number; items: Approach[] };
const lunarDistanceAu = 384400 / 149597870.7;

export function CloseApproaches({ lang }: { lang: Language }) {
  const load = useLoad("cad", () => monitoringApi<Snapshot<Window>>("neos/close-approaches"));
  const [sort, setSort] = useState("date");
  const [query, setQuery] = useState("");
  const data = load.data?.data;
  const matching = (data?.items ?? []).filter(item =>
    (item.name + " " + item.designation).toLowerCase().includes(query.trim().toLowerCase()));
  const rows = [...matching].sort((a, b) => sort === "distance" ? a.distanceAu - b.distanceAu : a.julianDateTdb - b.julianDateTdb);
  const number = (value: number, digits = 3) => value.toLocaleString(lang === "pl" ? "pl-PL" : "en-US", { maximumFractionDigits: digits });
  return <div className="space-y-5">
    <PageTitle title={tr(lang, "JPL close approaches", "Bliskie przeloty JPL")}
      description={tr(lang, "Earth encounters within 0.05 au across a rolling 60-day window. Dates are in TDB. Distance bounds are JPL's three-sigma estimates.",
        "Zbliżenia do Ziemi w granicach 0,05 au w ruchomym oknie 60 dni. Daty w skali TDB. Granice odległości to szacunki JPL dla trzech odchyleń standardowych.")} />
    {!data ? <LoadState lang={lang} {...load} /> : <>
      <SourceLine source={load.data!} lang={lang} name="NASA/JPL CNEOS CAD" />
      <Card className={panelClass}>
        <p className="text-sm text-muted-foreground">{data.startDate} – {data.endDate} · {rows.length} / {data.total}</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="grid gap-1 text-sm">{tr(lang, "Object", "Obiekt")}
            <input className={inputClass} value={query} onChange={event => setQuery(event.target.value)} />
          </label>
          <label className="grid gap-1 text-sm">{tr(lang, "Sort by", "Sortuj według")}
            <select className={inputClass} value={sort} onChange={event => setSort(event.target.value)}>
              <option value="date">{tr(lang, "Encounter time", "Data przelotu")}</option>
              <option value="distance">{tr(lang, "Nominal distance", "Odległość nominalna")}</option>
            </select>
          </label>
          <Button variant="outline" onClick={() => downloadJson("jpl-close-approaches.json", { ...load.data, data: { ...data, items: rows } })}>
            {tr(lang, "Export JSON", "Eksportuj JSON")}
          </Button>
        </div>
        {data.items.length < data.total && <p role="status">{tr(lang, "Only the first 1,000 records were loaded.", "Pobrano pierwsze 1000 rekordów.")}</p>}
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-left text-sm">
            <thead className="text-muted-foreground"><tr>
              {[
                tr(lang, "Object", "Obiekt"), tr(lang, "Encounter (TDB)", "Przelot (TDB)"),
                tr(lang, "Nominal (LD)", "Nominalna (LD)"), tr(lang, "3σ bounds (LD)", "Granice 3σ (LD)"),
                "km/s", tr(lang, "Diameter (m)", "Średnica (m)"),
              ].map(label => <th key={label} className="p-3">{label}</th>)}
            </tr></thead>
            <tbody>{rows.map(item => <tr key={item.designation + ":" + item.julianDateTdb + ":" + item.orbitId} className="border-t border-border">
              <td className="p-3"><a className={linkClass} href={"https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=" + encodeURIComponent(item.designation)}
                target="_blank" rel="noreferrer">{item.name}</a></td>
              <td className="p-3">{item.calendarDateTdb}</td>
              <td className="p-3">{number(item.distanceAu / lunarDistanceAu)}</td>
              <td className="p-3">{number(item.minimumDistanceAu / lunarDistanceAu)} – {number(item.maximumDistanceAu / lunarDistanceAu)}</td>
              <td className="p-3">{number(item.relativeVelocityKmS, 2)}</td>
              <td className="p-3">{item.diameterKm === null ? "—" : number(item.diameterKm * 1000, 1)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {!rows.length && <p role="status">{tr(lang, "No matching encounters.", "Brak pasujących przelotów.")}</p>}
        <p className="text-xs text-muted-foreground">{tr(lang, "LD uses 384,400 km. Missing diameters are shown as —.", "LD odpowiada 384 400 km. Brakujące średnice oznaczono jako —.")}</p>
      </Card>
    </>}
  </div>;
}
