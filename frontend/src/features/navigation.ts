type Tab = readonly [string, string, string];
type Module = { id: string; en: string; pl: string; tabs: readonly Tab[] };
const overview: Tab = ["", "Overview", "Przegląd"];

export const moduleLinks: Module[] = [
  { id: "", en: "Overview", pl: "Przegląd", tabs: [] },
  { id: "asteroids", en: "Asteroids", pl: "Asteroidy", tabs: [
    overview, ["flybys", "Flybys", "Przeloty"], ["close-approaches", "JPL close approaches", "Przeloty JPL"], ["catalog", "JPL catalog", "Katalog JPL"],
    ["statistics", "Statistics", "Statystyki"], ["archive", "Archive", "Archiwum"],
  ] },
  { id: "satellites", en: "Satellites", pl: "Satelity", tabs: [
    overview, ["catalog", "Catalog", "Katalog"], ["tracker", "Orbit tracker", "Śledzenie orbit"],
    ["iss", "ISS", "ISS"], ["passes", "Pass predictions", "Prognozy przelotów"],
    ["debris", "Space debris", "Śmieci kosmiczne"], ["conjunctions", "Conjunctions", "Koniunkcje"],
  ] },
  { id: "space-weather", en: "Space Weather", pl: "Pogoda kosmiczna", tabs: [
    overview, ["solar", "Solar activity", "Aktywność słoneczna"], ["geomagnetic", "Geomagnetic activity", "Aktywność geomagnetyczna"],
    ["aurora", "Aurora forecast", "Prognoza zorzy"], ["atmosphere", "Atmospheric environment", "Środowisko atmosferyczne"],
  ] },
  { id: "watchlist", en: "Watchlist", pl: "Obserwowane", tabs: [
    ["", "All objects", "Wszystkie obiekty"], ["asteroids", "Asteroids", "Asteroidy"], ["satellites", "Satellites", "Satelity"],
  ] },
  { id: "alerts", en: "Alerts", pl: "Alerty", tabs: [
    ["", "All alerts", "Wszystkie alerty"], ["rules", "Rules", "Reguły"], ["subscriptions", "Subscriptions", "Subskrypcje"],
    ["history", "History", "Historia"], ["space-weather", "Official bulletins", "Oficjalne komunikaty"],
  ] },
  { id: "education", en: "Education", pl: "Edukacja", tabs: [
    ["", "Learning center", "Centrum edukacji"], ["satellites", "Satellites", "Satelity"], ["space-weather", "Space weather", "Pogoda kosmiczna"],
    ["orbits", "Orbital mechanics", "Mechanika orbitalna"], ["glossary", "Glossary", "Słownik"], ["lab", "Simulation lab", "Laboratorium"],
  ] },
];

