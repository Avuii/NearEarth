import { lazy, Suspense } from 'react';
import type { Language } from '../lib/i18n';
import type { Elements } from './orbits';
import { LoadState } from './shared';

const EarthOrbit = lazy(() => import("./earth-orbit").then(module => ({ default: module.EarthOrbit })));

export function OrbitPreview({ lang, objects, initialTime, catalogTotal }: { lang: Language; objects: Elements[]; initialTime?: number; catalogTotal?: number }) {
  return <Suspense fallback={<LoadState lang={lang} />}>
    {objects.length > 0 && <EarthOrbit key={objects.map(item => item.noradId).join(",") + initialTime}
      lang={lang} objects={objects} initialTime={initialTime} catalogTotal={catalogTotal} />}
  </Suspense>;
}
