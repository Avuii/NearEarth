import { useEffect, useState } from "react";
import { Bell, Satellite, Sun, Telescope, CheckCheck } from "lucide-react";
import { Link } from "react-router-dom";
import type { Language } from "../lib/i18n";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { formatUtc, inputClass, linkClass, monitoringApi, panelClass, parseUtc, tr, type Snapshot } from "./shared";
import { previewAlertRules } from "../services/nearEarthApi";
import { hasAsteroidRules, readAsteroidMonitoringSettings, toAsteroidNotice, type AsteroidNotice } from "./asteroid-monitoring";

type AlertCategory = "pass" | "kp" | "asteroid";
type Reminder = { id: string; name: string; objectId: number; group: string; rise: number };
type Notice = { id: string; category: AlertCategory; at: number; read: boolean; reminder?: Reminder; kp?: number; epoch?: string; asteroid?:AsteroidNotice };
type AsteroidMonitor = {
  status: "idle" | "available" | "stale" | "unavailable" | "disabled";
  checkedAt: number | null;
  highPriority: number | null;
  settingsKey: string;
};
type Preferences = {
  minimumKp: number | null;
  reminders: Reminder[];
  notices: Notice[];
  asteroidEnabled: boolean;
  asteroidMonitor: AsteroidMonitor;
  seenAsteroids: Record<string, number>;
  desktopEnabled: boolean;
};
const storageKey = "nearearth-monitoring-alerts";
const changeEvent = "nearearth:monitoring-alerts";
const emptyMonitor: AsteroidMonitor = { status: "idle", checkedAt: null, highPriority: null, settingsKey: "" };
const empty: Preferences = {
  minimumKp: null, reminders: [], notices: [], asteroidEnabled: true,
  asteroidMonitor: emptyMonitor, seenAsteroids: {}, desktopEnabled: false,
};

function readStored(fallback: Preferences): Preferences {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "null") as Partial<Preferences> | null;
    if (saved && Array.isArray(saved.reminders) && Array.isArray(saved.notices)) {
      return { ...empty, ...saved, asteroidMonitor: { ...emptyMonitor, ...saved.asteroidMonitor }, seenAsteroids: saved.seenAsteroids ?? {} };
    }
  } catch { /* Session state remains available. */ }
  return fallback;
}

let current = readStored(empty);
window.addEventListener("storage", event => {
  if (event.key === storageKey || event.key === null) {
    current = readStored(empty);
    window.dispatchEvent(new Event(changeEvent));
  }
});

let storageAvailable = true;
let notificationLanguage: Language = "en";
function notifyDesktop(notices: Notice[]) {
  if (!current.desktopEnabled || typeof Notification === "undefined" || Notification.permission !== "granted" || document.visibilityState !== "hidden" || !notices.length) return;
  const notice = notices[0];
  const title = notices.length > 1
    ? tr(notificationLanguage, `${notices.length} new NearEarth notifications`, `${notices.length} nowych powiadomień NearEarth`)
    : notice.asteroid ? tr(notificationLanguage, notice.asteroid.title, notice.asteroid.titlePL)
      : notice.reminder ? tr(notificationLanguage, "Predicted satellite pass", "Prognozowany przelot satelity") : `Kp ${notice.kp}`;
  const body = notices.length > 1 ? tr(notificationLanguage, "Open NearEarth to view details.", "Otwórz NearEarth, aby zobaczyć szczegóły.")
    : notice.asteroid ? tr(notificationLanguage, notice.asteroid.description, notice.asteroid.descriptionPL) : notice.reminder?.name;
  try {
    const desktop = new Notification(title, { body, tag: "nearearth-monitoring" });
    desktop.onclick = () => { window.focus(); window.location.hash = "/alerts"; desktop.close(); };
  } catch { /* Some browsers require a service worker for OS notifications. */ }
}

function edit(update: (state: Preferences) => Preferences) {
  if (storageAvailable) current = readStored(current);
  const next = update(current);
  if (next === current) return;
  const known = new Set(current.notices.map(notice => notice.id));
  current = next;
  try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { storageAvailable = false; }
  notifyDesktop(next.notices.filter(notice => !known.has(notice.id)));
  window.dispatchEvent(new Event(changeEvent));
}

