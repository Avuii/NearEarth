export const densityProfile = [[100,5.604e-7],[200,2.541e-10],[300,1.916e-11],[400,2.803e-12],[600,1.137e-13]] as const;
export function densityAt(altitude:number) {
  if(!Number.isFinite(altitude)||altitude<100||altitude>600)return null;
  const upper=densityProfile.findIndex(([height])=>height>=altitude);
  if(upper===0)return densityProfile[0][1];
  const [a,first]=densityProfile[upper-1],[b,last]=densityProfile[upper];
  return Math.exp(Math.log(first)+(Math.log(last)-Math.log(first))*(altitude-a)/(b-a));
}
export function dragAcceleration(altitude:number,speedKmS:number,ratio:number) {
  const density=densityAt(altitude);
  if(density===null||!Number.isFinite(speedKmS)||speedKmS<=0||speedKmS>20||!Number.isFinite(ratio)||ratio<=0||ratio>100)return null;
  return .5*density*(speedKmS*1000)**2*ratio;
}
