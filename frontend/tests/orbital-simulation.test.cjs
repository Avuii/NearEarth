const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const exportsObject = {};
const source = readFileSync(path.join(__dirname, "../src/features/orbital-simulation.ts"), "utf8");
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: exportsObject, require: name => name === "./orbits" ? { earthRadius: 6378.137 } : require(name) });
const { orbitalModel, orbitState, defaultOrbit, orbitPresets, siderealDaySeconds, earthMu } = exportsObject;

test("perigee/apogee, period and vis-viva velocity remain consistent", () => {
  const model = orbitalModel(defaultOrbit);
  const first = orbitState(model, 0);
  const far = orbitState(model, model.period / 2);
  assert.ok(Math.abs(first.altitude - 400) < 1e-8);
  assert.ok(Math.abs(far.altitude - model.apogee) < 1e-8);
  assert.ok(first.speed > far.speed);
  assert.ok(Math.abs(Math.hypot(first.velocity.x, first.velocity.y) - first.speed) < 1e-10);
  assert.ok(Math.abs(first.speed ** 2 / 2 - earthMu / first.radius + earthMu / (2 * model.semiMajor)) < 1e-10);
  assert.ok(Math.abs(orbitState(model, model.period).altitude - first.altitude) < 1e-8);
});

test("circular GEO preset has a sidereal-day period", () => {
  const model = orbitalModel(orbitPresets.find(item => item.id === "geo").parameters);
  assert.ok(Math.abs(model.period - siderealDaySeconds) < 3);
  assert.equal(model.eccentricity, 0);
  assert.equal(model.inclination, 0);
  assert.ok(Math.abs(orbitState(model, model.period / 3).altitude - model.perigee) < 1e-8);
});

test("high eccentricity and retrograde inclinations preserve finite two-body states", () => {
  const model = orbitalModel({ perigee: 150, eccentricity: 0.9, inclination: 180 });
  for (let i = 0; i <= 100; i++) {
    const state = orbitState(model, model.period * i / 100);
    assert.ok(Number.isFinite(state.altitude + state.speed));
    assert.ok(state.altitude >= model.perigee - 1e-6 && state.altitude <= model.apogee + 1e-6);
  }
});
