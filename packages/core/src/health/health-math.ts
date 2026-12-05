export function estimate1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return weightKg;
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export function detectPersonalRecord(
  previousSets: ReadonlyArray<{ weight_kg: number; reps: number; set_type?: string }>,
  weightKg: number,
  reps: number,
): boolean {
  if (weightKg <= 0 || reps <= 0) return false;
  const workingPrev = previousSets.filter((s) => s.set_type !== "WARMUP");
  if (workingPrev.length === 0) return true;
  const candidate1RM = estimate1RM(weightKg, reps);
  const maxPrev1RM = Math.max(...workingPrev.map((s) => estimate1RM(s.weight_kg, s.reps)));
  return candidate1RM > maxPrev1RM;
}

function parseHhmmToMinutes(hhmm: string): number {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr ?? 0);
  const m = Number(mStr ?? 0);
  return h * 60 + m;
}

export function computeSleepDurationMins(bedtimeHhmm: string, wakeHhmm: string): number {
  const bed = parseHhmmToMinutes(bedtimeHhmm);
  const wake = parseHhmmToMinutes(wakeHhmm);
  return wake >= bed ? wake - bed : 1440 - bed + wake;
}

export function computeSleepQualityScore(input: {
  durationMins: number;
  targetMins?: number;
  bedtimeHhmm: string;
  targetBedtimeHhmm?: string;
  morningRating: number;
}): number {
  const targetMins = Math.max(60, input.targetMins ?? 480);
  const durationRatio = Math.min(1, Math.max(0, input.durationMins / targetMins));
  const durationPoints = durationRatio * 50;

  const bedMins = parseHhmmToMinutes(input.bedtimeHhmm);
  const targetBedMins = parseHhmmToMinutes(input.targetBedtimeHhmm ?? "23:00");
  let diff = Math.abs(bedMins - targetBedMins);
  if (diff > 720) diff = 1440 - diff;
  // Full 25 pts within 15m, linear decay to 0 at 150m
  const consistencyRatio = diff <= 15 ? 1 : Math.max(0, 1 - (diff - 15) / 135);
  const consistencyPoints = consistencyRatio * 25;

  const clampedRating = Math.min(5, Math.max(1, input.morningRating));
  const morningPoints = ((clampedRating - 1) / 4) * 25;

  return Math.min(100, Math.max(0, Math.round(durationPoints + consistencyPoints + morningPoints)));
}

export function computeWeightMovingAverage(
  metrics: ReadonlyArray<{ metric_date: string; weight_kg: number }>,
  windowDays = 7,
): number | null {
  if (metrics.length === 0) return null;
  const sorted = [...metrics].sort((a, b) => b.metric_date.localeCompare(a.metric_date));
  const slice = sorted.slice(0, Math.max(1, windowDays));
  const sum = slice.reduce((acc, m) => acc + m.weight_kg, 0);
  return Math.round((sum / slice.length) * 10) / 10;
}

export function isHydrationEscalationDue(
  todayLogs: ReadonlyArray<{ logged_at_ms: number; amount_ml: number }>,
  nowMs: number,
  thresholdHours = 3,
  dayStartMs?: number,
): boolean {
  const thresholdMs = thresholdHours * 3600 * 1000;
  if (todayLogs.length === 0) {
    if (dayStartMs === undefined) return true;
    return nowMs - dayStartMs >= thresholdMs;
  }
  const latestMs = Math.max(...todayLogs.map((l) => l.logged_at_ms));
  return nowMs - latestMs >= thresholdMs;
}
