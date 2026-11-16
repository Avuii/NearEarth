import { useEffect, useState, useSyncExternalStore } from "react";
import { Activity, Languages } from "lucide-react";
import logo from "./assets/logo.png";
import { EducationCard } from "./components/education-card";
import { StarfieldBackground } from "./components/starfield-background";
import { AlertsPage } from "./components/alerts-page";
import { AsteroidDetailsCard } from "./components/asteroid-details-card";
import { DashboardPage } from "./components/dashboard-page";
import { FlybysPage } from "./components/flybys-page";
import { InsightsPage } from "./components/insights-page";
import { WatchlistPage } from "./components/watchlist-page";
import { Badge } from "./components/ui/badge";
import { Button } from "./components/ui/button";
import { GlobalSearch } from "./components/global-search";
import { Language, translations } from "./lib/i18n";
import { getLastSyncedAtUtc, subscribeToDataSync } from "./lib/data-sync";

type View = "dashboard" | "flybys" | "watchlist" | "alerts" | "insights" | "education";

export default function App() {
  const [lang, setLang] = useState<Language>("en");
  const [activeView, setActiveView] = useState<View>("dashboard");
  const [selectedAsteroidId, setSelectedAsteroidId] = useState<string | null>(null);
  const lastSyncedAtUtc = useSyncExternalStore(subscribeToDataSync, getLastSyncedAtUtc);

  const [watchlistIds, setWatchlistIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("nearearth-watchlist");
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const t = translations[lang];

  useEffect(() => {
    localStorage.setItem("nearearth-watchlist", JSON.stringify(watchlistIds));
  }, [watchlistIds]);

  function openAsteroidDetails(id: string) {
    setSelectedAsteroidId(id);
  }

  function closeAsteroidDetails() {
    setSelectedAsteroidId(null);
  }

  function toggleWatchlist(id: string) {
    setWatchlistIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
    );
  }

  function openAsteroidInOrbitalPreview(id: string) {
    closeAsteroidDetails();
    setActiveView("dashboard");

    const dispatchFocus = () => {
      window.dispatchEvent(
        new CustomEvent("nearearth:focus-orbit", {
          detail: { id, follow: true },
        })
      );
    };

    window.setTimeout(dispatchFocus, 180);
    window.setTimeout(dispatchFocus, 520);
  }

  let content = (
    <DashboardPage
      lang={lang}
      watchlistIds={watchlistIds}
      onToggleWatchlist={toggleWatchlist}
      onOpenAsteroid={openAsteroidDetails}
      onOpenAsteroidPreview={openAsteroidInOrbitalPreview}
      onOpenFlybys={() => setActiveView("flybys")}
    />
  );

  if (activeView === "flybys") {
    content = (
      <FlybysPage
        lang={lang}
        watchlistIds={watchlistIds}
        onToggleWatchlist={toggleWatchlist}
        onOpenAsteroid={openAsteroidDetails}
      />
    );
  }

  if (activeView === "watchlist") {
    content = (
      <WatchlistPage
        lang={lang}
        watchlistIds={watchlistIds}
        onToggleWatchlist={toggleWatchlist}
        onOpenAsteroid={openAsteroidDetails}
      />
    );
  }

  if (activeView === "alerts") {
    content = <AlertsPage lang={lang} />;
  }

  if (activeView === "insights") {
    content = <InsightsPage lang={lang} />;
  }
  if (activeView === "education") {
    content = (
      <div className="space-y-8">
        <section>
          <h2 className="text-3xl font-semibold tracking-tight text-foreground">
            {lang === "pl" ? "Edukacja" : "Education"}
          </h2>

          <p className="mt-2 max-w-2xl text-muted-foreground">
            {lang === "pl"
              ? "Proste wyjaśnienia najważniejszych pojęć używanych w aplikacji."
              : "Simple explanations of the most important terms used in the app."}
          </p>
        </section>

        <EducationCard lang={lang} />
      </div>
    );
  }
  return (
    <div className="dark min-h-screen w-full overflow-x-clip bg-gradient-to-br from-background via-background to-slate-950 text-foreground">
      <StarfieldBackground />

      <div className="pointer-events-none fixed inset-0 z-0 opacity-40">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(56,189,248,0.16),transparent_34%),radial-gradient(circle_at_80%_10%,rgba(168,85,247,0.13),transparent_32%),radial-gradient(circle_at_50%_90%,rgba(14,165,233,0.12),transparent_35%)]" />
      </div>

      <div className="relative z-10">
        <header className="sticky top-0 z-50 border-b border-border bg-background/85 backdrop-blur-xl">
          <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 px-3 py-2 sm:px-5 md:grid-cols-[auto_minmax(0,1fr)_auto] xl:grid-cols-[auto_auto_minmax(0,1fr)_auto] xl:gap-4 xl:py-3">
            <button
              type="button"
              className="col-start-1 row-start-1 flex w-fit items-center gap-2 text-left"
              onClick={() => setActiveView("dashboard")}
            >
              <img src={logo} alt="" className="size-9 shrink-0 object-contain sm:size-11" />
              <span className="text-lg font-semibold tracking-tight sm:text-xl">NearEarth</span>
            </button>

            <nav
              aria-label={lang === "pl" ? "Nawigacja główna" : "Main navigation"}
              className="col-span-full row-start-2 grid grid-cols-3 gap-1 rounded-xl border border-border bg-secondary/50 p-1 sm:grid-cols-6 xl:col-span-1 xl:col-start-2 xl:row-start-1 xl:flex"
            >
              {([
                ["dashboard", t.dashboard],
                ["flybys", t.flybys],
                ["watchlist", t.watchlist],
                ["alerts", t.alerts],
                ["insights", t.insights],
                ["education", lang === "pl" ? "Edukacja" : "Education"],
              ] as const).map(([view, label]) => (
                <button
                  key={view}
                  type="button"
                  aria-current={activeView === view ? "page" : undefined}
                  onClick={() => setActiveView(view)}
                  className="min-h-9 rounded-lg px-1.5 py-1 text-xs leading-tight text-muted-foreground hover:bg-secondary hover:text-foreground aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground md:px-2 md:text-sm"
                >
                  {label}
                </button>
              ))}
            </nav>

            <div className="col-span-full row-start-3 min-w-0 md:col-span-1 md:col-start-2 md:row-start-1 xl:col-start-3">
              <GlobalSearch lang={lang} onNavigate={setActiveView} onOpenAsteroid={openAsteroidDetails} />
            </div>

            <div className="col-start-2 row-start-1 flex items-center gap-2 md:col-start-3 xl:col-start-4">
              <Badge variant="outline" className="hidden items-center whitespace-nowrap text-xs sm:inline-flex">
                <Activity className="size-3.5" />
                <span className="hidden lg:inline">{t.lastSync}</span>
                {lastSyncedAtUtc ? (
                  <time dateTime={lastSyncedAtUtc}>
                    {new Date(lastSyncedAtUtc).toLocaleString(lang === "pl" ? "pl-PL" : "en-US")}
                  </time>
                ) : (
                  lang === "pl" ? "Brak synchronizacji" : "Not synced yet"
                )}
              </Badge>

              <Button variant="outline" size="sm" onClick={() => setLang(lang === "en" ? "pl" : "en")}>
                <Languages className="size-4" />
                {lang.toUpperCase()}
              </Button>
            </div>
          </div>
        </header>

        <main className="relative z-10 mx-auto w-full max-w-7xl px-3 py-5 sm:px-5 sm:py-8 lg:px-8">
          {content}
        </main>

        <footer className="mt-16 border-t border-border bg-background/85 backdrop-blur-xl">
          <div className="mx-auto flex max-w-7xl flex-col justify-between gap-2 px-5 py-6 text-sm text-muted-foreground md:flex-row">
            <p>{t.dataSource}</p>
            <p>{t.copyright}</p>
          </div>
        </footer>
      </div>

      {selectedAsteroidId && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center px-4 py-8">
          <button
            className="absolute inset-0 bg-black/70 backdrop-blur-md"
            onClick={closeAsteroidDetails}
            aria-label="Close asteroid details"
          />

          <div className="relative z-10 w-full max-w-4xl animate-in fade-in zoom-in-95 duration-200">
            <div className="max-h-[86vh] overflow-y-auto rounded-2xl shadow-[0_30px_120px_rgba(0,0,0,0.65)]">
              <AsteroidDetailsCard
                lang={lang}
                objectId={selectedAsteroidId}
                onClose={closeAsteroidDetails}
                isWatched={watchlistIds.includes(selectedAsteroidId)}
                onToggleWatch={toggleWatchlist}
                onOpenPreview={openAsteroidInOrbitalPreview}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
