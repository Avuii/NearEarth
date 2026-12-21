export type AuroraGrid = Map<string,number>;
export type Projection="world"|"north"|"south";
export const wrapLon=(lon:number)=>((lon+180)%360+360)%360-180;
const cellKey=(lat:number,lon:number)=>Math.round(lat)+":"+wrapLon(Math.round(lon));
export function makeAuroraGrid(coordinates:[number,number,number][]) {
  const grid:AuroraGrid=new Map();
  for(const item of coordinates) {
    if(!Array.isArray(item)||item.length<3)continue;
    const [lon,lat,value]=item;
    if([lon,lat,value].every(Number.isFinite)&&lat>=-90&&lat<=90&&lon>=-180&&lon<=360&&value>=0&&value<=100)grid.set(cellKey(lat,lon),value);
  }
  return grid;
}
export function auroraValue(grid:AuroraGrid,lat:number,lon:number) {
  return grid.get(cellKey(lat,lon));
}
const rad=Math.PI/180;
export function mapPoint(x:number,y:number,width:number,height:number,mode:Projection):{lat:number;lon:number}|null {
  if(mode==="world")return x>=0&&x<=width&&y>=0&&y<=height?{lat:90-y/height*180,lon:wrapLon(x/width*360-180)}:null;
  const dx=(x-width/2)/(width/2),dy=(y-height/2)/(height/2);
  const distance=Math.hypot(dx,dy);
  if(distance>1)return null;
  return {lat:(mode==="north"?1:-1)*(90-90*distance),lon:wrapLon(Math.atan2(dx,mode==="north"?-dy:dy)/rad)};
}
export function project(lat:number,lon:number,width:number,height:number,mode:Projection) {
  if(mode==="world")return {x:(wrapLon(lon)+180)/360*width,y:(90-lat)/180*height};
  if(mode==="north"&&lat<0||mode==="south"&&lat>0)return null;
  const radius=(90-Math.abs(lat))/90;
  return {x:width/2+Math.sin(lon*rad)*radius*width/2,y:height/2+(mode==="north"?-1:1)*Math.cos(lon*rad)*radius*height/2};
}
