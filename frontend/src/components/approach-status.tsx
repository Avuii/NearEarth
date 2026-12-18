import { useEffect, useState } from "react";
import type { Language } from "../lib/i18n";
import { approachStatus } from "../lib/approach-status";
import { Badge } from "./ui/badge";

export function useApproachClock() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

export function ApproachStatusBadge({ epoch, date, now, lang }: {
  epoch?: number | null; date?: string; now: number; lang: Language;
}) {
  const status = approachStatus(epoch, date, now);
  const labels = {
    upcoming: { en: "Upcoming flyby", pl: "Nadchodzący przelot" },
    past: { en: "Past flyby", pl: "Miniony przelot" },
    today: { en: "Today (UTC)", pl: "Dzisiaj (UTC)" },
    unknown: { en: "Date unknown", pl: "Data nieznana" },
  };
  return <Badge variant={status === "upcoming" ? "default" : status === "today" ? "warning" : "outline"}>
    {labels[status][lang]}
  </Badge>;
}
