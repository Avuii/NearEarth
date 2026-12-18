import { useEffect, useState } from "react";
import type { Language } from "../lib/i18n";
import { API_URL } from "../services/nearEarthApi";
import { Card } from "../components/ui/card";

export function tr(lang: Language, en: string, pl: string) {
  return lang === "pl" ? pl : en;
}

export const linkClass = "text-cyan-300 underline-offset-4 hover:underline focus-visible:underline";
export const inputClass = "rounded-md border border-border bg-background px-3 py-2 text-sm";
export const panelClass = "min-w-0 space-y-3 bg-black/65 p-4 sm:p-5";

export interface Source {
  sourceUrl: string;
  retrievedAtUtc: string | null;
  status: "available" | "stale" | "unavailable";
}

export interface Snapshot<T> extends Source {
  data: T;
}

export function formatUtc(value: string | number | Date) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString().replace("T", " ").slice(0, 19) + " UTC" : "—";
}

export function parseUtc(value: string) {
  const iso = value.replace(" ", "T");
  return Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso : iso + "Z");
}

export function SourceLine({ source, lang, name }: { source: Source; lang: Language; name: string }) {
  return <p className="text-xs text-muted-foreground">
    <a className={linkClass} href={source.sourceUrl} target="_blank" rel="noreferrer">{name}</a>
    {source.retrievedAtUtc && " · " + tr(lang, "Retrieved", "Pobrano") + " " + formatUtc(source.retrievedAtUtc)}
    {source.status === "stale" && <strong className="ml-2 text-amber-300">{tr(lang, "Stale snapshot", "Dane nieaktualne")}</strong>}
  </p>;
}

type Result<T> = { data?: T; error?: number; key: unknown };

export function useLoad<T>(key: unknown, load: () => Promise<T>) {
  const [result, setResult] = useState<Result<T>>({ key: null });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    load().then(
      data => { if (active) setResult({ key, data }); },
      (error: unknown) => { if (active) setResult({ key, error: error instanceof ApiError ? error.status : 0 }); },
    );
    return () => { active = false; };
    // Key identifies the request and includes all parameters read by load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  const current = result.key === key ? result : { key };
  return {
    data: current.data,
    error: current.error,
    retry: () => {
      setResult({ key: null });
      setAttempt(value => value + 1);
    },
  };
}

export class ApiError extends Error {
  constructor(readonly status: number) { super("API request failed"); }
}

const inflight = new Map<string, Promise<unknown>>();

export function monitoringApi<T>(path: string): Promise<T> {
  const existing = inflight.get(path);
  if (existing) return existing as Promise<T>;
  const promise = fetch(API_URL + "/api/" + path, { signal: AbortSignal.timeout(25000) })
    .then(response => {
      if (!response.ok) throw new ApiError(response.status);
      return response.json() as Promise<T>;
    })
    .finally(() => inflight.delete(path));
  inflight.set(path, promise);
  return promise;
}

export function LoadState({ lang, error, retry }: { lang: Language; error?: number; retry?: () => void }) {
  return <Card className={panelClass}>
    <p role="status">{error === undefined ? tr(lang, "Loading data…", "Ładowanie danych…")
      : error === 404 ? tr(lang, "Object or data product not found.", "Nie znaleziono obiektu ani produktu danych.")
      : tr(lang, "The data source is currently unavailable.", "Źródło danych jest obecnie niedostępne.")}</p>
    {error !== undefined && retry && <button type="button" onClick={retry} className={linkClass}>
      {tr(lang, "Try again", "Spróbuj ponownie")}
    </button>}
  </Card>;
}

export function PageTitle({ title, description }: { title: string; description?: string }) {
  return <section><h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
    {description && <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">{description}</p>}
  </section>;
}

export function downloadJson(filename: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
