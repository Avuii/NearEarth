import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  History,
  Mail,
  Radio,
  RefreshCw,
  Send,
  Settings,
  ShieldAlert,
} from "lucide-react";
import {
  checkEmailAlerts,
  previewAlertRules, sendTestAlert,
  getDashboardData,
  getEmailAlertHistory,
  getAlertSubscription,
  saveAlertSubscription,
  disableAlertSubscription,
  type AlertSubscription,
  type EmailAlertSettings,
  type AlertCheckResponse,
  type NeoAlert,
} from "../services/nearEarthApi";
import type { DashboardNeoItem, DashboardResponse } from "../types/dashboard";
import { type Language, translations } from "../lib/i18n";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Input } from "./ui/input";
import { NotificationFeed, publishAsteroidNotices, usePreferences } from "../features/monitoring-alerts";
import { Link } from "react-router-dom";
import { useApproachClock } from "./approach-status";

interface AlertsPageProps {
  lang: Language;
  section?: string;
}

type AlertLanguage = "pl" | "en";
type RuleId = "close" | "pha" | "large" | "speed" | "upcoming";
type NumericFilter = "maxDistanceLd" | "minDiameterMeters" | "minVelocityKmS";

const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const timeZones = [...new Set(["UTC", "Europe/Warsaw", browserTimeZone, ...(Intl.supportedValuesOf?.("timeZone") ?? [])])];
const defaultPreferences = {
  frequency: "daily" as "daily" | "weekly",
  deliveryTime: "09:00",
  timeZoneId: browserTimeZone,
  days: 7,
  objectQuery: "",
  hazardousOnly: false,
  maxDistanceLd: "",
  minDiameterMeters: "",
  minVelocityKmS: "",
  minimumKp: "",
  minimumRadioBlackout: "",
  minimumSolarRadiation: "",
  minimumGeomagneticStorm: "",
  alertMinimumVelocityKmS: "",
  alertUpcomingWithinDays: "",
};
const scaleLabels = {
  minimumRadioBlackout: { pl: "Zakłócenia radiowe (R)", en: "Radio blackouts (R)" },
  minimumSolarRadiation: { pl: "Burze radiacyjne (S)", en: "Solar radiation storms (S)" },
  minimumGeomagneticStorm: { pl: "Burze geomagnetyczne (G)", en: "Geomagnetic storms (G)" },
};
const scaleKeys = Object.keys(scaleLabels) as Array<keyof typeof scaleLabels>;
const filterLabels: Record<NumericFilter, Record<Language, string>> = {
  maxDistanceLd: { pl: "Maks. odległość (LD)", en: "Maximum distance (LD)" },
  minDiameterMeters: { pl: "Min. średnica (m)", en: "Minimum diameter (m)" },
  minVelocityKmS: { pl: "Min. prędkość (km/s)", en: "Minimum speed (km/s)" },
};

type AlertItem = {
  id: string;
  objectId: string;
  ruleId: RuleId;
  title: string;
  titlePL: string;
  description: string;
  descriptionPL: string;
  level: "medium" | "high" | "critical";
  time: string;
};

const copy = {
  en: {
    subtitle:
      "Email alert center for close approaches, PHA objects and monitoring thresholds.",
    configure: "Configure email alerts",
    allAlerts: "Current alerts",
    highPriority: "High priority",
    sentHistory: "Sent history",
    lastSent: "Last sent",
    recentAlerts: "Current NASA alerts",
    noAlerts: "No alerts for the current NASA data range.",
    emailTitle: "Email notifications",
    emailSubtitle:
      "Send email alerts when NASA NeoWs detects objects matching selected rules.",
    emailAddress: "Recipient email address",
    alertLanguage: "Alert language",
    alertRules: "Alert rules",
    thresholds: "Thresholds",
    safety: "Manual sending",
    veryCloseRule: "Very close NEO",
    largeRule: "Large NEO",
    phaRule: "NASA PHA flag",
    veryCloseDistance: "Very close distance",
    largeDiameter: "Large object diameter",
    maxEmails: "Max emails per check",
    sendButton: "Check and send email alerts",
    sending: "Checking alerts...",
    resultTitle: "Last email check",
    found: "alerts found",
    sent: "emails sent",
    skipped: "skipped",
    failed: "failed",
    historyTitle: "Sent email history",
    noHistory: "No sent email alerts yet.",
    deliveryHint:
      "Alerts are sent to the email address above. Previously sent alerts are skipped.",
    validationEmail: "Enter a valid email address.",
    errorGeneric: "Could not send email alerts.",
    enabled: "Enabled",
    disabled: "Disabled",
    automaticTitle: "Automatic email alerts",
    automaticHint: "Receive one digest with matching flybys and space weather observations at the scheduled time. The server skips empty digests.",
    enableAutomatic: "Save and enable automatic alerts",
    updateAutomatic: "Save rule changes",
    disableAutomatic: "Disable automatic alerts",
    savingAutomatic: "Saving settings...",
    automaticEnabled: "Enabled",
    automaticDisabled: "Disabled",
    daily: "Daily",
    weekly: "Weekly on Monday",
    frequency: "Frequency",
    deliveryTime: "Delivery time",
    timeZone: "Time zone",
    filters: "Additional filters",
    filterHint: "Each flyby must pass all filled filters and match at least one enabled rule.",
    objectQuery: "Object names or IDs, separated by commas",
    hazardousOnly: "Only objects flagged as PHA by NASA",
    days: "Days to look ahead",
    invalidFilters: "Enter a delivery time, positive thresholds, and a forecast range of 1–30 days.",
    lastAutomaticCheck: "Last check",
    lastAutomaticSend: "Last email sent",
    pendingCheck: "Waiting for the first check",
    noAutomaticSend: "No email sent yet",
    validationRules: "Enable at least one alert rule.",
    automaticError: "Could not update automatic email alerts.",
    activeRecipient: "Saved recipient",
  },
  pl: {
    subtitle:
      "Centrum alertów e-mail dla bliskich przelotów, obiektów PHA i progów monitorowania.",
    configure: "Konfiguruj alerty e-mail",
    allAlerts: "Aktualne alerty",
    highPriority: "Wysoki priorytet",
    sentHistory: "Historia wysyłek",
    lastSent: "Ostatnio wysłane",
    recentAlerts: "Aktualne alerty NASA",
    noAlerts: "Brak alertów dla aktualnego zakresu danych NASA.",
    emailTitle: "Powiadomienia e-mail",
    emailSubtitle:
      "Wysyłaj alerty e-mail, gdy NASA NeoWs wykryje obiekty spełniające wybrane reguły.",
    emailAddress: "Adres e-mail odbiorcy",
    alertLanguage: "Język alertu",
    alertRules: "Reguły alertów",
    thresholds: "Progi",
    safety: "Wysyłka ręczna",
    veryCloseRule: "Bardzo bliski obiekt NEO",
    largeRule: "Duży obiekt NEO",
    phaRule: "Flaga NASA PHA",
    veryCloseDistance: "Bardzo bliska odległość",
    largeDiameter: "Średnica dużego obiektu",
    maxEmails: "Maksymalnie maili na sprawdzenie",
    sendButton: "Sprawdź i wyślij alerty e-mail",
    sending: "Sprawdzanie alertów...",
    resultTitle: "Ostatnie sprawdzenie",
    found: "znalezionych alertów",
    sent: "wysłanych maili",
    skipped: "pominiętych",
    failed: "nieudanych",
    historyTitle: "Historia wysłanych alertów",
    noHistory: "Brak wysłanych alertów e-mail.",
    deliveryHint:
      "Alerty zostaną wysłane na podany adres e-mail. Wcześniej wysłane alerty są pomijane.",
    validationEmail: "Wpisz prawidłowy adres e-mail.",
    errorGeneric: "Nie udało się wysłać alertów e-mail.",
    enabled: "Włączone",
    disabled: "Wyłączone",
    automaticTitle: "Automatyczne alerty e-mail",
    automaticHint: "Otrzymasz jeden zbiorczy e-mail o ustalonej porze z pasującymi przelotami i obserwacjami pogody kosmicznej. Serwer pomija puste zestawienia.",
    enableAutomatic: "Zapisz i włącz automatyczne alerty",
    updateAutomatic: "Zapisz zmiany reguł",
    disableAutomatic: "Wyłącz automatyczne alerty",
    savingAutomatic: "Zapisywanie ustawień...",
    automaticEnabled: "Włączone",
    automaticDisabled: "Wyłączone",
    daily: "Codziennie",
    weekly: "Co tydzień w poniedziałek",
    frequency: "Częstotliwość",
    deliveryTime: "Godzina wysyłki",
    timeZone: "Strefa czasowa",
    filters: "Dodatkowe filtry",
    filterHint: "Przelot musi spełnić wszystkie uzupełnione filtry i co najmniej jedną włączoną regułę.",
    objectQuery: "Nazwy lub ID obiektów oddzielone przecinkami",
    hazardousOnly: "Tylko obiekty z oznaczeniem NASA PHA",
    days: "Liczba dni do przodu",
    invalidFilters: "Podaj godzinę wysyłki, dodatnie progi i zakres od 1 do 30 dni.",
    lastAutomaticCheck: "Ostatnie sprawdzenie",
    lastAutomaticSend: "Ostatni wysłany e-mail",
    pendingCheck: "Oczekuje na pierwsze sprawdzenie",
    noAutomaticSend: "Jeszcze nie wysłano maila",
    validationRules: "Włącz przynajmniej jedną regułę alertu.",
    automaticError: "Nie udało się zmienić ustawień automatycznych alertów.",
    activeRecipient: "Zapisany odbiorca",
  },
};

