import { earthRadius } from "./orbits";

export const earthMu = 398600.4418;
const tau = Math.PI * 2;
export const siderealDaySeconds = 86164.0905;

export type OrbitParameters = { perigee: number; eccentricity: number; inclination: number };
export const defaultOrbit: OrbitParameters = { perigee: 400, eccentricity: 0.3, inclination: 25 };

export function orbitalModel(parameters: OrbitParameters) {
  const radius = earthRadius + parameters.perigee;
  const semiMajor = radius / (1 - parameters.eccentricity);
  const apogee = semiMajor * (1 + parameters.eccentricity) - earthRadius;
  const period = tau * Math.sqrt(semiMajor ** 3 / earthMu);
  return { ...parameters, radius, semiMajor, apogee, period };
}

export type OrbitalModel = ReturnType<typeof orbitalModel>;

export function orbitState(model: OrbitalModel, elapsed: number) {
  const mean = ((elapsed % model.period + model.period) % model.period) / model.period * tau;
  const e = model.eccentricity;
  let anomaly = e < 0.8 ? mean : Math.PI;
  for (let i = 0; i < 20; i++) {
    const delta = (anomaly - e * Math.sin(anomaly) - mean) / (1 - e * Math.cos(anomaly));
    anomaly -= delta;
    if (Math.abs(delta) < 1e-12) break;
  }
  const minor = model.semiMajor * Math.sqrt(1 - e * e);
  const radius = model.semiMajor * (1 - e * Math.cos(anomaly));
  const rate = Math.sqrt(earthMu / model.semiMajor ** 3) / (1 - e * Math.cos(anomaly));
  return {
    anomaly, radius, altitude: radius - earthRadius,
    speed: Math.sqrt(earthMu * (2 / radius - 1 / model.semiMajor)),
    position: { x: model.semiMajor * (Math.cos(anomaly) - e), y: minor * Math.sin(anomaly) },
    velocity: { x: -model.semiMajor * Math.sin(anomaly) * rate, y: minor * Math.cos(anomaly) * rate },
  };
}

export function pointAtAnomaly(model: OrbitalModel, anomaly: number) {
  return { x: model.semiMajor * (Math.cos(anomaly) - model.eccentricity),
    y: model.semiMajor * Math.sqrt(1 - model.eccentricity ** 2) * Math.sin(anomaly) };
}

export const orbitPresets = [
  { id: "leo", name: "LEO", parameters: { perigee: 400, eccentricity: 0, inclination: 51.6 } },
  { id: "meo", name: "MEO", parameters: { perigee: 20200, eccentricity: 0, inclination: 55 } },
  { id: "geo", name: "GEO", parameters: { perigee: Math.round(Math.cbrt(earthMu * (siderealDaySeconds / tau) ** 2) - earthRadius), eccentricity: 0, inclination: 0 } },
  { id: "polar", name: "Polar", parameters: { perigee: 800, eccentricity: 0, inclination: 90 } },
  { id: "heo", name: "HEO", parameters: { perigee: 500, eccentricity: 0.7, inclination: 63.4 } },
  { id: "sso", name: "SSO", parameters: { perigee: 705, eccentricity: 0, inclination: 98.2 } },
] as const;
