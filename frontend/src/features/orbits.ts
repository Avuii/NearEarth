import { ecfToLookAngles, eciToEcf, eciToGeodetic, gstime, jday, json2satrec,
  propagate, type SatRec } from "satellite.js";

export interface Elements {
  noradId: number;
  name: string;
  designator: string | null;
  epochUtc: string;
  meanMotion: number;
  eccentricity: number;
  inclination: number;
  raan: number;
  argumentOfPerigee: number;
  meanAnomaly: number;
  bstar: number;
  meanMotionDot: number;
  meanMotionDdot: number;
  periodMinutes: number;
  perigeeKm: number;
  apogeeKm: number;
  regime: string;
}

export const dayMs = 86400000;
export const earthRadius = 6378.137;
const rad = Math.PI / 180;
export const propagationWindow = 7 * dayMs;

export function makeOrbit(elements: Elements) {
  const sat = json2satrec({
    OBJECT_NAME: elements.name, OBJECT_ID: elements.designator ?? "", NORAD_CAT_ID: elements.noradId,
    EPOCH: new Date(elements.epochUtc).toISOString().slice(0, -1), MEAN_MOTION: elements.meanMotion,
    ECCENTRICITY: elements.eccentricity, INCLINATION: elements.inclination, RA_OF_ASC_NODE: elements.raan,
    ARG_OF_PERICENTER: elements.argumentOfPerigee, MEAN_ANOMALY: elements.meanAnomaly,
    BSTAR: elements.bstar, MEAN_MOTION_DOT: elements.meanMotionDot, MEAN_MOTION_DDOT: elements.meanMotionDdot,
    ELEMENT_SET_NO: 0,
  });
  return { sat, epoch: Date.parse(elements.epochUtc), period: elements.periodMinutes * 60000 };
}

export function propagateState(sat: SatRec, time: number) {
  const date = new Date(time);
  const state = propagate(sat, date);
  if (!state?.position || !state.velocity || !Number.isFinite(state.position.x + state.position.y + state.position.z +
      state.velocity.x + state.velocity.y + state.velocity.z)) return null;
  return { position: state.position, velocity: state.velocity, sidereal: gstime(date) };
}

export function stateAt(orbit: ReturnType<typeof makeOrbit>, time: number) {
  if (!Number.isFinite(time) || Math.abs(orbit.epoch - time) > propagationWindow) return null;
  const state = propagateState(orbit.sat, time);
  if (!state) return null;
  const { position, velocity, sidereal } = state;
  const location = eciToGeodetic(position, sidereal);
  return { ...state, fixed: eciToEcf(position, sidereal), altitude: location.height,
    latitude: location.latitude / rad, longitude: location.longitude / rad,
    speed: Math.hypot(velocity.x, velocity.y, velocity.z) };
}

export function groundTrack(orbit: ReturnType<typeof makeOrbit>, time: number, before = 0, samples = 120) {
  return Array.from({ length: samples + 1 }, (_, i) => {
    const at = time + (i / samples - before) * orbit.period;
    return { time: at, state: stateAt(orbit, at) };
  });
}

export function sunDirection(time: number) {
  // US Naval Observatory approximation for the apparent geocentric Sun.
  const days = jday(new Date(time)) - 2451545;
  const anomaly = (357.529 + 0.98560028 * days) * rad;
  const longitude = (280.459 + 0.98564736 * days + 1.915 * Math.sin(anomaly) + 0.020 * Math.sin(2 * anomaly)) * rad;
  const obliquity = (23.439 - 0.00000036 * days) * rad;
  return { x: Math.cos(longitude), y: Math.cos(obliquity) * Math.sin(longitude), z: Math.sin(obliquity) * Math.sin(longitude) };
}

export function lookAnglesAt(orbit:ReturnType<typeof makeOrbit>,latitude:number,longitude:number,time:number) {
  const state=stateAt(orbit,time);
  if(!state)return null;
  const observer={latitude:latitude*rad,longitude:longitude*rad,height:0};
  const angles=ecfToLookAngles(observer,state.fixed);
  return {state,elevation:angles.elevation/rad,azimuth:angles.azimuth/rad,range:angles.rangeSat};
}