export function AlertsPage({ lang, section = "" }: AlertsPageProps) {
  const now = useApproachClock();
  const t = translations[lang];
  const c = copy[lang];
  const [preferences, setPreferences] = useState<typeof defaultPreferences>(()=>{try{return {...defaultPreferences,...JSON.parse(localStorage.getItem("nearearth-alert-rule-preferences")??"{}")};}catch{return defaultPreferences;}});
  const localMonitoring=usePreferences();
  const [preview,setPreview]=useState<Awaited<ReturnType<typeof previewAlertRules>>>();
  const [previewBusy,setPreviewBusy]=useState(false);
  const [previewError,setPreviewError]=useState(false);
  const [testResult,setTestResult]=useState("");
  const [historyError,setHistoryError]=useState(false);
  const [historyPage,setHistoryPage]=useState(1);
  const [historySort,setHistorySort]=useState("latest");
  useEffect(()=>{localStorage.setItem("nearearth-alert-rule-preferences",JSON.stringify(preferences));},[preferences]);

  function updatePreference<K extends keyof typeof defaultPreferences>(key: K, value: typeof defaultPreferences[K]) {
    setPreferences((current) => ({ ...current, [key]: value }));
  }

  const [dashboardData, setDashboardData] = useState<DashboardResponse | null>(
    null
  );
  const [email, setEmail] = useState(() => {
    return localStorage.getItem("nearearth-alert-email") ?? "";
  });
  const [alertLanguage, setAlertLanguage] = useState<AlertLanguage>(() => {
    const saved = localStorage.getItem("nearearth-alert-language");

    if (saved === "pl" || saved === "en") {
      return saved;
    }

    return lang;
  });
  const [enableVeryClose, setEnableVeryClose] = useState(() => {
    return localStorage.getItem("nearearth-alert-very-close") !== "false";
  });
  const [enableLargeObject, setEnableLargeObject] = useState(() => {
    return localStorage.getItem("nearearth-alert-large") !== "false";
  });
  const [enablePotentiallyHazardous, setEnablePotentiallyHazardous] = useState(
    () => {
      return localStorage.getItem("nearearth-alert-pha") !== "false";
    }
  );
  const [veryCloseMaxLd, setVeryCloseMaxLd] = useState(() => {
    return Number(localStorage.getItem("nearearth-alert-close-ld") ?? 5);
  });
  const [largeMinDiameterMeters, setLargeMinDiameterMeters] = useState(() => {
    return Number(localStorage.getItem("nearearth-alert-large-meter") ?? 300);
  });
  const [maxEmailsPerCheck, setMaxEmailsPerCheck] = useState(() => {
    return Number(localStorage.getItem("nearearth-alert-max-emails") ?? 1);
  });
  const [history, setHistory] = useState<NeoAlert[]>([]);
  const [historyCategory, setHistoryCategory] = useState("all");
  const filteredHistory = history.filter(alert => historyCategory === "all" ||
    (historyCategory === "weather") === Boolean(alert.observedAtUtc)).sort((a,b)=>(historySort === "latest" ? -1 : 1) * a.createdAtUtc.localeCompare(b.createdAtUtc));
  const [checkResult, setCheckResult] = useState<AlertCheckResponse | null>(
    null
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isChecking, setIsChecking] = useState(false);
  const [hasLoadError, setHasLoadError] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [subscriptionId, setSubscriptionId] = useState<string | null>(() => localStorage.getItem("nearearth-alert-subscription"));
  const [subscription, setSubscription] = useState<AlertSubscription | null>(null);
  const [isSavingSubscription, setIsSavingSubscription] = useState(false);
  const [subscriptionError, setSubscriptionError] = useState<string | null>(null);
  const subscriptionRevision = useRef(0);

  function getEmailSettings(): EmailAlertSettings {
    return {
      email: email.trim(), language: alertLanguage, enableVeryClose, enableLargeObject,
      enablePotentiallyHazardous, veryCloseMaxLd, largeMinDiameterMeters, maxEmailsPerCheck,
      ...preferences,
      deliveryTime: `${preferences.deliveryTime}:00`,
      maxDistanceLd: preferences.maxDistanceLd ? Number(preferences.maxDistanceLd) : null,
      minDiameterMeters: preferences.minDiameterMeters ? Number(preferences.minDiameterMeters) : null,
      minVelocityKmS: preferences.minVelocityKmS ? Number(preferences.minVelocityKmS) : null,
      minimumKp: preferences.minimumKp ? Number(preferences.minimumKp) : null,
      minimumRadioBlackout: preferences.minimumRadioBlackout ? Number(preferences.minimumRadioBlackout) : null,
      minimumSolarRadiation: preferences.minimumSolarRadiation ? Number(preferences.minimumSolarRadiation) : null,
      minimumGeomagneticStorm: preferences.minimumGeomagneticStorm ? Number(preferences.minimumGeomagneticStorm) : null,
      alertMinimumVelocityKmS: preferences.alertMinimumVelocityKmS ? Number(preferences.alertMinimumVelocityKmS) : null,
      alertUpcomingWithinDays: preferences.alertUpcomingWithinDays ? Number(preferences.alertUpcomingWithinDays) : null,
    };
  }

  function validateForm() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError(c.validationEmail);
      return false;
    }
    if (!enableVeryClose && !enableLargeObject && !enablePotentiallyHazardous && !preferences.minimumKp &&
        !preferences.alertMinimumVelocityKmS && !preferences.alertUpcomingWithinDays &&
        !scaleKeys.some(key => preferences[key])) {
      setFormError(c.validationRules);
      return false;
    }
    const thresholds = [veryCloseMaxLd, largeMinDiameterMeters,
      ...[preferences.maxDistanceLd, preferences.minDiameterMeters, preferences.minVelocityKmS,
        preferences.alertMinimumVelocityKmS].filter(Boolean).map(Number)];
    const kp = Number(preferences.minimumKp);
    if ((preferences.minimumKp && (!Number.isFinite(kp) || kp < 1 || kp > 9)) ||
        scaleKeys.some(key => preferences[key] && (!Number.isInteger(Number(preferences[key])) ||
          Number(preferences[key]) < 1 || Number(preferences[key]) > 5)) ||
        (preferences.alertUpcomingWithinDays && (!Number.isInteger(Number(preferences.alertUpcomingWithinDays)) ||
          Number(preferences.alertUpcomingWithinDays) < 1 || Number(preferences.alertUpcomingWithinDays) > preferences.days)) ||
        !preferences.deliveryTime || !Number.isInteger(preferences.days) ||
        preferences.days < 1 || preferences.days > 30 ||
        thresholds.some((value) => !Number.isFinite(value) || value <= 0)) {
      setFormError(c.invalidFilters);
      return false;
    }
    return true;
  }

  async function handleSaveSubscription(activate = true) {
    if (!validateForm()) return;
    try {
      subscriptionRevision.current++;
      setIsSavingSubscription(true);
      setFormError(null);
      const saved = await saveAlertSubscription(getEmailSettings(), subscriptionId ?? undefined, activate);
      localStorage.setItem("nearearth-alert-subscription", saved.id);
      setSubscriptionId(saved.id);
      setSubscription(saved);
      setSubscriptionError(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : c.automaticError);
    } finally {
      setIsSavingSubscription(false);
    }
  }

  async function handleDisableSubscription() {
    if (!subscriptionId) return;
    try {
      subscriptionRevision.current++;
      setIsSavingSubscription(true);
      setFormError(null);
      await disableAlertSubscription(subscriptionId);
      setSubscription((current) => current ? { ...current, enabled: false } : null);
      setSubscriptionError(null);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : c.automaticError);
    } finally {
      setIsSavingSubscription(false);
    }
  }

  useEffect(() => {
    if (!subscriptionId) return;
    let active = true;
    let initializeForm = true;
    async function refreshSubscription() {
      const revision = subscriptionRevision.current;
      try {
        const [saved, sentHistory] = await Promise.all([
          getAlertSubscription(subscriptionId!),
          getEmailAlertHistory().catch(() => null),
        ]);
        if (!active || revision !== subscriptionRevision.current) return;
        setSubscription(saved);
        setSubscriptionError(null);
        if (sentHistory) setHistory(sentHistory);
        if (!saved) {
          localStorage.removeItem("nearearth-alert-subscription");
          setSubscriptionId(null);
        } else if (initializeForm) {
          const settings = saved.settings;
          setEmail(settings.email);
          setAlertLanguage(settings.language);
          setEnableVeryClose(settings.enableVeryClose);
          setEnableLargeObject(settings.enableLargeObject);
          setEnablePotentiallyHazardous(settings.enablePotentiallyHazardous);
          setVeryCloseMaxLd(settings.veryCloseMaxLd);
          setLargeMinDiameterMeters(settings.largeMinDiameterMeters);
          setMaxEmailsPerCheck(settings.maxEmailsPerCheck);
          setPreferences({
            frequency: settings.frequency ?? "daily",
            deliveryTime: settings.deliveryTime?.slice(0, 5) ?? "09:00",
            timeZoneId: settings.timeZoneId ?? browserTimeZone,
            days: settings.days,
            objectQuery: settings.objectQuery ?? "",
            hazardousOnly: settings.hazardousOnly ?? false,
            maxDistanceLd: settings.maxDistanceLd?.toString() ?? "",
            minDiameterMeters: settings.minDiameterMeters?.toString() ?? "",
            minVelocityKmS: settings.minVelocityKmS?.toString() ?? "",
            minimumKp: settings.minimumKp?.toString() ?? "",
            minimumRadioBlackout: settings.minimumRadioBlackout?.toString() ?? "",
            minimumSolarRadiation: settings.minimumSolarRadiation?.toString() ?? "",
            minimumGeomagneticStorm: settings.minimumGeomagneticStorm?.toString() ?? "",
            alertMinimumVelocityKmS: settings.alertMinimumVelocityKmS?.toString() ?? "",
            alertUpcomingWithinDays: settings.alertUpcomingWithinDays?.toString() ?? "",
          });
          initializeForm = false;
        }
      } catch (err) {
        if (active && revision === subscriptionRevision.current) setSubscriptionError(err instanceof Error ? err.message : "Could not load automatic email alerts");
      }
    }
    void refreshSubscription();
    const timer = window.setInterval(refreshSubscription, 15_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [subscriptionId]);

  async function loadData() {
    try {
      setIsLoading(true);
      setHasLoadError(false);

      const start=new Date().toISOString().slice(0,10);
      const end=new Date(Date.parse(start)+6*86400000).toISOString().slice(0,10);
      const data = await getDashboardData(start,end,false,true);
      setDashboardData(data);

    } catch {
      setHasLoadError(true);
    } finally {
      setIsLoading(false);
    }
  }

  async function refreshHistory() {
    try {
      const alertHistory = await getEmailAlertHistory();
      setHistory(alertHistory);setHistoryError(false);
    } catch {
      setHistoryError(true);
    }
  }

  async function handleSendAlerts() {
    if (!validateForm()) return;

    try {
      setIsChecking(true);
      setFormError(null);
      setCheckResult(null);

      const result = await checkEmailAlerts(getEmailSettings());

      setCheckResult(result);
      await refreshHistory();
    } catch (err) {
      if (err instanceof Error) {
        setFormError(err.message || c.errorGeneric);
      } else {
        setFormError(c.errorGeneric);
      }
    } finally {
      setIsChecking(false);
    }
  }

  useEffect(() => {
    if (!section) void loadData();
    if (section==="history") void refreshHistory();
  }, [section]);

  useEffect(() => {
    localStorage.setItem("nearearth-alert-email", email);
  }, [email]);

  useEffect(() => {
    localStorage.setItem("nearearth-alert-language", alertLanguage);
  }, [alertLanguage]);

  useEffect(() => {
    localStorage.setItem("nearearth-alert-very-close", String(enableVeryClose));
  }, [enableVeryClose]);

  useEffect(() => {
    localStorage.setItem("nearearth-alert-large", String(enableLargeObject));
  }, [enableLargeObject]);

  useEffect(() => {
    localStorage.setItem(
      "nearearth-alert-pha",
      String(enablePotentiallyHazardous)
    );
  }, [enablePotentiallyHazardous]);

  useEffect(() => {
    localStorage.setItem("nearearth-alert-close-ld", String(veryCloseMaxLd));
  }, [veryCloseMaxLd]);

  useEffect(() => {
    localStorage.setItem(
      "nearearth-alert-large-meter",
      String(largeMinDiameterMeters)
    );
  }, [largeMinDiameterMeters]);

  useEffect(() => {
    localStorage.setItem(
      "nearearth-alert-max-emails",
      String(maxEmailsPerCheck)
    );
  }, [maxEmailsPerCheck]);

  const currentAlerts = useMemo(() => {
    const terms = preferences.objectQuery.toLowerCase().split(",").map((term) => term.trim()).filter(Boolean);
    const objects = (dashboardData?.objects ?? []).filter((item) =>
      (!preferences.hazardousOnly || item.isPotentiallyHazardous) &&
      (!preferences.maxDistanceLd || item.missDistanceLunar <= Number(preferences.maxDistanceLd)) &&
      (!preferences.minDiameterMeters || item.diameterAverageMeters >= Number(preferences.minDiameterMeters)) &&
      (!preferences.minVelocityKmS || item.velocityKilometersPerSecond >= Number(preferences.minVelocityKmS)) &&
      (!terms.length || terms.some((term) => item.id.toLowerCase() === term || item.name.toLowerCase().includes(term)))
    );
    return buildAlerts(objects, {
      enableVeryClose,
      enableLargeObject,
      enablePotentiallyHazardous,
      veryCloseMaxLd,
      largeMinDiameterMeters,
      alertMinimumVelocityKmS: preferences.alertMinimumVelocityKmS ? Number(preferences.alertMinimumVelocityKmS) : null,
      alertUpcomingWithinDays: preferences.alertUpcomingWithinDays ? Number(preferences.alertUpcomingWithinDays) : null,
    }, now);
  }, [
    dashboardData,
    preferences,
    enableVeryClose,
    enableLargeObject,
    enablePotentiallyHazardous,
    veryCloseMaxLd,
    largeMinDiameterMeters,
    now,
  ]);

  useEffect(()=>{if(!section&&dashboardData&&dashboardData.status!=="stale")publishAsteroidNotices(currentAlerts.map(alert=>({...alert,high:alert.level==="high"||alert.level==="critical"})));},[section,dashboardData,currentAlerts]);
  async function checkMatches(){setPreviewBusy(true);setPreviewError(false);try{setPreview(await previewAlertRules(getEmailSettings()));}catch{setPreviewError(true);}finally{setPreviewBusy(false);}}
  const highPriority = currentAlerts.filter(
    (alert) => alert.level === "high" || alert.level === "critical"
  ).length;

  const failedCount =
    checkResult?.results.filter((item) => !item.success && !item.skipped)
      .length ?? 0;

  return (
    <div className="space-y-8">
      <section className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <Badge variant="warning" className="mb-3">
            <Radio className="h-3.5 w-3.5" />
            {t.alertStream}
          </Badge>

          <h2 className="text-3xl font-semibold tracking-tight text-foreground">
            {section==="rules"?(lang==="pl"?"Reguły monitoringu":"Monitoring rules"):section==="subscriptions"?(lang==="pl"?"Subskrypcje":"Subscriptions"):section==="history"?(lang==="pl"?"Historia powiadomień":"Notification history"):(lang==="pl"?"Centrum alertów":"Notification center")}
          </h2>

          <p className="mt-2 max-w-2xl text-muted-foreground">
            {lang==="pl"?"Monitorowanie obiektów i pogody kosmicznej oraz dostarczanie powiadomień.":"Monitor orbital objects and space weather, and manage notification delivery."}
          </p>
        </div>

        {!section && <Link className="lab-view-button" to="/alerts/rules"><Settings className="size-4"/>{lang==="pl"?"Reguły":"Rules"}</Link>}
      </section>

      {!section && <><section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric label={lang==="pl"?"Nieprzeczytane":"Unread"} value={localMonitoring.notices.filter(item=>!item.read).length}/>
        <Metric label={c.highPriority} value={hasLoadError||isLoading||!dashboardData||dashboardData.status==="stale"?"—":highPriority}/>
        <Metric label={lang==="pl"?"Aktywne reguły":"Active rules"} value={[enableVeryClose,enableLargeObject,enablePotentiallyHazardous,!!preferences.alertMinimumVelocityKmS,!!preferences.alertUpcomingWithinDays,!!preferences.minimumKp,...scaleKeys.map(key=>!!preferences[key]),localMonitoring.minimumKp!==null].filter(Boolean).length}/>
        <Metric label={lang==="pl"?"Subskrypcja":"Subscription"} value={subscriptionError?"—":subscription?.enabled?c.enabled:subscriptionId&&!subscription?"—":c.disabled}/>
      </section><Card className="solar-panel"><h3 className="font-semibold">{lang==="pl"?"Status monitorowania źródeł":"Source monitoring status"}</h3><p className="text-sm text-muted-foreground">NASA NeoWs · {isLoading?(lang==="pl"?"Ładowanie":"Loading"):(hasLoadError||!dashboardData)?(lang==="pl"?"Niedostępne źródło":"Source unavailable"):dashboardData?.status==="stale"?(lang==="pl"?"Dane archiwalne (nieaktualne)":"Stale archived data"):(lang==="pl"?"Dostępne":"Available")}</p>{(hasLoadError||dashboardData?.status==="stale")&&<Button size="sm" variant="outline" onClick={loadData}>{lang==="pl"?"Ponów":"Retry"}</Button>}<p className="text-xs text-muted-foreground">{lang==="pl"?"Dopasowania NASA są warunkami monitoringu, a nie prognozą kolizji. Kp i zaplanowane przeloty są sprawdzane podczas otwartej aplikacji.":"NASA matches are monitoring conditions; collision probability is not evaluated. Kp and scheduled passes are checked while the app is open."}</p></Card><NotificationFeed lang={lang}/></>}

      {(section==="rules"||section==="subscriptions") && <section className="max-w-4xl">
        <Card
          id="email-alerts"
          className="scroll-mt-48 border-white/10 bg-black/70 p-4 sm:p-6 md:scroll-mt-32 xl:scroll-mt-24 backdrop-blur-xl"
        >
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <h3 className="flex items-center gap-2 text-lg font-semibold text-foreground">
                <Mail className="h-5 w-5 text-primary" />
                {section==="rules"?(lang==="pl"?"Reguły powiadomień e-mail":"Email monitoring rules"):c.emailTitle}
              </h3>

              <p className="mt-1 text-sm text-muted-foreground">
                {section==="rules"?c.filterHint:c.emailSubtitle}
              </p>
            </div>

            <Badge variant="success">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Email
            </Badge>
          </div>

          <div className="space-y-5">
            {section==="subscriptions"&&<><div className="grid gap-3 sm:grid-cols-2"><Card className="solar-panel"><h3>{lang==="pl"?"W aplikacji":"In app"}</h3><p className="text-xs">{lang==="pl"?"Monitoring podczas otwartej aplikacji":"Monitoring while the app is open"}</p><Link className="text-cyan-300" to="/alerts/rules">{lang==="pl"?"Konfiguruj":"Configure"}</Link></Card><Card className="solar-panel"><h3>{lang==="pl"?"Przeglądarkowe":"Browser push"}</h3><p className="text-xs">{lang==="pl"?"Brak infrastruktury push":"Push infrastructure unavailable"}</p></Card></div><div>
              <label htmlFor="alert-recipient" className="mb-2 block text-sm font-medium text-foreground">
                {c.emailAddress}
              </label>

              <Input
                id="alert-recipient"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@example.com"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-foreground">
                {c.alertLanguage}
              </label>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setAlertLanguage("en")}
                  className={`rounded-xl border px-4 py-3 text-sm transition ${
                    alertLanguage === "en"
                      ? "border-cyan-300/50 bg-cyan-300/15 text-cyan-100"
                      : "border-white/10 bg-white/[0.035] text-muted-foreground hover:bg-white/[0.06]"
                  }`}
                >
                  English
                </button>

                <button
                  type="button"
                  onClick={() => setAlertLanguage("pl")}
                  className={`rounded-xl border px-4 py-3 text-sm transition ${
                    alertLanguage === "pl"
                      ? "border-cyan-300/50 bg-cyan-300/15 text-cyan-100"
                      : "border-white/10 bg-white/[0.035] text-muted-foreground hover:bg-white/[0.06]"
                  }`}
                >
                  Polski
                </button>
              </div>
            </div>

            </>}
            {section==="rules"&&<><div>
              <p className="mb-3 text-sm font-medium text-foreground">
                {lang==="pl"?"Asteroidy":"Asteroids"}
              </p>

              <div className="space-y-2">
                <RuleToggle
                  label={c.veryCloseRule}
                  checked={enableVeryClose}
                  onChange={setEnableVeryClose}
                />

                <RuleToggle
                  label={c.largeRule}
                  checked={enableLargeObject}
                  onChange={setEnableLargeObject}
                />

                <RuleToggle
                  label={c.phaRule}
                  checked={enablePotentiallyHazardous}
                  onChange={setEnablePotentiallyHazardous}
                />
              </div>
            </div>

            <div>
              <p className="mb-3 text-sm font-medium text-foreground">
                {c.thresholds}
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <NumberField
                  label={`${c.veryCloseDistance} (LD)`}
                  value={veryCloseMaxLd}
                  min={1}
                  max={50}
                  step={1}
                  onChange={setVeryCloseMaxLd}
                />

                <NumberField
                  label={`${c.largeDiameter} (m)`}
                  value={largeMinDiameterMeters}
                  min={50}
                  max={5000}
                  step={50}
                  onChange={setLargeMinDiameterMeters}
                />
              </div>
            </div>

            <details className="solar-panel"><summary className="cursor-pointer font-semibold">{c.filters}</summary>
              <p className="text-sm text-muted-foreground">{c.filterHint}</p>
              <label className="block space-y-1 text-sm text-muted-foreground">
                <span>{c.objectQuery}</span>
                <Input value={preferences.objectQuery} maxLength={100} onChange={(event) => updatePreference("objectQuery", event.target.value)} />
              </label>
              <RuleToggle label={c.hazardousOnly} checked={preferences.hazardousOnly} onChange={(value) => updatePreference("hazardousOnly", value)} />
              <div className="grid gap-3 sm:grid-cols-2">
                {(Object.keys(filterLabels) as NumericFilter[]).map((key) => (
                  <label key={key} className="block space-y-1 text-sm text-muted-foreground">
                    <span>{filterLabels[key][lang]}</span>
                    <Input type="number" min="0" step="any" value={preferences[key]} onChange={(event) => updatePreference(key, event.target.value)} />
                  </label>
                ))}
                <NumberField label={c.days} value={preferences.days} min={1} max={30} step={1} onChange={(value) => updatePreference("days", value)} />
              </div>
            </details>

            <fieldset className="space-y-2 rounded-xl border border-border p-4">
              <legend className="px-2 text-sm font-medium">{lang === "pl" ? "Dodatkowe reguły asteroid" : "Additional asteroid rules"}</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1 text-sm text-muted-foreground">
                  <span>{lang === "pl" ? "Alert od prędkości (km/s)" : "Alert minimum speed (km/s)"}</span>
                  <Input type="number" min="0.01" step="any" value={preferences.alertMinimumVelocityKmS}
                    onChange={event => updatePreference("alertMinimumVelocityKmS", event.target.value)} />
                </label>
                <label className="space-y-1 text-sm text-muted-foreground">
                  <span>{lang === "pl" ? "Alert o przelocie w ciągu dni" : "Alert for approach within days"}</span>
                  <Input type="number" min={1} max={preferences.days} step={1} value={preferences.alertUpcomingWithinDays}
                    onChange={event => updatePreference("alertUpcomingWithinDays", event.target.value)} />
                </label>
              </div>
              <p className="text-xs text-muted-foreground">{lang === "pl" ? "Puste pola wyłączają reguły. Czas przelotu musi być znany i mieścić się w wybranym zakresie danych." : "Leave fields blank to disable the rules. Encounter time must be known and within the selected data window."}</p>
            </fieldset>

            <div className="rounded-xl border border-cyan-300/15 bg-cyan-300/5 p-4 text-sm leading-relaxed text-muted-foreground">
              {c.deliveryHint}
            </div>

            <div className="space-y-3 rounded-xl border border-cyan-300/20 bg-cyan-300/5 p-4">
              <label className="block max-w-xs space-y-1 text-sm text-muted-foreground">
                <span>{lang === "pl" ? "Próg Kp w e-mailach automatycznych" : "Kp threshold for scheduled email"}</span>
                <Input type="number" min={1} max={9} step="any" value={preferences.minimumKp}
                  placeholder={lang === "pl" ? "Wyłączony" : "Off"}
                  onChange={event => updatePreference("minimumKp", event.target.value)} />
              </label>
              <p className="text-xs text-muted-foreground">{lang === "pl"
                ? "Puste pole wyłącza regułę. W zaplanowanej porze sprawdzamy najnowszy szacunek NOAA SWPC z ostatnich 6 godzin."
                : "Leave blank to disable the rule. At your scheduled time, the server checks the latest NOAA SWPC estimate from the past six hours."}</p>
              <div className="grid gap-3 sm:grid-cols-3">
                {scaleKeys.map(key => <label key={key} className="block space-y-1 text-sm text-muted-foreground">
                  <span>{scaleLabels[key][lang]}</span>
                  <select className="block h-10 w-full rounded-lg border border-border bg-background px-2 text-foreground"
                    value={preferences[key]} onChange={event => updatePreference(key, event.target.value)}>
                    <option value="">{lang === "pl" ? "Wyłączony" : "Off"}</option>
                    {[1, 2, 3, 4, 5].map(level => <option key={level} value={level}>{level}+</option>)}
                  </select>
                </label>)}
              </div>
              <p className="text-xs text-muted-foreground">{lang === "pl"
                ? "Reguły R/S/G sprawdzają obserwacje NOAA, maksymalnie jeden e-mail na poziom skali dziennie."
                : "R/S/G rules use NOAA observations, with at most one email per scale level per UTC day."}</p>
              </div>
              <div className="flex flex-wrap gap-2"><Button onClick={()=>void checkMatches()} disabled={previewBusy}>{lang==="pl"?"Sprawdź dopasowania":"Check matches"}</Button><Button variant="outline" onClick={()=>subscriptionId&&email?void handleSaveSubscription(subscription?.enabled??false):setTestResult(lang==="pl"?"Reguły zapisano lokalnie.":"Rules saved locally.")}>{lang==="pl"?"Zapisz reguły e-mail":"Save email rules"}</Button></div>{previewError&&<p role="alert">{lang==="pl"?"Nie udało się sprawdzić reguł.":"Could not preview rules."}</p>}{preview&&<Card className="solar-panel"><h3>{lang==="pl"?"Dopasowania":"Matches"} · {preview.alerts.length}</h3>{Object.entries(preview.sources).map(([name,status])=><p className="text-xs text-muted-foreground" key={name}>{name} · {status}</p>)}{preview.alerts.slice(0,30).map(alert=><HistoryItem key={alert.alertId} alert={alert} lang={lang} isPreview/>)}</Card>}<p className="text-xs text-muted-foreground">{lang==="pl"?"Obserwowane asteroidy: wpisz ich ID w filtrze. Przeloty satelitów: ustaw przypomnienia w planerze. Automatyczne reguły CME i SEP pozostają niedostępne.":"Watched asteroids: enter their IDs in the filter. Satellite passes: schedule reminders in the planner. Automatic CME and SEP rules are unavailable."}</p></>}
              {section==="subscriptions"&&<div className="solar-panel"><div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium text-foreground">{c.automaticTitle}</p>
                <Badge variant={subscription?.enabled ? "success" : "outline"}>
                  {subscription?.enabled ? c.automaticEnabled : c.automaticDisabled}
                </Badge>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">{c.automaticHint}</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="min-w-0 space-y-1 text-sm text-muted-foreground">
                  <span>{c.frequency}</span>
                  <select className="block h-10 w-full rounded-lg border border-border bg-background px-2 text-foreground"
                    value={preferences.frequency}
                    onChange={(event) => updatePreference("frequency", event.target.value === "weekly" ? "weekly" : "daily")}>
                    <option value="daily">{c.daily}</option>
                    <option value="weekly">{c.weekly}</option>
                  </select>
                </label>
                <label className="min-w-0 space-y-1 text-sm text-muted-foreground">
                  <span>{c.deliveryTime}</span>
                  <Input type="time" value={preferences.deliveryTime} onChange={(event) => updatePreference("deliveryTime", event.target.value)} />
                </label>
                <label className="min-w-0 space-y-1 text-sm text-muted-foreground sm:col-span-2">
                  <span>{c.timeZone}</span>
                  <select className="block h-10 w-full rounded-lg border border-border bg-background px-2 text-foreground"
                    value={preferences.timeZoneId} onChange={(event) => updatePreference("timeZoneId", event.target.value)}>
                    {(!timeZones.includes(preferences.timeZoneId) ? [preferences.timeZoneId, ...timeZones] : timeZones).map((zone) =>
                      <option key={zone}>{zone}</option>
                    )}
                  </select>
                </label>
              </div>
              {subscription && (
                <div className="space-y-1 break-all text-xs text-muted-foreground" role="status">
                  <p>{c.activeRecipient}: {subscription.settings.email}</p>
                  <p>{subscription.settings.frequency === "weekly" ? c.weekly : c.daily} · {subscription.settings.deliveryTime?.slice(0, 5) ?? "09:00"} · {subscription.settings.timeZoneId ?? "Europe/Warsaw"}</p>
                  <p>{c.lastAutomaticCheck}: {subscription.lastCheckedAtUtc
                    ? new Date(subscription.lastCheckedAtUtc).toLocaleString(lang === "pl" ? "pl-PL" : "en-US") : c.pendingCheck}</p>
                  <p>{c.lastAutomaticSend}: {subscription.lastSentAtUtc
                    ? new Date(subscription.lastSentAtUtc).toLocaleString(lang === "pl" ? "pl-PL" : "en-US") : c.noAutomaticSend}</p>
                </div>
              )}
              {(subscription?.lastError || subscriptionError) && (
                <p role="alert" className="text-sm text-red-200">{subscription?.lastError || subscriptionError}</p>
              )}
              <Button className="w-full" onClick={()=>void handleSaveSubscription(true)} disabled={isSavingSubscription || isChecking}>
                {isSavingSubscription ? <RefreshCw className="h-4 w-4 animate-spin" /> : <Settings className="h-4 w-4" />}
                {isSavingSubscription ? c.savingAutomatic : subscription?.enabled ? c.updateAutomatic : c.enableAutomatic}
              </Button>
              <Button variant="outline" onClick={()=>void handleSaveSubscription(subscription?.enabled??false)} disabled={isSavingSubscription}>{lang==="pl"?"Zapisz ustawienia":"Save settings"}</Button>
              {subscription?.nextCheckAtUtc&&<p className="text-xs text-muted-foreground">{lang==="pl"?"Następne sprawdzenie":"Next check"} · {new Date(subscription.nextCheckAtUtc).toLocaleString(lang)}</p>}
              {subscriptionId&&<Button variant="outline" onClick={async()=>{setTestResult("");try{const result=await sendTestAlert(subscriptionId);setTestResult(result.success?(lang==="pl"?"Przekazano wiadomość do usługi pocztowej.":"Accepted by mail service."):result.message);}catch(error){setTestResult(String(error));}}}>{lang==="pl"?"Wyślij test do zapisanego odbiorcy":"Send test to saved recipient"}</Button>}
              <details><summary className="cursor-pointer">{lang==="pl"?"Podgląd wiadomości":"Email preview"}</summary><p className="text-sm text-muted-foreground">{lang==="pl"?"NearEarth — zbiorcze powiadomienia z dopasowanymi regułami i źródłami.":"NearEarth — monitoring digest with matched rules and sources."}</p><Link className="text-cyan-300" to="/alerts/rules">{lang==="pl"?"Zobacz reguły i dopasowania":"See rules and matches"}</Link></details>
              {subscription?.enabled && (
                <Button variant="outline" className="w-full" onClick={handleDisableSubscription} disabled={isSavingSubscription || isChecking}>
                  {c.disableAutomatic}
                </Button>
              )}
            </div>}

            {testResult&&<p role="status">{testResult}</p>}
            {formError && (
              <div className="rounded-xl border border-red-400/20 bg-red-500/10 p-4 text-sm text-red-200">
                {formError}
              </div>
            )}

            {section==="subscriptions"&&<><fieldset className="min-w-0 space-y-3">
              <legend className="text-sm font-medium text-foreground">{c.safety}</legend>
              <NumberField label={c.maxEmails} value={maxEmailsPerCheck} min={1} max={20} step={1} onChange={setMaxEmailsPerCheck} />
              <Button
                className="h-auto min-h-10 w-full py-2"
                onClick={handleSendAlerts}
                disabled={isChecking || isSavingSubscription || (!enableVeryClose && !enableLargeObject && !enablePotentiallyHazardous &&
                  !preferences.alertMinimumVelocityKmS && !preferences.alertUpcomingWithinDays)}
              >
                {isChecking ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {isChecking ? c.sending : c.sendButton}
              </Button>
            </fieldset>

            {checkResult && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.035] p-4">
                <p className="mb-3 font-medium text-foreground">
                  {c.resultTitle}
                </p>

                <div className="grid grid-cols-2 gap-3 text-sm">
                  <ResultItem
                    label={c.found}
                    value={checkResult.totalAlertsFound}
                  />

                  <ResultItem label={c.sent} value={checkResult.sentCount} />

                  <ResultItem
                    label={c.skipped}
                    value={checkResult.skippedCount}
                  />

                  <ResultItem label={c.failed} value={failedCount} />
                </div>

                {failedCount > 0 && (
                  <div role="alert" className="mt-3 rounded-xl border border-red-400/20 bg-red-500/10 p-3 text-sm text-red-200">
                    {[...new Set(checkResult.results.filter((item) => !item.success && !item.skipped).map((item) => item.message))].map((message) => (
                      <p key={message}>{message}</p>
                    ))}
                  </div>
                )}
              </div>
            )}</>}
          </div>
        </Card>
      </section>}

      {section === "history" && <section><NotificationFeed lang={lang}/>
        <Card className="border-white/10 bg-black/70 p-6 backdrop-blur-xl">
          <div className="mb-5 flex items-center justify-between gap-4">
            <div>
              <h3 className="flex items-center gap-2 text-lg font-semibold text-foreground">
                <History className="h-5 w-5 text-primary" />
                {c.historyTitle}
              </h3>

              <p className="mt-1 text-sm text-muted-foreground">
                {lang === "pl"
                  ? "Historia wysłanych alertów e-mail."
                  : "Sent email alert history."}
              </p>
            </div>

            <Button variant="outline" size="sm" onClick={refreshHistory}>
              <RefreshCw className="h-4 w-4" />
              Refresh
            </Button>
          </div>

          {history.length > 0 && <label className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
            {lang === "pl" ? "Kategoria" : "Category"}
            <select className="rounded border border-border bg-background p-2"
              value={historyCategory} onChange={event => {setHistoryCategory(event.target.value);setHistoryPage(1);}}>
              <option value="all">{lang === "pl" ? "Wszystkie" : "All"}</option>
              <option value="asteroid">{lang === "pl" ? "Asteroidy" : "Asteroids"}</option>
              <option value="weather">{lang === "pl" ? "Pogoda kosmiczna" : "Space weather"}</option>
            </select>
          </label>}
          {history.length > 0 && <select aria-label={lang === "pl" ? "Sortowanie historii" : "History sort"} className="mb-3 rounded border border-border bg-background p-2 text-sm" value={historySort} onChange={event => {setHistorySort(event.target.value);setHistoryPage(1);}}><option value="latest">{lang === "pl" ? "Najnowsze" : "Latest"}</option><option value="oldest">{lang === "pl" ? "Najstarsze" : "Oldest"}</option></select>}
          {historyError?<p role="alert">{lang==="pl"?"Historia niedostępna":"History unavailable"}</p>:filteredHistory.length === 0 ? (
            <div className="rounded-xl border border-white/10 bg-white/[0.035] p-5 text-sm text-muted-foreground">
              {c.noHistory}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {filteredHistory.slice((historyPage-1)*10,historyPage*10).map((alert, index) => (
                <HistoryItem key={alert.alertId + ":" + index} alert={alert} lang={lang} />
              ))}
            </div>
          )}
          {filteredHistory.length>10&&<div className="flex gap-2 mt-3"><Button size="sm" disabled={historyPage<=1} onClick={()=>setHistoryPage(v=>v-1)}>←</Button><span>{historyPage}/{Math.ceil(filteredHistory.length/10)}</span><Button size="sm" disabled={historyPage*10>=filteredHistory.length} onClick={()=>setHistoryPage(v=>v+1)}>→</Button></div>}
        </Card>
      </section>}
    </div>
  );
}