export function usePreferences() {
  const [snapshot, setSnapshot] = useState(current);
  useEffect(() => {
    const change = () => setSnapshot(current);
    window.addEventListener(changeEvent, change);
    change();
    return () => window.removeEventListener(changeEvent, change);
  }, []);
  return snapshot;
}

export function addPassReminder(reminder: Omit<Reminder, "id">) {
  const id = [reminder.objectId, Math.round(reminder.rise / 60000)].join(":");
  edit(state => state.reminders.some(item => item.id === id) || state.notices.some(item => item.id === "pass:" + id)
    ? state : { ...state, reminders: [...state.reminders, { ...reminder, id }].slice(-100) });
}

function addAsteroidNotices(state: Preferences, matches: AsteroidNotice[], now: number): Preferences {
  const seen = Object.fromEntries(Object.entries(state.seenAsteroids).filter(([, at]) => now - at < 90 * 86400000));
  const known = new Set([...Object.keys(seen), ...state.notices.map(item => item.id)]);
  const fresh: Notice[] = [];
  for (const asteroid of matches) {
    if (!known.has(asteroid.id)) {
      fresh.push({ id: asteroid.id, category: "asteroid", at: now, read: false, asteroid });
      known.add(asteroid.id);
    }
    seen[asteroid.id] = now;
  }
  return { ...state, seenAsteroids: seen, notices: [...fresh, ...state.notices].slice(0, 100) };
}

