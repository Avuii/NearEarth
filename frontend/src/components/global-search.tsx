import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import type { Language } from "../lib/i18n";
import { getDashboardData } from "../services/nearEarthApi";
import { moduleLinks } from "../features/navigation";
import { topics } from "../features/education-topics";
import { monitoringApi, tr, useLoad } from "../features/shared";
import { satelliteLink } from "../features/satellite-api";
import { satelliteGroups } from "../features/satellite-groups";
import { Input } from "./ui/input";

type Result = { label: string; detail?: string; to?: string; asteroid?: string };
type Event = { flrID?: string; activityID?: string; sepID?: string; classType?: string };
type SatelliteMatches = {
  groupsSearched: string[];
  items: Array<{ noradId: number; name: string; group: string; regime: string; status: string }>;
};

const additionalTerms = [
  ["LD", "LD", "Lunar distance", "Odległość księżycowa"],
  ["AU", "AU", "Astronomical unit", "Jednostka astronomiczna"],
  ["Close approach", "Bliskie zbliżenie", "Orbital encounter", "Spotkanie orbitalne"],
  ["Light-year", "Rok świetlny", "Distance light travels in a year", "Droga światła w ciągu roku"],
  ["Asteroid belt", "Pas asteroid", "Region between Mars and Jupiter", "Obszar między Marsem a Jowiszem"],
  ["Black hole", "Czarna dziura", "Region bounded by an event horizon", "Obszar ograniczony horyzontem zdarzeń"],
] as const;