function buildAlerts(
  objects: DashboardNeoItem[],
  settings: {
    enableVeryClose: boolean;
    enableLargeObject: boolean;
    enablePotentiallyHazardous: boolean;
    veryCloseMaxLd: number;
    largeMinDiameterMeters: number;
    alertMinimumVelocityKmS: number | null;
    alertUpcomingWithinDays: number | null;
  },
  now: number
): AlertItem[] {
  const result: AlertItem[] = [];

  for (const item of objects) {
    if (settings.alertMinimumVelocityKmS !== null && settings.alertMinimumVelocityKmS > 0 &&
        item.velocityKilometersPerSecond >= settings.alertMinimumVelocityKmS) {
      result.push({ id: "speed-" + item.id+"-"+item.closeApproachDate, objectId:item.id, ruleId: "speed", title: "High relative velocity",
        titlePL: "Duża prędkość względna", description: item.name, descriptionPL: item.name,
        level: "medium", time: formatDate(item.closeApproachDate) });
    }
    if (settings.alertUpcomingWithinDays !== null && item.closeApproachEpochMs &&
        item.closeApproachEpochMs > now && item.closeApproachEpochMs <= now + settings.alertUpcomingWithinDays * 86400000) {
      result.push({ id: "upcoming-" + item.id+"-"+item.closeApproachDate, objectId:item.id, ruleId: "upcoming", title: "Upcoming approach",
        titlePL: "Nadchodzący przelot", description: item.name, descriptionPL: item.name,
        level: "medium", time: formatDate(item.closeApproachDate) });
    }
  }

  if (settings.enableVeryClose) {
    objects
      .filter((item) => item.missDistanceLunar <= settings.veryCloseMaxLd)
      .sort((a, b) => a.missDistanceLunar - b.missDistanceLunar)
      .forEach((item) => {
        result.push({
          id: `close-${item.id}-${item.closeApproachDate}`, objectId:item.id,
          ruleId: "close",
          title: `Close approach below ${settings.veryCloseMaxLd} LD`,
          titlePL: `Bliskie zbliżenie poniżej ${settings.veryCloseMaxLd} LD`,
          description: `${item.name} will pass at ${formatNumber(
            item.missDistanceLunar,
            2
          )} lunar distances.`,
          descriptionPL: `${item.name} minie Ziemię w odległości ${formatNumber(
            item.missDistanceLunar,
            2
          )} LD.`,
          level: item.missDistanceLunar <= 3 ? "high" : "medium",
          time: formatDate(item.closeApproachDate),
        });
      });
  }

  if (settings.enablePotentiallyHazardous) {
    objects
      .filter((item) => item.isPotentiallyHazardous)
      .sort((a, b) => a.missDistanceLunar - b.missDistanceLunar)
      .forEach((item) => {
        result.push({
          id: `pha-${item.id}-${item.closeApproachDate}`, objectId:item.id,
          ruleId: "pha",
          title: "PHA object detected",
          titlePL: "Wykryto obiekt PHA",
          description: `${item.name} is marked by NASA as potentially hazardous.`,
          descriptionPL: `${item.name} jest oznaczony przez NASA jako potencjalnie niebezpieczny.`,
          level: "high",
          time: formatDate(item.closeApproachDate),
        });
      });
  }

  if (settings.enableLargeObject) {
    objects
      .filter(
        (item) =>
          item.diameterAverageMeters >= settings.largeMinDiameterMeters
      )
      .sort((a, b) => b.diameterAverageMeters - a.diameterAverageMeters)
      .forEach((item) => {
        result.push({
          id: `large-${item.id}-${item.closeApproachDate}`, objectId:item.id,
          ruleId: "large",
          title: "Large diameter object",
          titlePL: "Obiekt o dużej średnicy",
          description: `${item.name} has an estimated diameter of about ${formatNumber(
            item.diameterAverageMeters,
            0
          )} m.`,
          descriptionPL: `${item.name} ma szacowaną średnicę około ${formatNumber(
            item.diameterAverageMeters,
            0
          )} m.`,
          level: "high",
          time: formatDate(item.closeApproachDate),
        });
      });
  }

  return result;
}

