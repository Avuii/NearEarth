import { useState } from "react";
import { Link } from "react-router-dom";
import type { Language } from "../lib/i18n";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { satelliteLink, type WatchedSatellite } from "./satellite-api";
import { formatUtc, inputClass, linkClass, panelClass, tr } from "./shared";

export function SatelliteWatchlist({ lang, items, onRemove, onNote }: {
  lang: Language; items: WatchedSatellite[]; onRemove: (value: WatchedSatellite) => void;
  onNote: (id: number, note: string) => void;
}) {
  const [query, setQuery] = useState("");
  const rows = items.filter(item => `${item.name} ${item.id} ${item.note ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  return <Card className={panelClass}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-xl font-semibold">{tr(lang, "Watched satellites", "Obserwowane satelity")}</h1>
      {items.length > 0 && <input className={inputClass} aria-label={tr(lang, "Filter satellites", "Filtruj satelity")}
        placeholder={tr(lang, "Name or NORAD ID", "Nazwa lub numer NORAD")} value={query}
        onChange={event => setQuery(event.target.value)} />}
    </div>
    {!rows.length && <p className="text-sm text-muted-foreground">{items.length
      ? tr(lang, "No matches.", "Brak wyników.")
      : tr(lang, "Your satellite watchlist is empty.", "Lista obserwowanych satelitów jest pusta.")}</p>}
    {!items.length && <Link className={linkClass} to="/satellites/catalog">{tr(lang, "Browse catalog", "Przeglądaj katalog")}</Link>}
    <ul className="divide-y divide-border">{rows.map(item => <li key={item.id} className="space-y-2 py-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><Link className={linkClass} to={satelliteLink(item.id, item.group)}>{item.name}</Link>
          <p className="text-xs text-muted-foreground">NORAD {item.id} · {formatUtc(item.updatedAt)}</p>
          <Link className={linkClass+" text-xs"} to={"/satellites/tracker?"+new URLSearchParams({id:String(item.id),group:item.group})}>{tr(lang,"Open in orbital explorer","Otwórz w eksploratorze orbit")}</Link></div>
        <Button size="sm" variant="outline" onClick={() => onRemove(item)}>{tr(lang, "Remove", "Usuń")}</Button>
      </div>
      {item.note && <p className="break-words text-sm text-muted-foreground">{item.note}</p>}
      <details>
        <summary className={linkClass + " cursor-pointer text-sm"}>{item.note ? tr(lang, "Edit note", "Edytuj notatkę") : tr(lang, "Add note", "Dodaj notatkę")}</summary>
        <form key={item.note ?? ""} className="mt-2 grid max-w-lg gap-2" onSubmit={event => {
          event.preventDefault();
          onNote(item.id, String(new FormData(event.currentTarget).get("note") ?? "").trim());
          event.currentTarget.closest("details")?.removeAttribute("open");
        }}>
          <textarea name="note" maxLength={500} className={inputClass} defaultValue={item.note}
            aria-label={tr(lang, "Satellite note", "Notatka o satelicie")} />
          <Button className="justify-self-start" type="submit" size="sm" variant="outline">{tr(lang, "Save note", "Zapisz notatkę")}</Button>
        </form>
      </details>
    </li>)}</ul>
  </Card>;
}
