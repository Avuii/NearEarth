import { recordDataSync } from "../lib/data-sync";
import type { DashboardResponse } from "../types/dashboard";

export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:5272").replace(/\/$/, "");

export interface EmailAlertSettings {
  email: string;
  emailEnabled?: boolean;
  language: "pl" | "en";
  enableVeryClose: boolean;
  enableLargeObject: boolean;
  enablePotentiallyHazardous: boolean;
  veryCloseMaxLd: number;
  largeMinDiameterMeters: number;
  startDate?: string;
  days: number;
  maxEmailsPerCheck: number;
  frequency?: "daily" | "weekly";
  deliveryTime?: string;
  timeZoneId?: string;
  objectQuery?: string | null;
  hazardousOnly?: boolean;
  maxDistanceLd?: number | null;
  minDiameterMeters?: number | null;
  minVelocityKmS?: number | null;
  minimumKp?: number | null;
  minimumRadioBlackout?: number | null;
  minimumSolarRadiation?: number | null;
  minimumGeomagneticStorm?: number | null;
  alertMinimumVelocityKmS?: number | null;
  alertUpcomingWithinDays?: number | null;
}

export interface NeoAlert {
  alertId: string;
  ruleType: number;
  objectId: string;
  objectName: string;
  closeApproachDate: string;
  missDistanceLunar: number;
  diameterAverageMeters: number;
  velocityKilometersPerSecond: number;
  isPotentiallyHazardous: boolean;
  reasonEn: string;
  reasonPl: string;
  severity: string;
  createdAtUtc: string;
  observedAtUtc?: string | null;
}

export interface NotificationResult {
  success: boolean;
  skipped: boolean;
  alertId: string;
  message: string;
}

export interface AlertCheckResponse {
  totalAlertsFound: number;
  sentCount: number;
  skippedCount: number;
  lastSyncedAtUtc: string;
  alerts: NeoAlert[];
  results: NotificationResult[];
}

export interface AlertSubscription {
  id: string;
  settings: EmailAlertSettings;
  enabled: boolean;
  lastCheckedAtUtc: string | null;
  lastSentAtUtc: string | null;
  lastError: string | null;
  checkIntervalMinutes: number;
  nextCheckAtUtc?: string | null;
  passReminders?: SatellitePassReminder[];
  pushEnabled?: boolean;
  smsEnabled?: boolean;
  smsPhoneMasked?: string | null;
  smsVerificationPending?: boolean;
  channelHistory?: ChannelDelivery[];
}

export type RemoteChannel = "push" | "sms";
export interface ChannelDelivery {
  channel: RemoteChannel;
  status: string;
  atUtc: string;
  alertCount: number;
  message: string;
}
export interface ChannelCapabilities { pushPublicKey: string | null; smsConfigured: boolean }
export interface ChannelSendResult { status: string; message: string }
export interface BrowserPushRegistration { endpoint: string; p256dh: string; auth: string; applicationServerKey: string }

export interface SatellitePassReminder {
  id: string;
  noradId: number;
  name: string;
  riseAtUtc: string;
  nextAttemptAtUtc: string;
  status: "pending" | "sent" | "partial" | "expired" | "cancelled" | "failed" | "unknown";
  sentAtUtc?: string | null;
  lastError?: string | null;
}

export async function getDashboardData(startDate?: string, endDate?: string, forceRefresh = false, allowArchivedFallback = false) {
  const params = new URLSearchParams();

  if (startDate) {
    params.append("startDate", startDate);
  }

  if (endDate) {
    params.append("endDate", endDate);
  }

  if (forceRefresh) {
    params.append("forceRefresh", "true");
  }
  if(allowArchivedFallback)params.append("allowArchivedFallback","true");

  const query = params.toString();
  const url = query
    ? `${API_URL}/api/dashboard?${query}`
    : `${API_URL}/api/dashboard`;

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error("Failed to fetch dashboard data");
  }

  const data: DashboardResponse = await response.json();
  recordDataSync(data.lastSyncedAtUtc);
  return data;
}

export async function getDashboardRangeData(days = 30, startDate?: string, forceRefresh = false) {
  const params = new URLSearchParams();

  params.append("days", String(days));

  if (startDate) {
    params.append("startDate", startDate);
  }

  if (forceRefresh) {
    params.append("forceRefresh", "true");
  }

  const response = await fetch(
    `${API_URL}/api/dashboard/range?${params.toString()}`
  );

  if (!response.ok) {
    throw new Error("Failed to fetch dashboard range data");
  }

  const data: DashboardResponse = await response.json();
  recordDataSync(data.lastSyncedAtUtc);
  return data;
}

export async function getNeoFeed(startDate: string, endDate: string) {
  const response = await fetch(
    `${API_URL}/api/neos/feed?startDate=${startDate}&endDate=${endDate}`
  );

  if (!response.ok) {
    throw new Error("Failed to fetch NEO feed");
  }

  return response.json();
}

