import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Language } from "../lib/i18n";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { formatUtc, inputClass, linkClass, LoadState, monitoringApi, PageTitle, panelClass, SourceLine, tr, useLoad,
  type Snapshot } from "./shared";

type AsteroidMatch = {
  name: string;
  designation: string;
  spkId: string | null;
  potentiallyHazardous: boolean | null;
  orbitClass: string | null;
  epochJdTdb: number | null;
  eccentricity: number | null;
  inclinationDeg: number | null;
  semiMajorAxisAu: number | null;
};

function lookupParams(query: string) { return new URLSearchParams({ q: query }); }

function properties(item: AsteroidMatch, lang: Language) {
  const pha = item.potentiallyHazardous === null ? null
    : item.potentiallyHazardous ? tr(lang, "Yes", "Tak") : tr(lang, "No", "Nie");
  return [
    [tr(lang, "Designation", "Oznaczenie"), item.designation],
    ["SPK ID", item.spkId],
    [tr(lang, "Orbital class", "Klasa orbitalna"), item.orbitClass],
    [tr(lang, "PHA classification", "Klasyfikacja PHA"), pha],
    [tr(lang, "Orbital epoch (JD TDB)", "Epoka orbity (JD TDB)"), item.epochJdTdb],
    [tr(lang, "Eccentricity", "Mimośród"), item.eccentricity],
    [tr(lang, "Inclination (°)", "Inklinacja (°)"), item.inclinationDeg],
    [tr(lang, "Semi-major axis (au)", "Półoś wielka (au)"), item.semiMajorAxisAu],
  ] as const;
}

export function AsteroidSearch({ lang }: { lang: Language }) {
  const [params, setParams] = useSearchParams();
  const query = (params.get("q") ?? "").trim();
  const [compared, setCompared] = useState<Array<AsteroidMatch & { retrievedAtUtc: string | null }>>([]);
  const load = useLoad(query, () => query
    ? monitoringApi<Snapshot<AsteroidMatch[]>>("neos/search?" + lookupParams(query))
    : Promise.resolve(null));
  return <div className="space-y-5">
    <PageTitle title={tr(lang, "Asteroid database lookup", "Wyszukiwanie w bazie asteroid")}
      description={tr(lang, "Search the JPL Small-Body Database by exact name, designation or IAU number. For an SPK ID, enter SPK followed by the number.",
        "Przeszukaj bazę JPL według dokładnej nazwy, oznaczenia lub numeru IAU. Aby wyszukać po identyfikatorze SPK, wpisz SPK i numer.")} />
    <form key={query} className="flex flex-wrap items-end gap-2" onSubmit={event => {
      event.preventDefault();
      const next = String(new FormData(event.currentTarget).get("query") ?? "").trim();
      if (next === query && next) load.retry();
      else setParams(next ? lookupParams(next) : {});
    }}>
      <label className="grid min-w-0 flex-1 gap-1 text-sm sm:max-w-sm">
        {tr(lang, "Name, designation or number", "Nazwa, oznaczenie lub numer")}
        <input className={inputClass} name="query" type="search" maxLength={48} required defaultValue={query} placeholder="Apophis" />
      </label>
      <Button type="submit">{tr(lang, "Search JPL", "Szukaj w JPL")}</Button>
    </form>
    {query && !load.data && (load.error === 400
      ? <p role="alert">{tr(lang, "Enter a valid name, designation or number without wildcard characters.",
        "Wpisz poprawną nazwę, oznaczenie lub numer bez symboli wieloznacznych.")}</p>
      : <LoadState lang={lang} {...load} />)}
    {load.data && <>
      <SourceLine lang={lang} source={load.data} name="NASA/JPL Small-Body Database" />
      {!load.data.data.length && <p role="status">{tr(lang, "No near-Earth asteroid matched this query.",
        "Nie znaleziono asteroidy bliskiej Ziemi pasującej do zapytania.")}</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {load.data.data.map(item => <Card key={item.designation} className={panelClass}>
          <h2 className="break-words font-semibold">{item.name}</h2>
          {item.spkId ? <>
            <dl className="grid gap-3 sm:grid-cols-2">{properties(item, lang).map(([label, value]) => value !== null && <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt><dd>{value}</dd>
            </div>)}</dl>
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="outline" size="sm" disabled={compared.length === 2 || compared.some(row => row.spkId === item.spkId)}
                onClick={() => setCompared(current => [...current, { ...item, retrievedAtUtc: load.data!.retrievedAtUtc }])}>
                {tr(lang, "Add to comparison", "Dodaj do porównania")}</Button>
              <a className={linkClass + " text-sm"} target="_blank" rel="noreferrer"
                href={"https://ssd.jpl.nasa.gov/tools/sbdb_lookup.html#/?sstr=" + encodeURIComponent(item.designation)}>
                {tr(lang, "Open details in JPL", "Otwórz szczegóły w JPL")}</a>
            </div>
          </> : <Link className={linkClass} to={"?"+ lookupParams(item.designation)}>
            {tr(lang, "Look up designation", "Wyszukaj oznaczenie")} {item.designation}</Link>}
        </Card>)}
      </div>
    </>}
    {compared.length > 0 && <Card className={panelClass}>
      <h2 className="font-semibold">{tr(lang, "Asteroid comparison", "Porównanie asteroid")}</h2>
      <p className="text-sm text-muted-foreground">{tr(lang, "Search another asteroid to compare up to two JPL records. Each record shows its own orbital epoch.",
        "Wyszukaj kolejną asteroidę, aby porównać do dwóch rekordów JPL. Każdy rekord ma własną epokę orbity.")}</p>
      <div className="grid gap-3 sm:grid-cols-2">{compared.map(item => <section key={item.spkId}
        className="min-w-0 space-y-2 rounded border border-border p-3">
        <h3 className="break-words font-medium">{item.name}</h3>
        {item.retrievedAtUtc && <p className="text-xs text-muted-foreground">
          NASA/JPL · {tr(lang, "Retrieved", "Pobrano")} {formatUtc(item.retrievedAtUtc)}
        </p>}
        <dl>{properties(item, lang).map(([label, value]) => <div key={label} className="flex justify-between gap-2 text-sm">
          <dt className="text-muted-foreground">{label}</dt><dd className="text-right">{value ?? "—"}</dd>
        </div>)}</dl>
        <Button variant="outline" size="sm" onClick={() => setCompared(current => current.filter(row => row.spkId !== item.spkId))}>
          {tr(lang, "Remove from comparison", "Usuń z porównania")}
        </Button>
      </section>)}</div>
    </Card>}
  </div>;
}
