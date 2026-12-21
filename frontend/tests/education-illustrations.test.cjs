const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const test = require("node:test");
const ts = require("typescript");

const read = file => readFileSync(join(__dirname, "../src", file), "utf8");

test("all bilingual education cards have unique registered illustrations", () => {
  const legacy = [...read("components/education-card.tsx").matchAll(/illustrationId: "([^"]+)"/g)].map(match => match[1]);
  const topics = [...read("features/education-topics.ts").matchAll(/"(topic-[^"]+)"\],/g)].map(match => match[1]);
  const half = legacy.length / 2;
  assert.equal(half, 58);
  assert.deepEqual(legacy.slice(0, half), legacy.slice(half));
  const ids = [...legacy.slice(0, half), ...topics];
  assert.equal(ids.length, 76);
  assert.equal(new Set(ids).size, ids.length);
  const file = ts.createSourceFile("education-illustrations.tsx", read("features/education-illustrations.tsx"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const declaration = file.statements.filter(ts.isVariableStatement)
    .flatMap(statement => [...statement.declarationList.declarations])
    .find(item => item.name.getText(file) === "illustrations");
  assert.ok(declaration && ts.isObjectLiteralExpression(declaration.initializer));
  const entries = declaration.initializer.properties;
  const keys = entries.map(entry => entry.name.text);
  assert.equal(new Set(keys).size, keys.length);
  assert.deepEqual([...keys].sort(), [...ids].sort());
  assert.equal(new Set(entries.map(entry => entry.initializer.getText(file))).size, entries.length);
});

test("each educational mission has an individual SVG composition", () => {
  const ids = [...read("features/satellite-education-data.ts").matchAll(/\{id:"([^"]+)",name:/g)].map(match=>match[1]);
  const file=ts.createSourceFile("satellite-mission-illustrations.tsx",read("features/satellite-mission-illustrations.tsx"),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
  const declaration=file.statements.filter(ts.isVariableStatement).flatMap(statement=>[...statement.declarationList.declarations]).find(item=>item.name.getText(file)==="missionArt");
  assert.ok(declaration && ts.isObjectLiteralExpression(declaration.initializer));
  const entries=declaration.initializer.properties;
  assert.equal(ids.length,13);
  assert.deepEqual(entries.map(entry=>entry.name.getText(file)).sort(),ids.sort());
  assert.equal(new Set(entries.map(entry=>entry.initializer.getText(file))).size,13);
});
