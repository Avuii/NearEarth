import type { Elements } from './orbits';
import { monitoringApi, type Snapshot, type Source } from './shared';

export type WatchedSatellite = { id: number; name: string; group: string; updatedAt: string; note?: string };
export type Metadata = { objectType: string; operationalStatus: string | null; ownerCode: string | null; launchDate: string | null };
export interface Catalog extends Source {
  total: number; page: number; size: number; items: Elements[]; distribution: Record<string, number>;
  inclination: Record<string, number>; altitude: Record<string, number>;
  metadata?: Record<number, Metadata> | null; metadataSource?: Source | null;
  layers?: Record<string, number> | null; launchYears?: Record<string, number> | null;
  classification?: Record<string, Record<string, number>> | null;
  density?: number[][]; sceneItems?: Elements[] | null;
}

const sceneCache = new Map<string, { expires: number; data: Catalog }>();

export async function getCatalog(query = "") {
  const scene = new URLSearchParams(query).has("sceneSize");
  const cached = scene ? sceneCache.get(query) : undefined;
  if (cached && cached.expires > Date.now()) return cached.data;
  const data = await monitoringApi<Catalog>("satellites" + (query ? "?" + query : ""));
  if (scene && data.status === "available") {
    if (sceneCache.size >= 8) sceneCache.delete(sceneCache.keys().next().value!);
    sceneCache.set(query, { expires: Date.now() + 120000, data });
  }
  return data;
}

export function getSatellite(id: number, group?: string, metadata = false) {
  const params = new URLSearchParams();
  if (group) params.set("group", group);
  if (metadata) params.set("metadata", "true");
  return monitoringApi<Snapshot<Elements> & { metadata?: Metadata | null; metadataSource?: Source | null }>(
    `satellites/${id}${params.size ? "?" + params : ""}`);
}

export function satelliteLink(id: number, group?: string) {
  return `/satellites/object/${id}${group ? "?group=" + encodeURIComponent(group) : ""}`;
}
