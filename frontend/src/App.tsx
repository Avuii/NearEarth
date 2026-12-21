import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from "react";
import { Bell, Settings, Mail, History, Radio, Activity, Languages, BookOpen, Satellite, Sun, Orbit, LibraryBig, FlaskConical, Gauge, Magnet, Sparkles, CloudSun, CalendarDays, Trash2, Crosshair, List } from "lucide-react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import logo from "./assets/logo.png";
import { StarfieldBackground } from "./components/starfield-background";
import { GlobalSearch } from "./components/global-search";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { getLastSyncedAtUtc, subscribeToDataSync } from "./lib/data-sync";
import { type Language, translations } from "./lib/i18n";
import { linkClass, LoadState, PageTitle, tr } from "./features/shared";
import { type WatchedSatellite } from "./features/satellite-api";
import { moduleLinks } from "./features/navigation";
import { SatelliteWatchlist } from "./features/satellite-watchlist";
import { NotificationDropdown, MonitoringAlerts } from "./features/monitoring-alerts";

const satelliteTabIcons = { "": Gauge, catalog: List, tracker: Orbit, iss: Satellite, passes: CalendarDays, debris: Trash2, conjunctions: Crosshair };
const alertTabIcons = { "": Bell, rules: Settings, subscriptions: Mail, history: History, "space-weather": Radio };
const weatherTabIcons = { "": Gauge, solar: Sun, geomagnetic: Magnet, aurora: Sparkles, atmosphere: CloudSun };
const educationTabIcons = { "": BookOpen, satellites: Satellite, "space-weather": Sun, orbits: Orbit, glossary: LibraryBig, lab: FlaskConical };

const MissionOverview = lazy(() => import("./features/mission-overview").then(m => ({ default: m.MissionOverview })));
const DashboardPage = lazy(() => import("./components/dashboard-page").then(m => ({ default: m.DashboardPage })));
const FlybysPage = lazy(() => import("./components/flybys-page").then(m => ({ default: m.FlybysPage })));
const InsightsPage = lazy(() => import("./components/insights-page").then(m => ({ default: m.InsightsPage })));
const AsteroidArchive = lazy(() => import("./features/asteroid-archive").then(m => ({ default: m.AsteroidArchive })));
const AsteroidSearch = lazy(() => import("./features/asteroid-search").then(m => ({ default: m.AsteroidSearch })));
const CloseApproaches = lazy(() => import("./features/close-approaches").then(m => ({ default: m.CloseApproaches })));
const WatchlistPage = lazy(() => import("./components/watchlist-page").then(m => ({ default: m.WatchlistPage })));
const AlertsPage = lazy(() => import("./components/alerts-page").then(m => ({ default: m.AlertsPage })));
const AsteroidDetailsCard = lazy(() => import("./components/asteroid-details-card").then(m => ({ default: m.AsteroidDetailsCard })));
const SatelliteCatalog = lazy(() => import("./features/satellites").then(m => ({ default: m.SatelliteCatalog })));
const SatelliteExplorerPage = lazy(() => import("./features/satellites").then(m => ({ default: m.SatelliteExplorerPage })));
const SatelliteDetail = lazy(() => import("./features/satellites").then(m => ({ default: m.SatelliteDetail })));
const PassPlanner = lazy(() => import("./features/satellite-observation-planner").then(m => ({ default: m.SatelliteObservationPlanner })));
const Conjunctions = lazy(() => import("./features/conjunction-analyzer").then(m => ({ default: m.OrbitalConjunctionAnalyzer })));
const SpaceWeatherPage = lazy(() => import("./features/space-weather").then(m => ({ default: m.SpaceWeatherPage })));
const AuroraExplorer = lazy(() => import("./features/aurora-explorer").then(m => ({ default: m.AuroraExplorer })));
const SolarActivityDashboard = lazy(() => import("./features/solar-activity").then(m => ({ default: m.SolarActivityDashboard })));
const WeatherWarnings = lazy(() => import("./features/space-weather").then(m => ({ default: m.WeatherWarnings })));
const Atmosphere = lazy(() => import("./features/atmospheric-drag-simulator").then(m => ({ default: m.AtmosphericDragSimulator })));
const Education = lazy(() => import("./features/education").then(m => ({ default: m.Education })));

