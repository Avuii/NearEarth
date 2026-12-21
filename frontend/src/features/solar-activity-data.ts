import { parseUtc } from "./shared";

export type SolarEvent = Record<string, unknown>;
export type SolarEventType = "flares" | "cmes" | "particles";
export const solarEventTypes: SolarEventType[] = ["flares", "cmes", "particles"];
export const eventCodes = { flares: "FLR", cmes: "CME", particles: "SEP" } as const;

export function scalar(value: unknown): string | number | undefined {
  return typeof value === "string" && value.trim() ? value :
    typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

export function records(value: unknown): SolarEvent[] {
  return Array.isArray(value) ? value.filter((row): row is SolarEvent =>
    row !== null && typeof row === "object" && !Array.isArray(row)) : [];
}

export function instant(value: unknown) {
  return typeof value === "string" ? parseUtc(value) : NaN;
}

export function eventTime(row: SolarEvent) {
  return instant(row.beginTime ?? row.startTime ?? row.eventTime ?? row.peakTime ?? row.modelCompletionTime);
}

export function eventId(row: SolarEvent) {
  return String(scalar(row.flrID ?? row.activityID ?? row.sepID ?? row.simulationID) ?? "");
}

export function cmeAnalysis(row: SolarEvent) {
  const analyses = records(row.cmeAnalyses);
  return analyses.find(item => item.isMostAccurate === true) ?? analyses[0];
}

export function instrumentNames(row: SolarEvent) {
  return records(row.instruments).map(item => scalar(item.displayName ?? item.name)).filter(Boolean).join(", ");
}

export function relatedIds(row: SolarEvent) {
  return [...new Set(records(row.linkedEvents).map(item => scalar(item.activityID)).filter(Boolean).map(String))];
}

export function modelCmeIds(row: SolarEvent) {
  const ids = Array.isArray(row.cmeIDs) ? row.cmeIDs.map(item =>
    typeof item === "object" && item !== null ? scalar((item as SolarEvent).activityID ?? (item as SolarEvent).cmeID) : scalar(item)
  ) : [];
  return [...new Set([...ids.filter(Boolean).map(String), ...relatedIds(row).filter(id => id.includes("-CME-"))])].sort();
}

export function modelKey(row:SolarEvent) {
  const identifier=String(row.simulationID??row.link??"");
  return identifier.match(/WSA-ENLIL\/(\d+)/i)?.[1]??(identifier||String(eventTime(row)));
}

export function connectCmeModels(models:SolarEvent[],cmes:SolarEvent[]) {
  const linked=new Map<string,{ids:Set<string>;outputs:Set<string>}>();
  for(const event of cmes)for(const analysis of records(event.cmeAnalyses))for(const model of records(analysis.enlilList)){
    const key=modelKey(model);if(!key||key==="NaN")continue;
    const entry=linked.get(key)??{ids:new Set<string>(),outputs:new Set<string>()};
    for(const id of [...modelCmeIds(model),eventId(event)])if(id)entry.ids.add(id);
    if(Array.isArray(model.simulationOutputLinks))for(const output of model.simulationOutputLinks)if(typeof output==="string")entry.outputs.add(output);
    linked.set(key,entry);
  }
  return models.map(model=>{const entry=linked.get(modelKey(model));if(!entry)return model;
    return {...model,cmeIDs:[...new Set([...modelCmeIds(model),...entry.ids])],simulationOutputLinks:[...new Set([...(Array.isArray(model.simulationOutputLinks)?model.simulationOutputLinks:[]),...entry.outputs])]};
  });
}

export function modelStatus(row: SolarEvent, now: number) {
  const arrival = instant(row.estimatedShockArrivalTime);
  if (Number.isFinite(arrival)) return arrival > now ? "upcoming" : "archived";
  return row.isEarthGB === false && row.isEarthMinorImpact === false ? "no-arrival" : "unknown";
}

export function groupModels(rows: SolarEvent[]) {
  const groups = new Map<string, SolarEvent[]>();
  for (const row of rows) {
    const ids = modelCmeIds(row);
    const key = ids.length ? ids.join(" · ") : eventId(row) || String(eventTime(row));
    const current = groups.get(key) ?? [];
    if (!current.some(item => modelKey(item) === modelKey(row))) current.push(row);
    groups.set(key, current);
  }
  return [...groups].map(([key, models]) => ({
    key, models: models.sort((a,b) => eventTime(b)-eventTime(a))
  }));
}

export function withinEventDates(row: SolarEvent, start: string, end: string) {
  const time = eventTime(row);
  return Number.isFinite(time) && time >= Date.parse(start + "T00:00:00Z") &&
    time < Date.parse(end + "T00:00:00Z") + 86400000;
}

export function flareClasses(rows: SolarEvent[]) {
  return ["A","B","C","M","X"].map(label => ({
    label, value: rows.filter(row => typeof row.classType === "string" &&
      row.classType.toUpperCase().startsWith(label)).length
  }));
}