export function predictPasses(elements: Elements, latitude: number, longitude: number, minimumElevation: number,
  start: number, end: number) {
  const orbit = makeOrbit(elements);
  if (![latitude, longitude, minimumElevation, start, end].every(Number.isFinite) || Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180 || minimumElevation < 0 || minimumElevation >= 90 || end <= start ||
      end - start > 3 * dayMs || Math.max(Math.abs(start - orbit.epoch), Math.abs(end - orbit.epoch)) > propagationWindow)
    return null;
  const observer = { latitude: latitude * rad, longitude: longitude * rad, height: 0 };
  const look = (time:number)=>lookAnglesAt(orbit,latitude,longitude,time);
  const isAbove = (time: number) => (look(time)?.elevation ?? -Infinity) >= minimumElevation;
  const boundary = (low: number, high: number, rising: boolean) => {
    while (high - low > 1000) {
      const mid = (low + high) / 2;
      if (isAbove(mid) === rising) high = mid;
      else low = mid;
    }
    return (low + high) / 2;
  };
  const passes = [];
  let previous = start;
  let rise = isAbove(start) ? start : null;
  while (previous < end) {
    const time = Math.min(previous + 15000, end);
    const above = isAbove(time);
    if (above && rise === null) rise = boundary(previous, time, true);
    if (rise !== null && (!above || time === end)) {
      const set = above ? end : boundary(previous, time, false);
      const peak = extremum(rise, set, at => -(look(at)?.elevation ?? -Infinity));
      const maximum = look(peak);
      if (maximum) {
        const sun = sunDirection(peak);
        const { position, sidereal } = maximum.state;
        const dot = position.x * sun.x + position.y * sun.y + position.z * sun.z;
        const sunlit = !(dot < 0 && Math.hypot(position.x - dot * sun.x, position.y - dot * sun.y,
          position.z - dot * sun.z) < earthRadius);
        const fixedSun = eciToEcf(sun, sidereal);
        const cos = Math.cos(observer.latitude) * (Math.cos(observer.longitude) * fixedSun.x +
          Math.sin(observer.longitude) * fixedSun.y) + Math.sin(observer.latitude) * fixedSun.z;
        passes.push({ rise, set, peak, elevation: maximum.elevation, azimuth: maximum.azimuth, range: maximum.range,
          riseAzimuth:look(rise)?.azimuth??null, setAzimuth:look(set)?.azimuth??null,
          sunlit, sunElevation:Math.asin(Math.max(-1,Math.min(1,cos)))/rad,
          visible: sunlit && cos < Math.sin(-6 * rad), clipped: rise === start || set === end });
      }
      rise = null;
    }
    previous = time;
  }
  return passes;
}

function extremum(start: number, end: number, score: (time: number) => number) {
  while (end - start > 1000) {
    const a = (2 * start + end) / 3;
    const b = (start + 2 * end) / 3;
    if (score(a) < score(b)) end = b;
    else start = a;
  }
  return (start + end) / 2;
}

export function relativeStateAt(a:ReturnType<typeof makeOrbit>,b:ReturnType<typeof makeOrbit>,time:number) {
  const left=stateAt(a,time),right=stateAt(b,time);
  if(!left||!right)return null;
  return {time,separation:Math.hypot(left.position.x-right.position.x,left.position.y-right.position.y,left.position.z-right.position.z),
    relativeSpeed:Math.hypot(left.velocity.x-right.velocity.x,left.velocity.y-right.velocity.y,left.velocity.z-right.velocity.z)};
}

export function screenConjunction(first:Elements,second:Elements,start:number,end:number) {
  const a=makeOrbit(first),b=makeOrbit(second);
  if(first.noradId===second.noradId||!Number.isFinite(start+end)||end<=start||end-start>dayMs||
    [a,b].some(orbit=>Math.max(Math.abs(start-orbit.epoch),Math.abs(end-orbit.epoch))>propagationWindow))return null;
  const relative=(time:number)=>relativeStateAt(a,b,time);
  const score=(time:number)=>relative(time)?.separation??Infinity;
  const samples:NonNullable<ReturnType<typeof relativeStateAt>>[]=[];
  let best=relative(start);
  const accept=(time:number)=>{
    const candidate=relative(time);
    if(candidate){samples.push(candidate);if(!best||candidate.separation<best.separation)best=candidate;}
  };
  const step=10000;
  let previous=start,middle=Math.min(start+step,end);
  accept(start);accept(extremum(start,middle,score));
  while(middle<end){
    const next=Math.min(middle+step,end);
    accept(middle);
    const value=score(middle);
    if(value<=score(previous)&&value<=score(next))accept(extremum(previous,next,score));
    previous=middle;middle=next;
  }
  accept(extremum(previous,end,score));accept(end);
  if(!best)return null;
  const profile=[...new Map(samples.map(sample=>[sample.time,sample])).values()].sort((left,right)=>left.time-right.time);
  return {...best,samples:profile};
}
