import { useEffect, useMemo, useRef } from "react";
import earthMap from "../assets/2k_earth_daymap.jpg";
import type { Language } from "../lib/i18n";
import { Card } from "../components/ui/card";
import { groundTrack, makeOrbit, type Elements } from "./orbits";
import { formatUtc, panelClass, tr } from "./shared";

export function GroundTrackMap({ object, time, lang }: { object: Elements; time: number; lang: Language }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const orbit = useMemo(() => makeOrbit(object), [object]);
  const samples = useMemo(() => groundTrack(orbit, time, 0.5, 160), [orbit, time]);
  useEffect(() => {
    const context = canvas.current?.getContext("2d");
    if (!context) return;
    context.clearRect(0, 0, 720, 360);
    for (const history of [true, false]) {
      context.beginPath();
      context.setLineDash(history ? [7, 5] : []);
      context.lineWidth = 3;
      context.strokeStyle = history ? "#cbd5e1" : "#22d3ee";
      let previous: number | undefined;
      for (const sample of samples) {
        const location = sample.state;
        if (!location || (history ? sample.time > time : sample.time < time)) continue;
        const x = (location.longitude + 180) * 2;
        const y = (90 - location.latitude) * 2;
        if (previous === undefined || Math.abs(previous - x) > 360) context.moveTo(x, y);
        else context.lineTo(x, y);
        previous = x;
      }
      context.stroke();
    }
  }, [samples, time]);
  if (!samples.some(sample => sample.state)) return null;
  return <Card className={panelClass}>
    <h2 className="font-semibold">{tr(lang, "Ground track", "Ślad naziemny")} · {object.name}</h2>
    <div className="relative mx-auto aspect-[2/1] max-w-3xl overflow-hidden rounded-md border border-border">
      <img src={earthMap} alt="" className="absolute inset-0 h-full w-full opacity-65" />
      <canvas ref={canvas} width={720} height={360} className="absolute inset-0 h-full w-full"
        role="img" aria-label={tr(lang, "Predicted and past ground track", "Prognozowany i poprzedni ślad naziemny")} />
    </div>
    <p className="text-xs text-muted-foreground">
      <span className="text-slate-300">{tr(lang, "Dashed · previous estimate", "Linia przerywana · poprzedni szacunek")}</span>
      {" · "}<span className="text-cyan-300">{tr(lang, "Solid · forecast", "Linia ciągła · prognoza")}</span>
      {" · SGP4 · "}{formatUtc(time)}
    </p>
  </Card>;
}
