export type ApproachStatus = "upcoming" | "past" | "today" | "unknown";

export function approachStatus(epoch: number | null | undefined, date: string | undefined, now: number): ApproachStatus {
  if (typeof epoch === "number" && Number.isFinite(epoch) && epoch > 0) {
    return epoch > now ? "upcoming" : "past";
  }
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return "unknown";
  const day = Date.parse(date);
  if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== date) return "unknown";
  const today = new Date(now).toISOString().slice(0, 10);
  return date === today ? "today" : date > today ? "upcoming" : "past";
}
