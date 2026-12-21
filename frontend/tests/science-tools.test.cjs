const assert=require("node:assert/strict");
const {readFileSync}=require("node:fs");
const path=require("node:path");
const test=require("node:test");
const vm=require("node:vm");
const ts=require("typescript");
function load(name,requireModule=()=>({})){
  const exports={};
  vm.runInNewContext(ts.transpileModule(readFileSync(path.join(__dirname,"../src/features/"+name+".ts"),"utf8"),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
  }).outputText,{exports,require:requireModule});
  return exports;
}
test("static density interpolation preserves the reference table and rejects extrapolation",()=>{
  const {densityAt,dragAcceleration}=load("atmospheric-drag-data");
  assert.equal(densityAt(100),5.604e-7);
  assert.ok(Math.abs(densityAt(400)-2.803e-12)<1e-23);
  assert.ok(Math.abs(densityAt(500)-Math.sqrt(2.803e-12*1.137e-13))<1e-23);
  assert.equal(densityAt(99),null);
  assert.equal(densityAt(601),null);
  assert.equal(dragAcceleration(400,0,1),null);
  assert.ok(Math.abs(dragAcceleration(400,7.5,.02)-.5*2.803e-12*7500**2*.02)<1e-13);
});
test("OVATION preserves zero, ignores invalid cells and wraps the antimeridian",()=>{
  const {makeAuroraGrid,auroraValue,mapPoint,project}=load("observation-geo");
  const grid=makeAuroraGrid([[180,65,75],[359,60,0],[20,-90,10],[10,91,20],[10,60,-1],null]);
  assert.equal(auroraValue(grid,65,-180),75);
  assert.equal(auroraValue(grid,60,-1),0);
  assert.equal(auroraValue(grid,60,10),undefined);
  assert.equal(auroraValue(grid,-90,20),10);
  for(const [mode,lat,lon] of [["north",70,175],["south",-65,-178],["world",52,21]]){
    const p=project(lat,lon,480,480,mode);
    const restored=mapPoint(p.x,p.y,480,480,mode);
    assert.ok(Math.abs(restored.lat-lat)<1e-9);
    assert.ok(Math.abs(restored.lon-lon)<1e-9);
  }
  assert.equal(mapPoint(0,0,480,480,"north"),null);
});
test("solar event dates, classifications and model arrival states use source values",()=>{
  const {withinEventDates,flareClasses,modelStatus,groupModels,cmeAnalysis,connectCmeModels}=load("solar-activity-data",()=>({parseUtc:value=>Date.parse(value.endsWith("Z")?value:value+"Z")}));
  const row={beginTime:"2026-11-29T12:00:00Z",classType:"M1.1"};
  assert.equal(withinEventDates(row,"2026-11-29","2026-11-29"),true);
  assert.equal(withinEventDates(row,"2026-11-28","2026-11-28"),false);
  assert.equal(flareClasses([row]).find(item=>item.label==="M").value,1);
  assert.equal(cmeAnalysis({cmeAnalyses:[{speed:300},{speed:500,isMostAccurate:true}]}).speed,500);
  const now=Date.parse("2026-11-29T19:00:00Z");
  assert.equal(modelStatus({estimatedShockArrivalTime:"2026-11-30T00:00:00Z"},now),"upcoming");
  assert.equal(modelStatus({estimatedShockArrivalTime:"2026-11-29T00:00:00Z"},now),"archived");
  assert.equal(modelStatus({isEarthGB:false,isEarthMinorImpact:false},now),"no-arrival");
  assert.equal(modelStatus({},now),"unknown");
  const groups=groupModels([{simulationID:1,cmeIDs:["CME-1"]},{simulationID:2,cmeIDs:["CME-1"]},{simulationID:1,cmeIDs:["CME-1"]}]);
  assert.equal(groups.length,1);assert.equal(groups[0].models.length,2);
  const linked=connectCmeModels([{simulationID:"WSA-ENLIL/50022/1",cmeIDs:null}],[{activityID:"CME-1",cmeAnalyses:[{enlilList:[{link:"https://ccmc.gsfc.nasa.gov/DONKI/view/WSA-ENLIL/50022/-1",cmeIDs:["CME-1"],simulationOutputLinks:["https://iswa.gsfc.nasa.gov/api/redirect?filename=example_anim.tim-den.gif"]}]}]}]);
  assert.equal(linked[0].cmeIDs[0],"CME-1");
  assert.equal(linked[0].simulationOutputLinks.length,1);
});