const asteroidInterval = 15 * 60000;
let asteroidCheckInFlight = false;
export async function checkAsteroidMonitoring(force = false) {
  if (asteroidCheckInFlight) return;
  asteroidCheckInFlight = true;
  const check = async () => {
    if (storageAvailable) current = readStored(current);
    const settings = readAsteroidMonitoringSettings();
    const settingsKey = JSON.stringify(settings);
    const now = Date.now();
    const previous = current.asteroidMonitor;
    if (!current.asteroidEnabled || !hasAsteroidRules(settings)) {
      if (previous.status !== "disabled") edit(state => ({ ...state, asteroidMonitor: { ...emptyMonitor, status: "disabled" } }));
      return;
    }
    if (!force && previous.settingsKey === settingsKey && previous.checkedAt !== null && now - previous.checkedAt < asteroidInterval) return;
    try {
      const result = await previewAlertRules(settings);
      const status = result.sources["NASA NeoWs"];
      const matches = result.alerts.map(toAsteroidNotice).filter((item): item is AsteroidNotice => item !== null);
      const asOf = Date.now();
      edit(state => {
        // A disabled or changed rule must not publish the result of an older request.
        if (!state.asteroidEnabled || JSON.stringify(readAsteroidMonitoringSettings()) !== settingsKey) return state;
        const fresh = status === "available";
        const next = fresh ? addAsteroidNotices(state, matches, asOf) : state;
        return { ...next, asteroidMonitor: { status: fresh ? "available" : status === "stale" ? "stale" : "unavailable",
          checkedAt: asOf, settingsKey, highPriority: fresh ? matches.filter(item => item.high).length : null } };
      });
    } catch {
      edit(state => !state.asteroidEnabled || JSON.stringify(readAsteroidMonitoringSettings()) !== settingsKey ? state :
        { ...state, asteroidMonitor: { status: "unavailable", checkedAt: Date.now(), settingsKey, highPriority: null } });
    }
  };
  try {
    if (navigator.locks) await navigator.locks.request("nearearth-asteroid-monitor", { ifAvailable: true }, lock => lock ? check() : undefined);
    else await check();
  } catch {
    edit(state => ({ ...state, asteroidMonitor: { ...emptyMonitor, checkedAt: Date.now(), status: "unavailable" } }));
  } finally { asteroidCheckInFlight = false; }
}
function markRead(id?:string) {edit(state=>({...state,notices:state.notices.map(item=>!id||item.id===id?{...item,read:true}:item)}));}
function NoticeCard({notice,lang}:{notice:Notice;lang:Language}) {
  const t=(en:string,pl:string)=>tr(lang,en,pl);const Icon=notice.category==="asteroid"?Telescope:notice.category==="pass"?Satellite:Sun;
  const title=notice.asteroid?t(notice.asteroid.title,notice.asteroid.titlePL):notice.reminder?t("Predicted pass","Prognozowany przelot")+" · "+notice.reminder.name:t("Estimated Kp threshold reached","Osiągnięto próg szacowanego Kp");
  const description=notice.asteroid?t(notice.asteroid.description,notice.asteroid.descriptionPL):notice.reminder?formatUtc(notice.reminder.rise):"Kp "+notice.kp+" · "+(notice.epoch?formatUtc(parseUtc(notice.epoch)):"");
  const to=notice.asteroid?"/asteroids/object/"+encodeURIComponent(notice.asteroid.objectId):notice.reminder?"/satellites/passes?id="+notice.reminder.objectId+"&group="+encodeURIComponent(notice.reminder.group):"/space-weather/geomagnetic";
  return <article className={"notification-row"+(!notice.read?" notification-unread":"")}><span className="overview-card-icon"><Icon className="size-4"/></span><div className="min-w-0 flex-1"><div className="flex flex-wrap gap-2 items-center"><Link to={to} className="font-semibold hover:text-cyan-300" onClick={()=>markRead(notice.id)}>{title}</Link>{notice.asteroid?.high&&<span className="explorer-pill text-amber-300">{t("Rule priority","Priorytet reguły")}</span>}</div><p className="text-sm text-muted-foreground">{description}</p><p className="text-xs text-muted-foreground">{notice.category==="asteroid"?"NASA NeoWs":notice.category==="pass"?"CelesTrak GP / SGP4":"NOAA SWPC"} · {formatUtc(notice.at)} {notice.read?" · "+t("Read","Przeczytane"):""}</p></div>{!notice.read&&<Button size="sm" variant="outline" onClick={()=>markRead(notice.id)}>{t("Mark read","Oznacz przeczytane")}</Button>}</article>;
}
export function NotificationFeed({lang,compact=false}:{lang:Language;compact?:boolean}) {
  const state=usePreferences();const [filter,setFilter]=useState("all");const [page,setPage]=useState(1);const t=(en:string,pl:string)=>tr(lang,en,pl);
  const items=state.notices.filter(item=>filter==="all"||filter==="unread"&&!item.read||filter===item.category);const size=compact?5:10;const pages=Math.max(1,Math.ceil(items.length/size));const currentPage=Math.min(page,pages);
  return <Card className="solar-panel"><div className="flex items-center justify-between gap-2"><h2 className="font-semibold">{t("Notifications","Powiadomienia")}</h2><button className="lab-view-button" disabled={!state.notices.some(item=>!item.read)} onClick={()=>markRead()}><CheckCheck className="size-4"/>{t("Mark all read","Oznacz wszystkie")}</button></div>{!compact&&<div className="explorer-tabs">{[["all","All","Wszystkie"],["unread","Unread","Nieprzeczytane"],["asteroid","Asteroids","Asteroidy"],["pass","Satellites","Satelity"],["kp","Space weather","Pogoda kosmiczna"]].map(([id,en,pl])=><button key={id} aria-pressed={filter===id} onClick={()=>{setFilter(id);setPage(1)}}>{t(en,pl)}</button>)}</div>}{items.length?items.slice((currentPage-1)*size,currentPage*size).map(notice=><NoticeCard key={notice.id} notice={notice} lang={lang}/>):<p className="solar-empty" role="status">{t("No notifications in this view.","Brak powiadomień w tym widoku.")}</p>}{!compact&&pages>1&&<div className="flex justify-end gap-2"><button className="lab-view-button" disabled={currentPage<=1} onClick={()=>setPage(currentPage-1)}>←</button><span>{currentPage}/{pages}</span><button className="lab-view-button" disabled={currentPage>=pages} onClick={()=>setPage(currentPage+1)}>→</button></div>}</Card>;
}
export function NotificationDropdown({lang}:{lang:Language}) {const [open,setOpen]=useState(false);const t=(en:string,pl:string)=>tr(lang,en,pl);return <div className="relative"><button type="button" className="lab-view-button" aria-label={t("Notifications","Powiadomienia")} aria-expanded={open} onClick={()=>setOpen(value=>!value)}><Bell className="size-4"/><MonitoringAlertCount lang={lang}/></button>{open&&<div className="notification-dropdown" onKeyDown={event=>{if(event.key==="Escape")setOpen(false)}}><NotificationFeed lang={lang} compact/><Link className="overview-action" onClick={()=>setOpen(false)} to="/alerts">{t("Open notification center","Otwórz centrum alertów")}</Link></div>}</div>}
export function MonitoringAlertCount({ lang }: { lang: Language }) {
  const state = usePreferences();
  const count = state.notices.filter(item => !item.read).length;
  return count > 0 && <span className="ml-1 rounded-full bg-amber-300 px-1.5 text-[10px] font-semibold text-slate-950"
    aria-label={count + " " + tr(lang, "unread notifications", "nieprzeczytanych powiadomień")}>{count}</span>;
}

