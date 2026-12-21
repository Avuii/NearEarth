import { getAsteroidById } from "../services/nearEarthApi";
import { monitoringApi } from "./shared";

export type AsteroidElements = {
  a:number; e:number; i:number; node:number; perihelion:number; meanAnomaly:number; epoch:number; period:number;
};
export function readAsteroidElements(source: any): AsteroidElements | undefined {
  const data=source?.orbital_data??source?.orbitalData;
  if(!data)return;
  const read=(...keys:string[])=>{
    for(const key of keys){
      const value=data[key];
      if((typeof value==="number"||typeof value==="string"&&value.trim()!=="")&&Number.isFinite(Number(value)))return Number(value);
    }
    return NaN;
  };
  const a=read("semi_major_axis","semiMajorAxis"),e=read("eccentricity"),i=read("inclination"),node=read("ascending_node_longitude","ascendingNodeLongitude"),
    perihelion=read("perihelion_argument","perihelionArgument"),meanAnomaly=read("mean_anomaly","meanAnomaly"),julian=read("epoch_osculation","epochOsculation");
  if(![a,e,i,node,perihelion,meanAnomaly,julian].every(Number.isFinite)||a<=0||e<0||e>=1||i<0||i>180||julian<=0)return;
  const period=read("orbital_period","orbitalPeriod");
  return {a,e,i,node,perihelion,meanAnomaly,epoch:(julian-2440587.5)*86400000,period:period>0?period:365.25*Math.pow(a,1.5)};
}
export function eccentricAnomaly(mean:number,e:number){
  const angle=((mean%(2*Math.PI))+2*Math.PI)%(2*Math.PI);
  let low=0,high=2*Math.PI;
  for(let n=0;n<40;n++){
    const mid=(low+high)/2;
    if(mid-e*Math.sin(mid)<angle)low=mid;else high=mid;
  }
  return (low+high)/2;
}
const cache=new Map<string,Promise<any>>();
let nasaRetryAt=0;
type JplElements={spkId:string|null;name:string;designation?:string;semiMajorAxisAu:number|null;eccentricity:number|null;inclinationDeg:number|null;ascendingNodeDeg:number|null;perihelionArgumentDeg:number|null;meanAnomalyDeg:number|null;epochJdTdb:number|null;orbitalPeriodDays:number|null};
const jplLookup=(query:string)=>monitoringApi<{data:JplElements[]}>("neos/search?"+new URLSearchParams({q:query}));
export function loadAsteroidOrbit(id:string,name?:string){
  const existing=cache.get(id);if(existing)return existing;
  const request=(async()=>{
    let nasa:any;
    if(Date.now()>=nasaRetryAt){
      try {nasa=await getAsteroidById(id);if(readAsteroidElements(nasa))return nasa;}
      catch{nasaRetryAt=Date.now()+60000;}
    }
    const snapshot=await jplLookup("SPK "+id);
    let object=snapshot.data.length===1&&snapshot.data[0].spkId?snapshot.data[0]:undefined;
    if(!object&&name){
      const designation=name.match(/^\s*(\d{1,6})\s+\(/)?.[1]??name.trim().replace(/^\(|\)$/g,"").trim();
      const match=await jplLookup(designation);
      const normalize=(text:string|undefined)=>text?.toLowerCase().replace(/[^a-z0-9]/g,"");
      if(match.data.length===1&&match.data[0].spkId&&[match.data[0].designation,match.data[0].name].some(value=>normalize(value)===normalize(designation)))object=match.data[0];
    }
    if(!object)throw new Error("Orbital elements unavailable");
    const result={...nasa,id,name:object.name,orbital_data:{semi_major_axis:object.semiMajorAxisAu,eccentricity:object.eccentricity,inclination:object.inclinationDeg,ascending_node_longitude:object.ascendingNodeDeg,perihelion_argument:object.perihelionArgumentDeg,mean_anomaly:object.meanAnomalyDeg,epoch_osculation:object.epochJdTdb,orbital_period:object.orbitalPeriodDays}};
    if(!readAsteroidElements(result))throw new Error("Orbital elements unavailable");
    return result;
  })().catch(error=>{cache.delete(id);throw error;});
  cache.set(id,request);
  window.setTimeout(()=>{if(cache.get(id)===request)cache.delete(id);},6*3600000);
  return request;
}
