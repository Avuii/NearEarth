import type { EmailAlertSettings, NeoAlert } from "../services/nearEarthApi";

export const asteroidRuleStorageKey = "nearearth-alert-rule-preferences";
export const defaultAlertPreferences = {
  frequency: "daily" as "daily" | "weekly",
  deliveryTime: "09:00",
  timeZoneId: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
  days: 7,
  objectQuery: "",
  hazardousOnly: false,
  maxDistanceLd: "",
  minDiameterMeters: "",
  minVelocityKmS: "",
  minimumKp: "",
  minimumRadioBlackout: "",
  minimumSolarRadiation: "",
  minimumGeomagneticStorm: "",
  alertMinimumVelocityKmS: "",
  alertUpcomingWithinDays: "",
};

export function readAlertPreferences(storage: Pick<Storage, "getItem"> = localStorage) {
  try {
    return { ...defaultAlertPreferences, ...JSON.parse(storage.getItem(asteroidRuleStorageKey) ?? "{}") } as typeof defaultAlertPreferences;
  } catch {
    return defaultAlertPreferences;
  }
}

export function readAsteroidMonitoringSettings(storage: Pick<Storage, "getItem"> = localStorage): EmailAlertSettings {
  const preferences = readAlertPreferences(storage);
  return {
    email: "", language: "en", maxEmailsPerCheck: 1,
    enableVeryClose: storage.getItem("nearearth-alert-very-close") !== "false",
    enableLargeObject: storage.getItem("nearearth-alert-large") !== "false",
    enablePotentiallyHazardous: storage.getItem("nearearth-alert-pha") !== "false",
    veryCloseMaxLd: Number(storage.getItem("nearearth-alert-close-ld") ?? 5),
    largeMinDiameterMeters: Number(storage.getItem("nearearth-alert-large-meter") ?? 300),
    days: preferences.days,
    timeZoneId: preferences.timeZoneId,
    objectQuery: preferences.objectQuery,
    hazardousOnly: preferences.hazardousOnly,
    maxDistanceLd: preferences.maxDistanceLd ? Number(preferences.maxDistanceLd) : null,
    minDiameterMeters: preferences.minDiameterMeters ? Number(preferences.minDiameterMeters) : null,
    minVelocityKmS: preferences.minVelocityKmS ? Number(preferences.minVelocityKmS) : null,
    alertMinimumVelocityKmS: preferences.alertMinimumVelocityKmS ? Number(preferences.alertMinimumVelocityKmS) : null,
    alertUpcomingWithinDays: preferences.alertUpcomingWithinDays ? Number(preferences.alertUpcomingWithinDays) : null,
  };
}

export function hasAsteroidRules(settings: EmailAlertSettings) {
  return settings.enableVeryClose || settings.enableLargeObject || settings.enablePotentiallyHazardous ||
    settings.alertMinimumVelocityKmS != null || settings.alertUpcomingWithinDays != null;
}

export type AsteroidNotice = {
  id: string; objectId: string; title: string; titlePL: string;
  description: string; descriptionPL: string; high: boolean; time: string;
};

const asteroidRules: Record<number, { id: string; en: string; pl: string }> = {
  1: { id: "close", en: "Close approach", pl: "Bliskie zbliżenie" },
  2: { id: "large", en: "Large diameter object", pl: "Obiekt o dużej średnicy" },
  3: { id: "pha", en: "PHA object detected", pl: "Wykryto obiekt PHA" },
  6: { id: "speed", en: "High relative velocity", pl: "Duża prędkość względna" },
  7: { id: "upcoming", en: "Upcoming approach", pl: "Nadchodzący przelot" },
};

export function toAsteroidNotice(alert: NeoAlert): AsteroidNotice | null {
  const rule = asteroidRules[alert.ruleType];
  if (!rule) return null;
  return {
    // Keep the identifiers used by earlier in-app notifications, so existing read state survives.
    id: `${rule.id}-${alert.objectId}-${alert.closeApproachDate}`,
    objectId: alert.objectId,
    title: rule.en,
    titlePL: rule.pl,
    description: `${alert.objectName} · ${alert.reasonEn}`,
    descriptionPL: `${alert.objectName} · ${alert.reasonPl}`,
    high: alert.severity === "High" || alert.severity === "Critical",
    time: alert.closeApproachDate,
  };
}