function processReminders() {
  const now = Date.now();
  edit(state => {
    const due = state.reminders.filter(item => item.rise - now <= 30 * 60000);
    if (!due.length) return state;
    const notices = due.filter(item => item.rise > now).map(reminder =>
      ({ id: "pass:" + reminder.id, category: "pass", at: now, read: false, reminder }) as const);
    return { ...state, reminders: state.reminders.filter(item => !due.includes(item)),
      notices: [...notices, ...state.notices].slice(0, 100) };
  });
}

let nextWeatherCheck = 0;

async function processWeather() {
  const threshold = current.minimumKp;
  const now = Date.now();
  if (threshold === null || now < nextWeatherCheck) return;
  nextWeatherCheck = now + 5 * 60000;
  try {
    const source = await monitoringApi<Snapshot<{ time_tag: string; Kp: number }[]>>("space-weather/kp");
    const latest = [...source.data].sort((a,b)=>parseUtc(a.time_tag)-parseUtc(b.time_tag)).at(-1);
    if (source.status !== "available" || !latest || !Number.isFinite(latest.Kp)) return;
    const age = now - parseUtc(latest.time_tag);
    if (!Number.isFinite(age) || age < 0 || age > 6 * 3600000) return;
    const id = "kp:" + latest.time_tag;
    edit(state => {
      if (state.minimumKp === null || latest.Kp < state.minimumKp ||
        state.notices.some(item => item.id === id || (item.category === "kp" && now - item.at < 3 * 3600000))) return state;
      return { ...state, notices: [{ id, at: now, read: false, category: "kp" as const, kp: latest.Kp, epoch: latest.time_tag },
        ...state.notices].slice(0, 100) };
    });
  } catch { /* The weather product view shows source availability. */ }
}

