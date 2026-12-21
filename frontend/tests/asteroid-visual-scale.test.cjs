const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");
const THREE = require("three");

const scale = {};
vm.runInNewContext(ts.transpileModule(readFileSync(path.join(__dirname, "../src/features/asteroid-visual-scale.ts"), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText, { exports: scale });

test("physical radius converts diameter in meters to scene units once", () => {
  assert.equal(scale.physicalAsteroidRadius(2000, 149_597_870), 1);
  assert.equal(scale.physicalAsteroidRadius(1000, 149_597_870), .5);
});

test("visual models stay small, finite and ordered across diameter extremes", () => {
  const values = [1e-8, 1, 100, 1000, 1e5, Number.MAX_VALUE].map(scale.asteroidVisualRadius);
  for (let i = 0; i < values.length; i++) {
    assert.ok(values[i] >= .009 && values[i] <= .035);
    if (i) assert.ok(values[i] >= values[i - 1]);
  }
  for (const missing of [undefined, NaN, Infinity, -1, 0]) {
    assert.equal(scale.asteroidVisualRadius(missing), scale.asteroidVisualRadius(100));
  }
});

test("geometry normalization is idempotent after uneven scaling", () => {
  const geometry = new THREE.DodecahedronGeometry(20, 0);
  geometry.scale(1.15, .78, 1);
  scale.normalizeAsteroidGeometry(geometry);
  assert.ok(Math.abs(geometry.boundingSphere.radius - 1) < 1e-6);
  scale.normalizeAsteroidGeometry(geometry);
  assert.ok(Math.abs(geometry.boundingSphere.radius - 1) < 1e-6);
  const model = new THREE.Mesh(geometry);
  const radius = scale.asteroidVisualRadius(1600);
  for (let i = 0; i < 10; i++) model.scale.setScalar(radius);
  assert.ok(Math.abs(model.scale.x * geometry.boundingSphere.radius - radius) < 1e-6);
  geometry.dispose();
  model.material.dispose();
});

test("selection and compact/full viewport change only screen marker scale", () => {
  const radius = scale.asteroidVisualRadius(1600);
  const unselected = scale.asteroidMarkerSize(100, 45, 400, false);
  const selected = scale.asteroidMarkerSize(100, 45, 400, true);
  assert.ok(selected > unselected);
  assert.equal(scale.asteroidMarkerSize(100, 45, 800, false), unselected / 2);
  assert.ok(scale.asteroidMarkerSize(.45, 45, 400, true) < radius * 2);
  assert.equal(scale.asteroidVisualRadius(1600), radius);
});
