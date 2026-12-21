const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const path=require("node:path");
const test=require("node:test");
const vm=require("node:vm");
const ts=require("typescript");
const exportsObject={};
vm.runInNewContext(ts.transpileModule(readFileSync(path.join(__dirname,"../src/features/asteroid-orbit-data.ts"),"utf8"),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
}).outputText,{exports:exportsObject,require:()=>({})});
const {readAsteroidElements,eccentricAnomaly}=exportsObject;
test("feed data without complete orbital elements cannot produce a trajectory",()=>{
  assert.equal(readAsteroidElements({id:"1",missDistanceLunar:3}),undefined);
  assert.equal(readAsteroidElements({orbital_data:{semi_major_axis:"1.2",eccentricity:"0.3",inclination:"12"}}),undefined);
});
test("real orbital elements retain epoch, orientation and solve Kepler's equation",()=>{
  const result=readAsteroidElements({orbital_data:{semi_major_axis:"1.2",eccentricity:"0.3",inclination:"12",ascending_node_longitude:"45",perihelion_argument:"23",mean_anomaly:"120",epoch_osculation:"2451545",orbital_period:"480"}});
  assert.equal(result.epoch,946728000000);
  assert.equal(result.perihelion,23);
  assert.equal(result.period,480);
  const mean=1.5,anomaly=eccentricAnomaly(mean,result.e);
  assert.ok(Math.abs(anomaly-result.e*Math.sin(anomaly)-mean)<1e-10);
});
test("NASA failure falls back to exact JPL lookup and validates the returned orbit",async()=>{
  const mocked={};const queries=[];
  vm.runInNewContext(ts.transpileModule(readFileSync(path.join(__dirname,"../src/features/asteroid-orbit-data.ts"),"utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText,{exports:mocked,require:name=>name.endsWith("nearEarthApi")?{getAsteroidById:async()=>{throw new Error("Unavailable");}}:{
    monitoringApi:async query=>{queries.push(query);return {data:[{spkId:"20000433",name:"433 Eros",semiMajorAxisAu:1.46,eccentricity:.223,inclinationDeg:10.8,ascendingNodeDeg:304,perihelionArgumentDeg:178,meanAnomalyDeg:120,epochJdTdb:2461200.5,orbitalPeriodDays:643}]};}
  },URLSearchParams,window:{setTimeout:()=>0}});
  const result=await mocked.loadAsteroidOrbit("2000433");
  assert.equal(queries[0],"neos/search?q=SPK+2000433");
  assert.equal(result.id,"2000433");
  assert.equal(mocked.readAsteroidElements(result).node,304);
  assert.equal(await mocked.loadAsteroidOrbit("2000433"),result);
  assert.equal(queries.length,1);
});
test("legacy NASA identifiers can resolve via an exact matching JPL designation",async()=>{
  const mocked={};const queries=[];
  vm.runInNewContext(ts.transpileModule(readFileSync(path.join(__dirname,"../src/features/asteroid-orbit-data.ts"),"utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText,{exports:mocked,require:name=>name.endsWith("nearEarthApi")?{getAsteroidById:async()=>{throw new Error("Unavailable");}}:{
    monitoringApi:async query=>{queries.push(query);return {data:query.includes("SPK")?[]:[{spkId:"50736705",name:"(2015 XG352)",designation:"2015 XG352",semiMajorAxisAu:1.07,eccentricity:.396,inclinationDeg:12,ascendingNodeDeg:250,perihelionArgumentDeg:76,meanAnomalyDeg:235,epochJdTdb:2461200.5,orbitalPeriodDays:404}]};}
  },URLSearchParams,window:{setTimeout:()=>0}});
  const result=await mocked.loadAsteroidOrbit("3959221","(2015 XG352)");
  assert.deepEqual(queries,["neos/search?q=SPK+3959221","neos/search?q=2015+XG352"]);
  assert.equal(mocked.readAsteroidElements(result).meanAnomaly,235);
});