export function MonitoringAlerts({ lang, section }: { lang: Language; section?: string }) {
  const state = usePreferences();
  const [desktopPermission, setDesktopPermission] = useState(() => typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  useEffect(() => {
    if (section !== undefined) return;
    notificationLanguage = lang;
    const check = () => { processReminders(); void processWeather(); void checkAsteroidMonitoring(); };
    check();
    const timer = window.setInterval(check, 30000);
    window.addEventListener("focus", check);
    window.addEventListener("online", check);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", check);
      window.removeEventListener("online", check);
    };
  }, [section, lang]);
  if (section === undefined) return null;
  const rules = section === "rules";


  if(!rules)return <NotificationFeed lang={lang}/>;

  return <Card className={panelClass}>
    <h2 className="text-lg font-semibold">{rules ? tr(lang, "In-app rules", "Reguły w aplikacji")
      : tr(lang, "In-app monitoring", "Monitoring w aplikacji")}</h2>
    <p className="text-sm text-muted-foreground">{tr(lang,
      "Asteroid rules, Kp and scheduled pass reminders are checked on every page while NearEarth is open. Pass reminders appear up to 30 minutes before predicted rise.",
      "Reguły asteroid, Kp i przypomnienia o przelotach są sprawdzane na każdej stronie podczas działania NearEarth. Przypomnienia pojawiają się do 30 minut przed prognozowanym początkiem.")}</p>
    {rules && <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
        <div>
          <h3 className="font-medium">{tr(lang, "Asteroid monitoring", "Monitoring asteroid")}</h3>
          <p className="text-xs text-muted-foreground">{tr(lang, "Every 15 minutes using the asteroid thresholds below.", "Co 15 minut, zgodnie z progami asteroid w poniższym formularzu.")}</p>
        </div>
        <button type="button" className="lab-view-button" role="switch" aria-label={tr(lang, "Global asteroid monitoring", "Globalny monitoring asteroid")} aria-checked={state.asteroidEnabled}
          onClick={() => {
            edit(previous => ({ ...previous, asteroidEnabled: !previous.asteroidEnabled, asteroidMonitor: { ...emptyMonitor, status: previous.asteroidEnabled ? "disabled" : "idle" } }));
            void checkAsteroidMonitoring(true);
          }}>{state.asteroidEnabled ? tr(lang, "Enabled", "Włączony") : tr(lang, "Disabled", "Wyłączony")}</button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border p-3">
        <div>
          <h3 className="font-medium">{tr(lang, "Desktop notifications", "Powiadomienia systemowe")}</h3>
          <p className="text-xs text-muted-foreground">{desktopPermission === "denied" ? tr(lang, "Permission blocked by browser settings.", "Zgoda zablokowana w ustawieniach przeglądarki.") :
            desktopPermission === "unsupported" ? tr(lang, "Unavailable in this browser.", "Niedostępne w tej przeglądarce.") :
            tr(lang, "Show new alerts when NearEarth is open in a background tab.", "Wyświetlaj nowe alerty, gdy NearEarth jest otwarta w karcie w tle.")}</p>
        </div>
        <Button type="button" variant="outline" disabled={desktopPermission === "unsupported" || desktopPermission === "denied"}
          onClick={async () => {
            if (state.desktopEnabled && desktopPermission === "granted") { edit(previous => ({ ...previous, desktopEnabled: false })); return; }
            try {
              const permission = await Notification.requestPermission();
              setDesktopPermission(permission);
              edit(previous => ({ ...previous, desktopEnabled: permission === "granted" }));
            } catch { setDesktopPermission("unsupported"); }
          }}>{state.desktopEnabled && desktopPermission === "granted" ? tr(lang, "Disable desktop alerts", "Wyłącz powiadomienia systemowe") : tr(lang, "Enable desktop alerts", "Włącz powiadomienia systemowe")}</Button>
      </div>
      <form key={state.minimumKp ?? "off"} className="flex flex-wrap items-end gap-2" onSubmit={event => {
        event.preventDefault();
        const value = Number(new FormData(event.currentTarget).get("kp"));
        if (!Number.isFinite(value) || value < 1 || value > 9) return;
        edit(previous => ({ ...previous, minimumKp: value }));
        nextWeatherCheck = 0;
        void processWeather();
      }}>
        <label className="grid gap-1 text-sm">{tr(lang, "Minimum estimated Kp", "Minimalne szacowane Kp")}
          <input className={inputClass} name="kp" type="number" min={1} max={9} step="any" required defaultValue={state.minimumKp ?? ""} /></label>
        <Button type="submit" variant="outline">{tr(lang, "Save rule", "Zapisz regułę")}</Button>
        {state.minimumKp !== null && <Button type="button" variant="outline" onClick={() =>
          edit(previous => ({ ...previous, minimumKp: null }))}>{tr(lang, "Disable", "Wyłącz")}</Button>}
      </form>
      <p className="text-xs text-muted-foreground">{tr(lang, "Source NOAA SWPC · minimum three hours between Kp notifications",
        "Źródło NOAA SWPC · co najmniej trzy godziny między alertami Kp")}</p>
      <h3 className="font-medium">{tr(lang, "Scheduled passes", "Zaplanowane przeloty")}</h3>
      {state.reminders.length ? <ul className="space-y-2">{state.reminders.map(item => <li key={item.id} className="flex flex-wrap items-center gap-3 text-sm">
        {item.name} · {formatUtc(item.rise)}
        <button className={linkClass} onClick={() => edit(previous => ({ ...previous,
          reminders: previous.reminders.filter(row => row.id !== item.id) }))}>{tr(lang, "Cancel", "Anuluj")}</button>
      </li>)}</ul> : <Link className={linkClass + " text-sm"} to="/satellites/passes">
        {tr(lang, "Plan an observation", "Zaplanuj obserwację")}</Link>}
    </div>}
  </Card>;
}
