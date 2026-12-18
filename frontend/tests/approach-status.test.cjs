const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const ts = require("typescript");

const exportsObject = {};
const source = readFileSync(path.join(__dirname, "../src/lib/approach-status.ts"), "utf8");
vm.runInNewContext(ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText, { exports: exportsObject, Date });
const { approachStatus } = exportsObject;

test("exact encounter epoch takes precedence and transitions at the encounter", () => {
  const encounter = Date.parse("2026-12-18T12:00:00Z");
  assert.equal(approachStatus(encounter, "2026-12-18", encounter - 1), "upcoming");
  assert.equal(approachStatus(encounter, "2026-12-18", encounter), "past");
});

test("date-only encounters use UTC days and reject invalid dates", () => {
  const now = Date.parse("2026-12-18T23:59:59Z");
  assert.equal(approachStatus(null, "2026-12-17", now), "past");
  assert.equal(approachStatus(null, "2026-12-18", now), "today");
  assert.equal(approachStatus(null, "2026-12-19", now), "upcoming");
  assert.equal(approachStatus(null, "2026-02-30", now), "unknown");
  assert.equal(approachStatus(null, undefined, now), "unknown");
});
