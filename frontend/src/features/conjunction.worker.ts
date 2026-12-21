import { screenConjunction, type Elements } from "./orbits";
export type ConjunctionRequest={first:Elements;second:Elements;start:number;end:number};
self.onmessage=({data}:MessageEvent<ConjunctionRequest>)=>self.postMessage(screenConjunction(data.first,data.second,data.start,data.end));
