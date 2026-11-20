/**
 * Pure local-date helpers using YYYY-MM-DD strings (timezone-safe for calendar days).
 */

export function toDateString(input: Date | number = new Date()): string {
  const d = typeof input === "number" ? new Date(input) : input;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseDateString(dateStr: string): Date {
  const parts = dateStr.split("-").map(Number);
  const y = parts[0] ?? 1970;
  const m = parts[1] ?? 1;
  const d = parts[2] ?? 1;
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function addDays(dateStr: string, deltaDays: number): string {
  const d = parseDateString(dateStr);
  d.setDate(d.getDate() + deltaDays);
  return toDateString(d);
}

export function diffDays(fromDateStr: string, toDateStr: string): number {
  const from = parseDateString(fromDateStr);
  const to = parseDateString(toDateStr);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((to.getTime() - from.getTime()) / msPerDay);
}

/** 0 = Sunday .. 6 = Saturday */
export function getDayOfWeek(dateStr: string): number {
  return parseDateString(dateStr).getDay();
}

/** Returns Monday YYYY-MM-DD of the ISO week containing `dateStr`. */
export function getWeekStartMonday(dateStr: string): string {
  const dow = getDayOfWeek(dateStr);
  const offset = dow === 0 ? -6 : 1 - dow;
  return addDays(dateStr, offset);
}

export function getCurrentHhmm(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}
