const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const exportsObject = {};
const source = readFileSync(path.join(__dirname, "../src/features/orbit-lod.ts"), "utf8");
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: exportsObject });
const { markerIndices, orbitMarkerStride } = exportsObject;

test("zooming out reduces the propagation budget while preserving the selected object", () => {
  assert.equal(orbitMarkerStride(200, 80), 1);
  assert.equal(orbitMarkerStride(2000, 4), 1);
  assert.equal(orbitMarkerStride(2000, 8), 2);
  assert.equal(orbitMarkerStride(2000, 20), 4);
  const stride = orbitMarkerStride(2000, 40);
  const indices = markerIndices(2000, stride, 1999);
  assert.equal(stride, 8);
  assert.equal(indices.length, 251);
  assert.equal(new Set(indices).size, indices.length);
  assert.ok(indices.includes(1999));
  assert.ok(indices.every(index => index >= 0 && index < 2000));
});
