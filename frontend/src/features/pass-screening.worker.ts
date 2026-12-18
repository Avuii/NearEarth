import { predictPasses, type Elements } from "./orbits";

export type ScreeningRequest = {
  objects: Elements[];
  lat: number;
  lon: number;
  min: number;
  from: number;
  to: number;
};

type Pass = NonNullable<ReturnType<typeof predictPasses>>[number] & { object: Elements };
export type ScreeningResult = { passes: Pass[]; usable: number };

self.onmessage = ({ data }: MessageEvent<ScreeningRequest>) => {
  const { objects, lat, lon, min, from, to } = data;
  let usable = 0;
  const passes = objects.flatMap(object => {
    const predictions = predictPasses(object, lat, lon, min, from, to);
    if (!predictions) return [];
    usable++;
    return predictions.map(pass => ({ ...pass, object }));
  }).sort((a, b) => a.rise - b.rise);
  self.postMessage({ passes, usable } satisfies ScreeningResult);
};
