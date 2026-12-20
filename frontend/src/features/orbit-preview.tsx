import { lazy, Suspense } from 'react';
import type { EarthOrbitProps } from './earth-orbit';
import { LoadState } from './shared';

const EarthOrbit = lazy(() => import("./earth-orbit").then(module => ({ default: module.EarthOrbit })));

export function OrbitPreview(props: EarthOrbitProps) {
  return <Suspense fallback={<LoadState lang={props.lang} />}>
    {(props.objects.length > 0 || props.catalogMode) && <EarthOrbit key={props.initialTime ?? "current"} {...props} />}
  </Suspense>;
}