export async function getAsteroidById(id: string) {
  const response = await fetch(`${API_URL}/api/neos/${id}`);

  if (!response.ok) {
    throw new Error("Failed to fetch asteroid details");
  }

  return response.json();
}

export async function browseAsteroids(page = 0, size = 20) {
  const response = await fetch(
    `${API_URL}/api/neos/browse?page=${page}&size=${size}`
  );

  if (!response.ok) {
    throw new Error("Failed to browse asteroids");
  }

  return response.json();
}

export async function checkEmailAlerts(settings: EmailAlertSettings) {
  const response = await fetch(`${API_URL}/api/alerts/check`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(settings),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.message || "Failed to check email alerts");
  }

  const result: AlertCheckResponse = await response.json();
  recordDataSync(result.lastSyncedAtUtc);
  return result;
}

export async function getEmailAlertHistory(subscriptionId?: string | null) {
  const path = subscriptionId ? `/api/alerts/subscriptions/${encodeURIComponent(subscriptionId)}/history` : "/api/alerts/history";
  const response = await fetch(`${API_URL}${path}`);

  if (!response.ok) {
    throw new Error("Failed to fetch email alert history");
  }

  return response.json() as Promise<NeoAlert[]>;
}

export async function getAlertSubscription(id: string): Promise<AlertSubscription | null> {
  const response = await fetch(`${API_URL}/api/alerts/subscriptions/${encodeURIComponent(id)}`);
  if (response.status === 404) return null;
  return readSubscriptionResponse(response);
}

export async function getChannelCapabilities(): Promise<ChannelCapabilities> {
  const response = await fetch(`${API_URL}/api/alerts/channels/capabilities`);
  if (!response.ok) throw new Error("Notification channels unavailable");
  return response.json();
}

async function channelRequest(id: string, path: string, method: string, body?: unknown) {
  const response = await fetch(`${API_URL}/api/alerts/subscriptions/${encodeURIComponent(id)}/channels/${path}`, {
    method,
    ...(body === undefined ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(response.status === 429 ? "Notification request rate limit reached. Try again later." : error?.message ?? "Notification channel request failed");
  }
  return response;
}

export async function registerBrowserPush(id: string, registration: BrowserPushRegistration) {
  await channelRequest(id, "push", "PUT", registration);
}

export async function disableRemoteChannel(id: string, channel: RemoteChannel) {
  await channelRequest(id, channel, "DELETE");
}

export async function requestSmsVerification(id: string, phoneNumber: string, consent: boolean) {
  await channelRequest(id, "sms/verify", "POST", { phoneNumber, consent });
}

export async function confirmSmsVerification(id: string, code: string) {
  await channelRequest(id, "sms/confirm", "POST", { code });
}

export async function testRemoteChannel(id: string, channel: RemoteChannel): Promise<ChannelSendResult> {
  return (await channelRequest(id, `${channel}/test`, "POST")).json();
}

export async function scheduleSatellitePass(id: string, noradId: number, name: string, rise: number): Promise<SatellitePassReminder> {
  const response = await fetch(`${API_URL}/api/alerts/subscriptions/${encodeURIComponent(id)}/passes`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ noradId, name, riseAtUtc: new Date(rise).toISOString() }),
  });
  if (!response.ok) throw new Error("Could not schedule email reminder");
  return response.json();
}

export async function cancelSatellitePass(id: string, reminderId: string): Promise<void> {
  const response = await fetch(`${API_URL}/api/alerts/subscriptions/${encodeURIComponent(id)}/passes/${encodeURIComponent(reminderId)}`, { method: "DELETE" });
  if (!response.ok) throw new Error("Could not cancel email reminder");
}

export async function saveAlertSubscription(settings: EmailAlertSettings, id?: string, enabled = true): Promise<AlertSubscription> {
  const response = await fetch(`${API_URL}/api/alerts/subscriptions${id ? `/${encodeURIComponent(id)}` : ""}?enabled=${enabled}`, {
    method: id ? "PUT" : "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(settings),
  });
  return readSubscriptionResponse(response);
}

export async function disableAlertSubscription(id: string) {
  const response = await fetch(`${API_URL}/api/alerts/subscriptions/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!response.ok) throw new Error("Could not disable automatic email alerts");
}

async function readSubscriptionResponse(response: Response): Promise<AlertSubscription> {
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.message || "Could not save automatic email alerts");
  }
  return response.json();
}

export async function previewAlertRules(settings: EmailAlertSettings): Promise<{alerts: NeoAlert[]; sources: Record<string,string>}> {
  const response = await fetch(API_URL + "/api/alerts/preview", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({ ...settings, email: "" })});
  if(!response.ok) throw new Error("Could not preview rules");
  return response.json();
}
export async function sendTestAlert(id:string):Promise<NotificationResult> {
  const response=await fetch(API_URL+"/api/alerts/subscriptions/"+encodeURIComponent(id)+"/test",{method:"POST"});
  if(!response.ok)throw new Error(response.status===429?"Test email rate limit exceeded":"Test email failed");
  return response.json();
}