export function GlobalSearch({ lang, onOpenAsteroid }: { lang: Language; onOpenAsteroid: (id: string) => void }) {
  const navigate = useNavigate();
  const wrapper = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(false);
  const [settled, setSettled] = useState("");
  const [active, setActive] = useState(-1);
  const term = query.trim().toLocaleLowerCase();
  const matches = (value: string) => value.toLocaleLowerCase().includes(term);
  useEffect(() => {
    const timeout = window.setTimeout(() => setSettled(term), 300);
    return () => window.clearTimeout(timeout);
  }, [term]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, []);

  const nasa = useLoad(opened, () => opened ? getDashboardData() : Promise.resolve(null));
  const satelliteTerm = open && settled.length >= 2 && settled === term ? settled : "";
  const satellite = useLoad(satelliteTerm, () => satelliteTerm
    ? monitoringApi<SatelliteMatches>("satellites/search?" + new URLSearchParams({ q: satelliteTerm }))
    : Promise.resolve(null));
  const [eventQuery, setEventQuery] = useState(false);
  useEffect(() => {
    if (open && settled.length >= 3) setEventQuery(true);
  }, [settled, open]);
  const events = useLoad(eventQuery, () => eventQuery ? Promise.allSettled(["flares", "cmes", "particles"].map(product =>
    monitoringApi<{ data: Event[] }>("space-weather/" + product)
      .then(response => response.data.map(event => ({ ...event, product }))))) : Promise.resolve(null));

  const pages: Result[] = moduleLinks.flatMap(item => [
    { label: tr(lang, item.en, item.pl), to: "/" + item.id },
    ...item.tabs.filter(([path]) => path).map(([path, en, pl]) =>
      ({ label: tr(lang, en, pl), detail: tr(lang, item.en, item.pl), to: "/" + item.id + "/" + path })),
  ]).filter(item => matches(item.label + " " + item.to)).slice(0, term ? 7 : 4);
  const asteroidRows = nasa.data?.objects ?? [];
  const asteroids: Result[] = [...new Map(asteroidRows.filter(item => matches(item.id + " " + item.name + " " + item.closeApproachDate +
    " " + (item.isPotentiallyHazardous ? "PHA" : ""))).map(item => [item.id, item])).values()].slice(0, 5)
    .map(item => ({ label: item.name, detail: item.closeApproachDate + " · " + item.missDistanceLunar.toFixed(2) + " LD", asteroid: item.id }));
  const satellites: Result[] = satelliteTerm ? (satellite.data?.items ?? []).map(item => ({
    label: item.name, detail: "NORAD " + item.noradId + " · " + item.regime +
      (item.status === "stale" ? " · " + tr(lang, "stale", "dane nieaktualne") : ""),
    to: satelliteLink(item.noradId, item.group),
  })) : [];
  if (term && ("iss".includes(term) || "25544".includes(term))) satellites.unshift({ label: "ISS", detail: "NORAD 25544", to: "/satellites/iss" });
  const groupResults: Result[] = term ? satelliteGroups.filter(([key, en, pl]) => matches([key, en, pl].join(" "))).slice(0, 5)
    .map(([key, en, pl]) => ({ label: tr(lang, en, pl), detail: "CelesTrak GP",
      to: "/satellites/catalog?" + new URLSearchParams({ group: key }) })) : [];
  const education: Result[] = [
    ...topics.map(([, en, pl, enDetail, plDetail]) => [en, pl, enDetail, plDetail, true] as const),
    ...additionalTerms.map(row => [...row, false] as const),
  ].filter(([en, pl, enDetail, plDetail]) => matches([en, pl, enDetail, plDetail].join(" "))).slice(0, 5)
    .map(([en, pl, enDetail, plDetail, linked]) => ({ label: tr(lang, en, pl), detail: tr(lang, enDetail, plDetail),
      to: linked ? "/education/glossary?" + new URLSearchParams({ q: tr(lang, en, pl) }) : "/education" }));
  const weather: Result[] = eventQuery ? (events.data ?? []).flatMap(item => item.status === "fulfilled" ? item.value : [])
    .map(event => ({ label: event.flrID ?? event.activityID ?? event.sepID ?? "", detail: event.classType,
      to: "/space-weather/solar?" + new URLSearchParams({ event: event.flrID ?? event.activityID ?? event.sepID ?? "", product: event.product }) }))
    .filter(item => item.label && matches(item.label + " " + (item.detail ?? ""))).slice(0, 5) : [];
  const groups = [
    [tr(lang, "Pages", "Strony"), pages], [tr(lang, "Asteroids", "Asteroidy"), asteroids],
    [tr(lang, "Satellites", "Satelity"), satellites], [tr(lang, "Satellite groups", "Grupy satelitów"), groupResults],
    [tr(lang, "Space weather events", "Zdarzenia pogody kosmicznej"), weather],
    [tr(lang, "Glossary", "Słownik"), education],
    [tr(lang, "Catalog lookup", "Przeszukiwanie katalogu"), term && query.trim().length <= 48
      ? [{ label: tr(lang, "Look up in JPL SBDB", "Wyszukaj w bazie JPL"), detail: query.trim(),
        to: "/asteroids/catalog?" + new URLSearchParams({ q: query.trim() }) } as Result] : []],
  ] as const;
  const all = groups.flatMap(([, rows]) => rows);
  const width = all.length;
  const loading = (opened && nasa.data === undefined && nasa.error === undefined) ||
    (term.length >= 2 && (settled !== term || (satelliteTerm && satellite.data === undefined && satellite.error === undefined)));
  const placeholder = tr(lang, "Search objects, pages and terms", "Szukaj obiektów, stron i pojęć");
  const indices = groups.map((_, index) => groups.slice(0, index).reduce((sum, group) => sum + group[1].length, 0));
  const effectiveActive = active >= width ? -1 : active;
  useEffect(() => {
    if (open && effectiveActive >= 0) document.getElementById("global-result-" + effectiveActive)?.scrollIntoView({ block: "nearest" });
  }, [open, effectiveActive]);

  function select(result: Result) {
    if (result.asteroid) onOpenAsteroid(result.asteroid);
    else if (result.to) navigate(result.to);
    setOpen(false);
    setActive(-1);
    setQuery("");
  }

  function keys(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") { setOpen(false); setActive(-1); }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (width) setActive(effectiveActive < 0 ? event.key === "ArrowDown" ? 0 : width - 1
        : (effectiveActive + (event.key === "ArrowDown" ? 1 : -1) + width) % width);
    }
    if (event.key === "Enter" && open && width) { event.preventDefault(); select(all[Math.max(0, effectiveActive)]); }
  }

  return <div ref={wrapper} className="relative min-w-0">
    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-cyan-300" />
    <Input role="combobox" aria-label={placeholder} aria-autocomplete="list" aria-expanded={open}
      aria-controls="global-results" aria-activedescendant={open && effectiveActive >= 0 ? "global-result-" + effectiveActive : undefined}
      placeholder={placeholder} className="h-10 rounded-xl pl-9" value={query} onKeyDown={keys}
      onFocus={() => { setOpen(true); setOpened(true); }}
      onChange={event => { setQuery(event.target.value); setActive(-1); setOpen(true); }} />
    {open && <div className="absolute inset-x-0 top-full z-[90] mt-2 max-h-[55dvh] overflow-y-auto rounded-xl border border-border bg-slate-950 p-2 shadow-2xl md:min-w-72">
      {loading && <p role="status" className="p-2 text-xs text-muted-foreground">{tr(lang, "Searching sources…", "Przeszukiwanie źródeł…")}</p>}
      {!loading && !width && <p role="status" className="p-2 text-sm text-muted-foreground">{tr(lang, "No results", "Brak wyników")}</p>}
      {satelliteTerm && satellite.error !== undefined && <p role="status" className="p-2 text-xs text-muted-foreground">
        {tr(lang, "Satellite search unavailable.", "Wyszukiwanie satelitów niedostępne.")}</p>}
      {satelliteTerm && satellite.data && <p className="px-2 text-xs text-muted-foreground">
        {tr(lang, "CelesTrak groups searched", "Przeszukane grupy CelesTrak")} · {satellite.data.groupsSearched.length}
      </p>}
      <div id="global-results" role="listbox" aria-label={placeholder}>
        {groups.map(([label, rows], index) => rows.length > 0 && <div role="group" aria-label={label} key={label} className="mb-2">
          <p className="px-2 py-1 text-xs font-semibold text-cyan-300">{label}</p>
          {rows.map((result, row) => {
            const position = indices[index] + row;
            return <button type="button" role="option" aria-selected={effectiveActive === position}
              id={"global-result-" + position} key={result.label + row} tabIndex={-1}
              onMouseDown={event => event.preventDefault()} onClick={() => select(result)}
              className="block w-full rounded-lg px-2 py-2 text-left text-sm hover:bg-secondary aria-selected:bg-secondary">
              {result.label}
              {result.detail && <span className="block text-xs text-muted-foreground">{result.detail}</span>}
            </button>;
          })}
        </div>)}
      </div>
    </div>}
  </div>;
}
