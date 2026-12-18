import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { Language } from "../lib/i18n";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { formatUtc, inputClass, linkClass, monitoringApi, panelClass, parseUtc, tr, type Snapshot } from "./shared";

type AlertCategory = "pass" | "kp";
type Reminder = { id: string; name: string; objectId: number; group: string; rise: number };
type Notice = { id: string; category: AlertCategory; at: number; read: boolean; reminder?: Reminder; kp?: number; epoch?: string };
type Preferences = { minimumKp: number | null; reminders: Reminder[]; notices: Notice[] };
const storageKey = "nearearth-monitoring-alerts";
const changeEvent = "nearearth:monitoring-alerts";
const empty: Preferences = { minimumKp: null, reminders: [], notices: [] };
let current = empty;
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || "null") as Preferences | null;
  if (saved && Array.isArray(saved.reminders) && Array.isArray(saved.notices)) current = saved;
} catch { /* Session state remains available. */ }

function edit(update: (state: Preferences) => Preferences) {
  const next = update(current);
  if (next === current) return;
  current = next;
  try { localStorage.setItem(storageKey, JSON.stringify(next)); } catch { /* Session state remains available. */ }
  window.dispatchEvent(new Event(changeEvent));
}

function usePreferences() {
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
    const latest = source.data.at(-1);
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
  useEffect(() => {
    if (section !== undefined) return;
    const check = () => { processReminders(); void processWeather(); };
    check();
    const timer = window.setInterval(check, 30000);
    return () => window.clearInterval(timer);
  }, [section]);
  if (section === undefined) return null;
  const rules = section === "rules";
  const history = section === "history";
  const [unread, known] = [state.notices.filter(item => !item.read), state.notices];

  return <Card className={panelClass}>
    <h2 className="text-lg font-semibold">{rules ? tr(lang, "In-app rules", "Reguły w aplikacji")
      : tr(lang, "In-app monitoring", "Monitoring w aplikacji")}</h2>
    <p className="text-sm text-muted-foreground">{tr(lang,
      "This browser checks Kp and scheduled pass reminders while NearEarth is open. Pass reminders appear up to 30 minutes before predicted rise.",
      "Przeglądarka sprawdza Kp i przypomnienia o przelotach, gdy NearEarth jest otwarta. Przypomnienia pojawiają się do 30 minut przed prognozowanym początkiem.")}</p>
    {rules && <div className="space-y-3">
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
    {!rules && <>
      {!(history ? known : unread).length && <p role="status" className="text-sm">
        {history ? tr(lang, "No in-app history.", "Brak historii w aplikacji.") : tr(lang, "No unread notifications.", "Brak nieprzeczytanych powiadomień.")}</p>}
      <ul className="divide-y divide-border">{(history ? known : unread).map(notice => <li key={notice.id}
        className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
        <div>{notice.reminder ? <Link className={linkClass}
          to={`/satellites/object/${notice.reminder.objectId}?group=${encodeURIComponent(notice.reminder.group)}`}>
          {tr(lang, "Predicted pass", "Prognozowany przelot")} · {notice.reminder.name} · {formatUtc(notice.reminder.rise)}
        </Link> : <Link className={linkClass} to="/space-weather/geomagnetic">
          {tr(lang, "Estimated Kp threshold reached", "Osiągnięto próg szacowanego Kp")} · {notice.kp} · NOAA SWPC
          {notice.epoch && " · " + formatUtc(parseUtc(notice.epoch))}
        </Link>}
          <p className="text-xs text-muted-foreground">{formatUtc(notice.at)}</p>
        </div>
        {!notice.read && <Button size="sm" variant="outline" onClick={() => edit(previous => ({ ...previous,
          notices: previous.notices.map(row => row.id === notice.id ? { ...row, read: true } : row) }))}>
          {tr(lang, "Mark read", "Oznacz jako przeczytane")}</Button>}
      </li>)}</ul>
    </>}
  </Card>;
}