function Metric({ label, value }: { label: string; value: number | string }) {
  return (
    <Card className="border-white/10 bg-black/70 p-5 backdrop-blur-xl">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-semibold text-foreground">{value}</p>
    </Card>
  );
}

function RuleToggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.035] p-4 text-left transition duration-200 hover:border-cyan-300/30 hover:bg-white/[0.06] active:scale-[0.99]"
    >
      <div className="flex items-center gap-3">
        <ShieldAlert className="h-4 w-4 text-primary" />

        <p className="font-medium text-foreground">{label}</p>
      </div>

      <span
        className={`flex h-6 w-11 shrink-0 items-center rounded-full p-1 transition ${
          checked ? "bg-emerald-400/80" : "bg-white/15"
        }`}
      >
        <span
          className={`h-4 w-4 rounded-full bg-white transition ${
            checked ? "translate-x-5" : "translate-x-0"
          }`}
        />
      </span>
    </button>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block space-y-1 text-sm text-muted-foreground">
      <span>
        {label}
      </span>

      <Input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}

function ResultItem({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/30 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold text-foreground">{value}</p>
    </div>
  );
}

function HistoryItem({ alert, lang, isPreview = false }: { alert: NeoAlert; lang: Language; isPreview?: boolean }) {
  const reason = lang === "pl" ? alert.reasonPl : alert.reasonEn;

  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.035] p-4">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div>
          <p className="font-medium text-foreground">{alert.objectName}</p>
          {!alert.observedAtUtc && <p className="mt-1 text-xs text-muted-foreground">
            ID: {alert.objectId}
          </p>}
        </div>

        <Badge variant={alert.severity === "High" ? "danger" : "warning"}>
          {alert.severity}
        </Badge>
      </div>

      <p className="text-sm text-muted-foreground">{reason}</p><p className="text-xs text-muted-foreground">{isPreview ? (lang === "pl" ? "Podgląd dopasowania" : "Match preview") : (lang === "pl" ? "Kanał e-mail · zaakceptowano przez usługę pocztową" : "Email · accepted by mail service")} · {formatDate(alert.createdAtUtc)}</p>

      {alert.observedAtUtc ? <time className="mt-3 block text-xs text-muted-foreground" dateTime={alert.observedAtUtc}>
        {new Date(alert.observedAtUtc).toISOString().slice(0, 16).replace("T", " ")} UTC
      </time> : <div className="mt-3 grid grid-cols-2 gap-2 text-xs text-muted-foreground">
        <p>{alert.closeApproachDate}</p>
        <p>{formatNumber(alert.missDistanceLunar, 2)} LD</p>
        <p>~{formatNumber(alert.diameterAverageMeters, 0)} m</p>
        <p>{formatNumber(alert.velocityKilometersPerSecond, 1)} km/s</p>
      </div>}
    </div>
  );
}

function formatNumber(value: number, maximumFractionDigits: number) {
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits,
  }).format(value);
}

function formatDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
