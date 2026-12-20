import type { Language } from "../lib/i18n";
import { Card } from "../components/ui/card";
import { panelClass, tr } from "./shared";

const altitudeLabels = ["<500", "500–<1000", "1000–<2000", "2000–<10000", "≥10000"];
const inclinationLabels = Array.from({ length: 9 }, (_, i) => i === 8 ? "160–180" : `${i * 20}–<${(i + 1) * 20}`);

export function OrbitDensity({ density, lang }: { density: number[][]; lang: Language }) {
  const maximum = Math.max(1, ...density.flat());
  return <Card className={panelClass + " space-chart"}>
    <h2 className="font-semibold">{tr(lang, "Orbital concentration map", "Mapa zagęszczenia orbit")}</h2>
    <p className="text-sm text-muted-foreground">{tr(lang, "Counts of matching catalog objects by estimated perigee and inclination. Colour intensity is logarithmic.",
      "Liczba pasujących obiektów katalogowych według szacowanego perygeum i inklinacji. Intensywność koloru jest logarytmiczna.")}</p>
    <div className="space-chart-plot overflow-x-auto">
      <table className="w-full border-separate border-spacing-1 text-center text-xs">
        <caption className="sr-only">{tr(lang, "Counts by perigee (km) and inclination (degrees)", "Liczebność według perygeum (km) i inklinacji (stopnie)")}</caption>
        <thead><tr><th scope="col" className="p-2 text-left">{tr(lang, "Perigee (km)", "Perygeum (km)")}</th>
          {inclinationLabels.map(label => <th scope="col" key={label} className="whitespace-nowrap p-2">{label}°</th>)}</tr></thead>
        <tbody>{density.map((row, i) => <tr key={altitudeLabels[i]}>
          <th scope="row" className="whitespace-nowrap p-2 text-left">{altitudeLabels[i]}</th>
          {row.map((count, j) => <td key={j} className="min-w-12 rounded-md p-2 font-mono transition-colors duration-300 hover:outline hover:outline-cyan-300/45 motion-reduce:transition-none"
            style={{ backgroundColor: count ? `rgba(34, 211, 238, ${0.10 + 0.38 * Math.log1p(count) / Math.log1p(maximum)})` : "rgba(148, 163, 184, 0.06)" }}>
            {count.toLocaleString(lang)}
          </td>)}
        </tr>)}</tbody>
      </table>
    </div>
    <p className="text-xs text-muted-foreground">{tr(lang, "The cell counts represent orbital element bins for the filtered catalog. Collision probability requires a separate analysis.",
      "Liczby w komórkach określają przedziały elementów orbitalnych wybranego katalogu. Prawdopodobieństwo kolizji wymaga osobnej analizy.")}</p>
  </Card>;
}
