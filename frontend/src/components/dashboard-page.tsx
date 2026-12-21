import {
  AlertTriangle,
  Calendar,
  Globe,
  Maximize2,
  RefreshCw,
  Rocket,
  Zap,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Language, translations } from "../lib/i18n";
import { getAsteroidById, getDashboardData, getDashboardRangeData } from "../services/nearEarthApi";
import type { DashboardNeoItem, DashboardResponse } from "../types/dashboard";
import { AlertsPanel } from "./alerts-panel";
import { FlybyChart } from "./flyby-chart";
import { FlybyTable } from "./flyby-table";
import { OrbitalVisualization } from "./orbital-visualization";
import { ScatterPlot } from "./scatter-plot";
import { StatsCard } from "./stats-card";
import { WatchlistPanel } from "./watchlist-panel";
import { Button } from "./ui/button";
import { Card } from "./ui/card";

interface DashboardPageProps {
  lang: Language;
  watchlistIds?: string[];
  onToggleWatchlist?: (id: string) => void;
  onOpenAsteroid?: (id: string) => void;
  onOpenAsteroidPreview?: (id: string) => void;
  onOpenFlybys: () => void;
}

export function DashboardPage({
  lang,
  watchlistIds = [],
  onToggleWatchlist,
  onOpenAsteroid,
  onOpenFlybys,
}: DashboardPageProps) {
  const t = translations[lang];
  const [params] = useSearchParams();
  const focusId = params.get("focus");
  const [focusedObject, setFocusedObject] = useState<{ id: string } | null>(null);
  useEffect(() => {
    if (!focusId || !/^\d+$/.test(focusId)) return;
    let mounted = true;
    getAsteroidById(focusId).then(object => {
      if (mounted && object?.id === focusId) setFocusedObject(object);
    }).catch(() => {});
    return () => { mounted = false; };
  }, [focusId]);

  const [dashboardData, setDashboardData] = useState<DashboardResponse | null>(null);
  const [dashboard30Data, setDashboard30Data] = useState<DashboardResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sceneObjects = useMemo(() => {
    const objects = dashboardData?.objects ?? [];
    return focusedObject?.id === focusId ? [...objects.filter(item => item.id !== focusId), focusedObject] : objects;
  }, [dashboardData, focusedObject, focusId]);

  const loadDashboardData = useCallback(async (initialLoad = false) => {
    try {
      setError(null);

      if (initialLoad) {
        setIsLoading(true);
      } else {
        setIsRefreshing(true);
      }

      const data = await getDashboardData(undefined, undefined, !initialLoad,true);
      setDashboardData(data);

      try {
        const rangeData = await getDashboardRangeData(30, undefined, !initialLoad);
        setDashboard30Data(rangeData);
      } catch {
        setDashboard30Data(null);
      }
    } catch {
      setError("Could not load NASA NeoWs data.");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData(true);
  }, [loadDashboardData]);

  function getLocale() {
    return lang === "pl" ? "pl-PL" : "en-US";
  }

  function formatNumber(value: number, maximumFractionDigits = 0) {
    return new Intl.NumberFormat(getLocale(), {
      maximumFractionDigits,
    }).format(value);
  }

  function formatShortDate(value: string) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return value;
    }

    return date.toLocaleDateString(getLocale(), {
      month: "short",
      day: "numeric",
    });
  }

  function getObjectSubtext(object: DashboardNeoItem | null, metric: string) {
    if (!object) {
      return lang === "pl" ? "Brak danych" : "No data available";
    }

    return `${object.name} ${metric}`;
  }

  const hintNext7Days =
    lang === "pl"
      ? "Liczba obiektów NEO znalezionych przez NASA NeoWs w zakresie najbliższych 7 dni. Jeden obiekt może mieć zbliżenie w określonym dniu, ale nie oznacza to zagrożenia."
      : "Number of NEO objects found by NASA NeoWs within the next 7 days. A listed object has a close approach in this period, but it does not mean danger.";

  const hintNext30Days =
    lang === "pl"
      ? "Liczba obiektów NEO zebrana z kilku zapytań NASA NeoWs dla zakresu 30 dni. NASA feed działa krótkimi zakresami, więc backend łączy wyniki."
      : "Number of NEO objects collected from multiple NASA NeoWs requests for a 30-day range. The NASA feed works with short date ranges, so the backend combines results.";

  const hintClosest =
    lang === "pl"
      ? "Najbliższy przelot w aktualnym zestawie danych. LD oznacza lunar distance, czyli średnią odległość Ziemi od Księżyca."
      : "Closest flyby in the current dataset. LD means lunar distance, the average distance between Earth and the Moon.";

  const hintLargest =
    lang === "pl"
      ? "Największy obiekt w aktualnym zestawie danych. Średnica asteroidy jest zwykle szacowana, dlatego traktuj ją jako przybliżenie."
      : "Largest object in the current dataset. Asteroid diameter is usually estimated, so treat it as an approximate value.";

  const hintFastest =
    lang === "pl"
      ? "Najszybszy obiekt względem Ziemi podczas zbliżenia. To prędkość względna, a nie całkowita prędkość obiektu w kosmosie."
      : "Fastest object relative to Earth during close approach. This is relative velocity, not the object's total speed through space.";

  const hintPha =
    lang === "pl"
      ? "PHA oznacza potencjalnie niebezpieczną asteroidę. To nie znaczy, że obiekt uderzy w Ziemię — oznacza, że jest monitorowany ze względu na rozmiar i orbitę."
      : "PHA means Potentially Hazardous Asteroid. It does not mean the object will hit Earth — it means it is monitored because of its size and orbit.";

  if (isLoading) {
    return (
      <div className="flex min-h-[420px] items-center justify-center">
        <Card className="flex flex-col items-center gap-4 p-8 text-center backdrop-blur-xl">
          <RefreshCw className="h-8 w-8 animate-spin text-primary" />
          <div>
            <p className="text-lg font-semibold text-foreground">
              Loading NASA NeoWs data...
            </p>
            <p className="text-sm text-muted-foreground">
              Fetching real Near-Earth Object data from backend.
            </p>
          </div>
        </Card>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-[420px] items-center justify-center">
        <Card className="max-w-md p-8 text-center backdrop-blur-xl">
          <AlertTriangle className="mx-auto mb-4 h-10 w-10 text-destructive" />
          <h2 className="mb-2 text-xl font-semibold text-foreground">
            Data loading failed
          </h2>
          <p className="mb-5 text-sm text-muted-foreground">{error}</p>
          <Button onClick={() => loadDashboardData(false)}>
            <RefreshCw className="h-4 w-4" />
            Try again
          </Button>
        </Card>
      </div>
    );
  }

  if (!dashboardData) {
    return (
      <div className="flex min-h-[420px] items-center justify-center">
        <Card className="p-8 text-center backdrop-blur-xl">
          <p className="text-lg font-semibold text-foreground">
            No dashboard data available.
          </p>
        </Card>
      </div>
    );
  }

  const summary = dashboardData.summary;
  const closestObject = dashboardData.closestObject;
  const fastestObject = dashboardData.fastestObject;
  const largestObject = dashboardData.largestObject;

  const closestDistance = closestObject
    ? `${formatNumber(closestObject.missDistanceLunar, 2)} LD`
    : "—";

  const closestSubtext = closestObject
    ? `${closestObject.name} on ${formatShortDate(closestObject.closeApproachDate)}`
    : "No close approach data";

  const largestDiameter = largestObject
    ? `~${formatNumber(largestObject.diameterAverageMeters)} m`
    : "—";

  const largestSubtext = getObjectSubtext(largestObject, t.diameter);

  const fastestVelocity = fastestObject
    ? `${formatNumber(fastestObject.velocityKilometersPerSecond, 1)} km/s`
    : "—";

  const fastestSubtext = getObjectSubtext(fastestObject, t.velocity);

  return (
    <div>
      <section className="mb-12">
        <div className="mb-6 flex flex-col justify-between gap-5 lg:flex-row lg:items-start">
          <div className="min-w-0 flex-1">
            <h2 className="mb-3 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              {t.heroTitle}
            </h2>
            <p className="max-w-2xl leading-relaxed text-muted-foreground">
              {t.heroSubtitle}
            </p>
          </div>

          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:shrink-0 sm:gap-3">
            <Button
              variant="outline"
              className="h-auto min-h-10 min-w-0 px-2 py-2 sm:px-4"
              onClick={() => loadDashboardData(false)}
              disabled={isRefreshing}
            >
              <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
              {t.manualSync}
            </Button>

            <Button className="h-auto min-h-10 min-w-0 px-2 py-2 sm:px-4" onClick={onOpenFlybys}>
              <Rocket className="h-4 w-4" />
              {t.exploreFlybys}
            </Button>
          </div>
        </div>

        {dashboardData.status==="stale"&&<p role="status" className="mb-3 rounded-lg border border-amber-400/25 bg-amber-400/5 p-3 text-sm text-amber-200">{lang==="pl"?"NASA NeoWs jest niedostępne. Użyto ostatnio zapisanych danych archiwalnych.":"NASA NeoWs is unavailable. Showing the last archived data."}</p>}
        <OrbitalVisualization lang={lang} focusId={focusId} apiAsteroids={sceneObjects} watchedIds={watchlistIds} />
      </section>

      <section className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <StatsCard
          icon={Calendar}
          label={t.objectsNext7Days}
          value={summary.totalObjects}
          subtext={`NASA NeoWs: ${dashboardData.startDate} - ${dashboardData.endDate}`}
          hint={hintNext7Days}
        />

        <StatsCard
          icon={Calendar}
          label={t.objectsNext30Days}
          value={dashboard30Data?.summary.totalObjects ?? "—"}
          subtext={
            dashboard30Data
              ? `NASA NeoWs: ${dashboard30Data.startDate} - ${dashboard30Data.endDate}`
              : lang === "pl"
                ? "Agregacja 30 dni niedostępna"
                : "30-day aggregation unavailable"
          }
          hint={hintNext30Days}
        />

        <StatsCard
          icon={Maximize2}
          label={t.closestFlyby}
          value={closestDistance}
          subtext={closestSubtext}
          highlight
          hint={hintClosest}
        />

        <StatsCard
          icon={Globe}
          label={t.largestObject}
          value={largestDiameter}
          subtext={largestSubtext}
          hint={hintLargest}
        />

        <StatsCard
          icon={Zap}
          label={t.fastestObject}
          value={fastestVelocity}
          subtext={fastestSubtext}
          hint={hintFastest}
        />

        <StatsCard
          icon={AlertTriangle}
          label={t.potentiallyHazardous}
          value={summary.hazardousObjects}
          subtext={t.phaObjectsTracked}
          highlight
          hint={hintPha}
        />
      </section>

      <section className="mb-8 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card className="p-6 backdrop-blur-xl">
          <h3 className="mb-4 font-semibold text-foreground">
            {t.flybysOverTime}
          </h3>
          <FlybyChart data={dashboardData.dailyApproaches} />
        </Card>

        <Card className="p-6 backdrop-blur-xl">
          <h3 className="mb-4 font-semibold text-foreground">
            {t.distanceVsDate}
          </h3>
          <ScatterPlot objects={dashboardData.objects} />
        </Card>
      </section>

      <section className="mb-8">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-xl font-semibold text-foreground">
            {t.top10ClosestFlybys}
          </h3>
          <Button variant="ghost" size="sm" onClick={onOpenFlybys}>
            {t.viewAll}
          </Button>
        </div>

        <FlybyTable
          lang={lang}
          objects={dashboardData.objects}
          limit={10}
          sortByClosest
          watchlistIds={watchlistIds}
          onToggleWatch={onToggleWatchlist}
          onSelect={onOpenAsteroid}
        />
      </section>

      <section className="mb-8 grid grid-cols-1 gap-6 xl:grid-cols-2">
        <WatchlistPanel
          lang={lang}
          objects={dashboardData.objects}
          watchlistIds={watchlistIds}
          onOpenAsteroid={onOpenAsteroid}
        />

        <AlertsPanel lang={lang} objects={dashboardData.objects} />
      </section>
    </div>
  );
}
