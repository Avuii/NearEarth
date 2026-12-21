import type { BufferGeometry } from "three";

const METERS_PER_KM = 1000;
const KM_PER_AU = 149_597_870;

function diameterMetersToRadiusKm(diameterMeters: number) {
  return diameterMeters / (2 * METERS_PER_KM);
}

// The solar system uses exaggerated body sizes. Asteroids must remain visibly smaller
// than Mercury (radius about 0.085 scene units), independently of the camera.
export function asteroidVisualRadius(diameterMeters: number) {
  const diameter = Number.isFinite(diameterMeters) && diameterMeters > 0 ? diameterMeters : 100;
  const radiusKm = diameterMetersToRadiusKm(diameter);
  return Math.min(.035, Math.max(.009, .018 * Math.cbrt(radiusKm / .5)));
}

export function physicalAsteroidRadius(diameterMeters: number, unitsPerAu: number) {
  return diameterMetersToRadiusKm(diameterMeters) / KM_PER_AU * unitsPerAu;
}

export function normalizeAsteroidGeometry(geometry: BufferGeometry) {
  geometry.computeBoundingSphere();
  const radius = geometry.boundingSphere?.radius ?? 0;
  if (Number.isFinite(radius) && radius > 0 && geometry.boundingSphere) {
    const center = geometry.boundingSphere.center;
    geometry.translate(-center.x, -center.y, -center.z);
    geometry.scale(1 / radius, 1 / radius, 1 / radius);
  }
  geometry.computeBoundingSphere();
}

export function asteroidMarkerSize(distance: number, fieldOfView: number, viewportHeight: number, selected: boolean) {
  const pixels = selected ? 8 : 5;
  return 2 * distance * Math.tan(fieldOfView * Math.PI / 360) * pixels / Math.max(1, viewportHeight);
}
