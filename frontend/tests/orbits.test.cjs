const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const satellite = require("satellite.js");

const exportsObject = {};
const source = readFileSync(path.join(__dirname, "../src/features/orbits.ts"), "utf8");
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: exportsObject, require, Date });
const { makeOrbit, propagateState, stateAt, groundTrack, predictPasses, screenConjunction, sunDirection, dayMs } = exportsObject;

const iss = {
  noradId: 25544, name: "ISS (ZARYA)", designator: "1998-067A", epochUtc: "2026-11-28T21:05:16.896192Z",
  meanMotion: 15.49647047, eccentricity: 0.0007434, inclination: 51.6313, raan: 205.0615,
  argumentOfPerigee: 75.453, meanAnomaly: 284.7282, bstar: 0.000093977,
  meanMotionDot: 0.00004847, meanMotionDdot: 0, periodMinutes: 92.9243857682
};
const epoch = Date.parse(iss.epochUtc);

test("SGP4 TEME vectors agree with Vallado case 00005 at epoch", () => {
  const satrec = satellite.twoline2satrec(
    "1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753",
    "2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82419157413667"
  );
  const absoluteEpoch = Math.round((satrec.jdsatepoch - 2440587.5) * dayMs);
  const state = propagateState(satrec, absoluteEpoch);
  const expectedPosition = [7022.46529266, -1400.08296755, 0.03995155];
  const expectedVelocity = [1.893841015, 6.405893759, 4.534807250];
  Object.values(state.position).forEach((value, i) => assert.ok(Math.abs(value - expectedPosition[i]) < 0.015));
  Object.values(state.velocity).forEach((value, i) => assert.ok(Math.abs(value - expectedVelocity[i]) < 0.00002));
});

test("ISS OMM state converts consistently to geodetic and Earth-fixed coordinates", () => {
  const orbit = makeOrbit(iss);
  const state = stateAt(orbit, epoch);
  assert.ok(state.altitude > 400 && state.altitude < 430);
  assert.ok(state.speed > 7.6 && state.speed < 7.8);
  assert.ok(Math.abs(Math.atan2(state.fixed.y, state.fixed.x) * 180 / Math.PI - state.longitude) < 1e-8);
  const points = groundTrack(orbit, epoch, 0, 24);
  assert.equal(points.length, 25);
  assert.ok(points.every(point => Math.abs(point.state.latitude) < 52));
  assert.ok(Math.abs(points.at(-1).time - points[0].time - iss.periodMinutes * 60000) < 1);
  assert.equal(stateAt(orbit, epoch + 8 * dayMs), null);
});

test("pass prediction produces ordered rise, maximum and set with bounded elevation", () => {
  const passes = predictPasses(iss, 52.2297, 21.0122, 10, epoch, epoch + dayMs);
  assert.ok(passes.length > 0);
  for (const pass of passes) {
    assert.ok(pass.rise <= pass.peak && pass.peak <= pass.set);
    assert.ok(pass.elevation >= 10 && pass.elevation <= 90);
    assert.ok(pass.azimuth >= 0 && pass.azimuth <= 360);
    assert.ok(pass.range > 350);
    assert.equal(typeof pass.visible, "boolean");
  }
  assert.equal(predictPasses(iss, 100, 21, 10, epoch, epoch + dayMs), null);
  assert.equal(predictPasses(iss, 52, 21, 10, epoch, epoch + 8 * dayMs), null);
});

test("geometric screening checks boundaries and rejects repeated identity", () => {
  const sameOrbit = { ...iss, noradId: 100123 };
  const result = screenConjunction(iss, sameOrbit, epoch, epoch + 3600000);
  assert.equal(result.separation, 0);
  assert.equal(result.relativeSpeed, 0);
  assert.equal(result.time, epoch);
  assert.equal(screenConjunction(iss, iss, epoch, epoch + 3600000), null);
});

test("Sun direction is a unit vector near the celestial equator at an equinox", () => {
  const sun = sunDirection(Date.parse("2026-03-20T14:46:00Z"));
  assert.ok(Math.abs(Math.hypot(sun.x, sun.y, sun.z) - 1) < 1e-12);
  assert.ok(Math.abs(sun.z) < 0.003);
});