function readList<T>(key: string, valid: (item: unknown) => item is T): T[] {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
    return Array.isArray(data) ? data.filter(valid) : [];
  } catch {
    return [];
  }
}

function validSatellite(value: unknown): value is WatchedSatellite {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<WatchedSatellite>;
  return Number.isInteger(item.id) && typeof item.name === "string" && typeof item.group === "string" &&
    typeof item.updatedAt === "string" && Number.isFinite(Date.parse(item.updatedAt));
}

export default function App() {
  const [lang, setLang] = useState<Language>(() => {
    try { return localStorage.getItem("nearearth-language") === "pl" ? "pl" : "en"; }
    catch { return "en"; }
  });
  const location = useLocation();
  const navigate = useNavigate();
  const [, module = "", section = "", id = ""] = location.pathname.split("/");
  const group = new URLSearchParams(location.search).get("group") || undefined;
  const lastSyncedAtUtc = useSyncExternalStore(subscribeToDataSync, getLastSyncedAtUtc);
  const [watchlistIds, setWatchlistIds] = useState(() =>
    readList("nearearth-watchlist", (item): item is string => typeof item === "string"));
  const [satellites, setSatellites] = useState(() => readList("nearearth-watched-satellites", validSatellite));
  const t = translations[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    try { localStorage.setItem("nearearth-language", lang); } catch { /* Session state still works. */ }
  }, [lang]);
  useEffect(() => {
    try { localStorage.setItem("nearearth-watchlist", JSON.stringify(watchlistIds)); } catch { /* Session state still works. */ }
  }, [watchlistIds]);
  useEffect(() => {
    try { localStorage.setItem("nearearth-watched-satellites", JSON.stringify(satellites)); } catch { /* Session state still works. */ }
  }, [satellites]);

  const openAsteroid = (value: string) => navigate("/asteroids/object/" + encodeURIComponent(value),
    { state: { previous: location.pathname + location.search } });
  const toggleWatchlist = (value: string) => setWatchlistIds(current =>
    current.includes(value) ? current.filter(item => item !== value) : [...current, value]);
  const toggleSatellite = (value: WatchedSatellite) => setSatellites(current =>
    current.some(item => item.id === value.id) ? current.filter(item => item.id !== value.id) : [...current, value]);
  const updateSatelliteNote = (noradId: number, note: string) => setSatellites(current => current.map(item =>
    item.id === noradId ? { ...item, note, updatedAt: new Date().toISOString() } : item));

  function openAsteroidInOrbitalPreview(value: string) {
    navigate("/asteroids?focus=" + encodeURIComponent(value));
  }

  const asteroidProps = { lang, watchlistIds, onToggleWatchlist: toggleWatchlist, onOpenAsteroid: openAsteroid };
  const validModule = moduleLinks.find(item => item.id === module);
  let content = <PageTitle title={tr(lang, "Page not found", "Nie znaleziono strony")} />;
  if (validModule && location.pathname.split("/").filter(Boolean).length <= (section === "object" ? 3 : 2))
    switch (module) {
      case "":
        if (!section) content = <MissionOverview lang={lang} watchedAsteroids={watchlistIds} watchedSatellites={satellites} onWatchSatellite={toggleSatellite} />;
        break;
      case "asteroids":
        if (section === "close-approaches") {
          content = <CloseApproaches lang={lang} />;
          break;
        }
        if (section === "catalog") {
          content = <AsteroidSearch lang={lang} />;
          break;
        }
        if (section === "object" && /^\d+$/.test(id)) content = <AsteroidDetailsCard lang={lang}
          objectId={id} onClose={() => location.state?.previous ? navigate(-1) : navigate("/asteroids", { replace: true })}
          isWatched={watchlistIds.includes(id)} onToggleWatch={toggleWatchlist} onOpenPreview={openAsteroidInOrbitalPreview} />;
        else if (section === "flybys") content = <FlybysPage {...asteroidProps} />;
        else if (section === "statistics") content = <InsightsPage lang={lang} />;
        else if (section === "archive") content = <AsteroidArchive lang={lang} />;
        else if (!section) content = <DashboardPage {...asteroidProps} onOpenAsteroidPreview={openAsteroidInOrbitalPreview}
          onOpenFlybys={() => navigate("/asteroids/flybys")} />;
        break;
      case "satellites":
        if (section === "iss" || (section === "object" && /^[1-9]\d{0,8}$/.test(id))) {
          const norad = section === "iss" ? 25544 : Number(id);
          content = <SatelliteDetail key={norad + ":" + group} id={norad} group={section === "iss" ? undefined : group}
            lang={lang} watched={satellites.some(item => item.id === norad)} onWatch={toggleSatellite} />;
        } else if (section === "passes") content = <PassPlanner lang={lang} key={location.search} watched={satellites} onWatch={toggleSatellite} />;
        else if (section === "conjunctions") content = <Conjunctions lang={lang} />;
        else if (section === "tracker") content = <SatelliteExplorerPage key={location.search} lang={lang} watched={satellites} onWatch={toggleSatellite}/>;
        else if (section === "catalog" || section === "debris")
          content = <SatelliteCatalog key={section} lang={lang} view={section} watched={satellites} onWatch={toggleSatellite} />;
        else if (!section) content = <SatelliteCatalog key="overview" lang={lang} view="overview" />;
        break;
      case "space-weather":
        if (section === "atmosphere") content = <Atmosphere lang={lang} />;
        else if (section === "solar") content = <SolarActivityDashboard lang={lang} />;
        else if (section === "aurora") content = <AuroraExplorer lang={lang} />;
        else if (!section || section === "geomagnetic")
          content = <SpaceWeatherPage lang={lang} view={section || "overview"} />;
        break;
      case "watchlist":
        if (!section || section === "asteroids" || section === "satellites") content = <div className="space-y-6">
          {section !== "satellites" && <WatchlistPage {...asteroidProps} />}
          {section !== "asteroids" && <SatelliteWatchlist lang={lang} items={satellites}
            onRemove={toggleSatellite} onNote={updateSatelliteNote} />}
        </div>;
        break;
      case "alerts":
        if (section === "space-weather") content = <WeatherWarnings lang={lang} />;
        else if (!section || ["rules", "subscriptions", "history"].includes(section))
          content = <div className="space-y-5">
            {section === "rules" && <MonitoringAlerts lang={lang} section={section} />}
            <AlertsPage lang={lang} section={section} />
          </div>;
        break;
      case "education":
        if (!section || ["satellites", "space-weather", "orbits", "glossary", "lab"].includes(section))
          content = <Education lang={lang} section={section} />;
        break;
    }

  return (
    <div className="dark min-h-dvh w-full overflow-x-clip bg-gradient-to-br from-background via-background to-slate-950 text-foreground">
      <StarfieldBackground />
      <MonitoringAlerts lang={lang} />
      <div className="pointer-events-none fixed inset-0 z-0 opacity-40">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(56,189,248,0.16),transparent_34%),radial-gradient(circle_at_80%_10%,rgba(168,85,247,0.13),transparent_32%),radial-gradient(circle_at_50%_90%,rgba(14,165,233,0.12),transparent_35%)]" />
      </div>
      <div className="relative z-10 flex min-h-dvh flex-col">
        <header className="sticky top-0 z-50 shrink-0 border-b border-border bg-background/85 backdrop-blur-xl">
          <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-5 md:grid-cols-[auto_minmax(0,1fr)_auto] 2xl:grid-cols-[auto_auto_minmax(0,1fr)_auto] 2xl:gap-4 2xl:py-3">
            <Link to="/" className="col-start-1 row-start-1 flex w-fit items-center gap-2">
              <img src={logo} alt="" className="size-9 shrink-0 object-contain sm:size-11" />
              <span className="text-lg font-semibold tracking-tight sm:text-xl">NearEarth</span>
            </Link>
            <nav aria-label={tr(lang, "Main navigation", "Nawigacja główna")}
              className="col-span-full row-start-2 grid grid-cols-4 gap-1 rounded-xl border border-border bg-secondary/50 p-1 sm:grid-cols-7 2xl:col-span-1 2xl:col-start-2 2xl:row-start-1 2xl:flex">
              {moduleLinks.map(({ id, en, pl }) => <NavLink key={id} to={"/" + id} end={!id}
                className="flex min-h-9 items-center justify-center rounded-lg px-1 py-1 text-center text-xs leading-tight text-muted-foreground hover:bg-secondary hover:text-foreground aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground md:px-2 md:text-sm">
                {tr(lang, en, pl)}
              </NavLink>)}
            </nav>
            <div className="col-span-full row-start-3 min-w-0 md:col-span-1 md:col-start-2 md:row-start-1 2xl:col-start-3">
              <GlobalSearch lang={lang} onOpenAsteroid={openAsteroid} />
            </div>
            <div className="col-start-2 row-start-1 flex items-center gap-2 md:col-start-3 2xl:col-start-4">
              <div className="hidden lg:block">
                <Badge variant="outline" className="whitespace-nowrap">
                  <Activity className="size-3.5" /><span>NASA</span>
                  {lastSyncedAtUtc ? <time dateTime={lastSyncedAtUtc}>
                    {new Date(lastSyncedAtUtc).toLocaleString(lang === "pl" ? "pl-PL" : "en-US")}
                  </time> : tr(lang, "Not synced yet", "Brak synchronizacji")}
                </Badge>
              </div>
              <NotificationDropdown lang={lang}/>
              <Button variant="outline" size="sm" onClick={() => setLang(lang === "en" ? "pl" : "en")}
                aria-label={tr(lang, "Switch to Polish", "Przełącz na angielski")}>
                <Languages className="size-4" />{lang.toUpperCase()}
              </Button>
            </div>
          </div>
        </header>
        <main className="relative z-10 mx-auto w-full max-w-7xl flex-1 px-3 py-5 sm:px-5 sm:py-8 lg:px-8">
          {validModule && validModule.tabs.length > 0 && <nav aria-label={tr(lang, "Module navigation", "Nawigacja modułu")}
            className={(module === "education" || module === "space-weather" || module === "satellites" || module === "alerts") ? "mb-6 flex flex-wrap gap-1 rounded-2xl border border-white/10 bg-white/[0.025] p-1" : "mb-6 flex flex-wrap gap-2 border-b border-border pb-3"}>
            {validModule.tabs.map(([path, en, pl]) => {
              const Icon = module === "education" ? educationTabIcons[path as keyof typeof educationTabIcons] : module === "space-weather" ? weatherTabIcons[path as keyof typeof weatherTabIcons] : module === "satellites" ? satelliteTabIcons[path as keyof typeof satelliteTabIcons] : module === "alerts" ? alertTabIcons[path as keyof typeof alertTabIcons] : undefined;
              return <NavLink key={path} to={"/" + module + (path ? "/" + path : "")} end
                className={(module === "education" || module === "space-weather" || module === "satellites" || module === "alerts") ? "flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-medium text-muted-foreground transition hover:bg-white/[0.06] hover:text-foreground aria-[current=page]:bg-cyan-300 aria-[current=page]:text-slate-950" : "rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-secondary hover:text-foreground aria-[current=page]:bg-secondary aria-[current=page]:text-cyan-300"}>
                {Icon && <Icon className="h-4 w-4" aria-hidden="true"/>}{tr(lang, en, pl)}
              </NavLink>;
            })}
            {section === "object" && <span aria-current="page" className="px-3 py-1.5 text-sm text-cyan-300">
              {tr(lang, "Object details", "Szczegóły obiektu")}
            </span>}
          </nav>}
          <Suspense fallback={<LoadState lang={lang} />}>{content}</Suspense>
        </main>
        <footer className="mt-16 shrink-0 border-t border-border bg-background/85 backdrop-blur-xl">
          <div className="mx-auto flex max-w-7xl flex-col justify-between gap-2 px-5 py-6 text-sm text-muted-foreground md:flex-row">
            <p>{tr(lang, "Data sources", "Źródła danych")} · <a className={linkClass} href="https://api.nasa.gov/">NASA</a> ·
              {" "}<a className={linkClass} href="https://celestrak.org/">CelesTrak</a> ·
              {" "}<a className={linkClass} href="https://www.swpc.noaa.gov/">NOAA SWPC</a></p>
            <p>{t.copyright}</p>
          </div>
        </footer>
      </div>
    </div>
  );
}
