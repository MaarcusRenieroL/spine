import {
  RECURRENCE_WEEKDAYS,
  type RecurrenceRule,
  type RecurrenceUnit,
  type RecurrenceWeekday,
} from "@spine/types";
import { addDays, getDayOfWeek, parseDateString, toDateString } from "../habits/date-utils.js";

export type ParsedRecurrence =
  | { kind: "NONE" }
  | {
      kind: "CUSTOM";
      interval: number;
      unit: RecurrenceUnit;
      weekdays?: RecurrenceWeekday[];
      monthDay?: number;
    };

export interface CustomRecurrenceSpec {
  interval: number;
  unit: RecurrenceUnit;
  weekdays?: RecurrenceWeekday[];
  monthDay?: number;
}

const WEEKDAY_ORDER = new Map<RecurrenceWeekday, number>(
  RECURRENCE_WEEKDAYS.map((d, idx) => [d, idx]),
);

const WEEKDAY_LABELS: Record<RecurrenceWeekday, string> = {
  MO: "Mon",
  TU: "Tue",
  WE: "Wed",
  TH: "Thu",
  FR: "Fri",
  SA: "Sat",
  SU: "Sun",
};

const JS_DOW_TO_CODE: readonly RecurrenceWeekday[] = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

function clampInterval(n: number): number {
  if (!Number.isFinite(n)) return 1;
  return Math.max(1, Math.min(365, Math.round(n)));
}

function daysInMonth(year: number, monthIndex0: number): number {
  return new Date(year, monthIndex0 + 1, 0).getDate();
}

function toUtcMs(dateStr: string): number {
  const [y, m, d] = dateStr.split("-").map(Number);
  return Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1);
}

function calendarDayDiff(startDate: string, targetDate: string): number {
  return Math.round((toUtcMs(targetDate) - toUtcMs(startDate)) / 86_400_000);
}

function getMondayUtcMs(dateStr: string): number {
  const dow = getDayOfWeek(dateStr); // 0=Sun..6=Sat
  const offsetToMon = dow === 0 ? -6 : 1 - dow;
  return toUtcMs(dateStr) + offsetToMon * 86_400_000;
}

function sortWeekdays(days?: readonly RecurrenceWeekday[]): RecurrenceWeekday[] | undefined {
  if (!days || days.length === 0) return undefined;
  const unique = Array.from(new Set(days));
  unique.sort((a, b) => (WEEKDAY_ORDER.get(a) ?? 9) - (WEEKDAY_ORDER.get(b) ?? 9));
  return unique;
}

export function parseRecurrenceRule(rule?: RecurrenceRule | null): ParsedRecurrence {
  if (!rule || rule === "NONE") return { kind: "NONE" };
  switch (rule) {
    case "DAILY":
      return { kind: "CUSTOM", interval: 1, unit: "DAYS" };
    case "WEEKDAYS":
      return {
        kind: "CUSTOM",
        interval: 1,
        unit: "WEEKS",
        weekdays: ["MO", "TU", "WE", "TH", "FR"],
      };
    case "WEEKLY":
      return { kind: "CUSTOM", interval: 1, unit: "WEEKS" };
    case "MONTHLY":
      return { kind: "CUSTOM", interval: 1, unit: "MONTHS" };
    case "YEARLY":
      return { kind: "CUSTOM", interval: 1, unit: "YEARS" };
  }

  const weekMatch =
    /^EVERY:([1-9]\d{0,2}):WEEKS:((?:MO|TU|WE|TH|FR|SA|SU)(?:,(?:MO|TU|WE|TH|FR|SA|SU))*)$/.exec(
      rule,
    );
  if (weekMatch?.[1] && weekMatch[2]) {
    const weekdays = sortWeekdays(weekMatch[2].split(",") as RecurrenceWeekday[]);
    return {
      kind: "CUSTOM",
      interval: clampInterval(Number(weekMatch[1])),
      unit: "WEEKS",
      weekdays,
    };
  }

  const monthDayMatch = /^EVERY:([1-9]\d{0,2}):MONTHS:DAY:([1-9]|[12]\d|3[01])$/.exec(rule);
  if (monthDayMatch?.[1] && monthDayMatch[2]) {
    return {
      kind: "CUSTOM",
      interval: clampInterval(Number(monthDayMatch[1])),
      unit: "MONTHS",
      monthDay: Number(monthDayMatch[2]),
    };
  }

  const basicMatch = /^EVERY:([1-9]\d{0,2}):(DAYS|WEEKS|MONTHS|YEARS)$/.exec(rule);
  if (basicMatch?.[1] && basicMatch[2]) {
    return {
      kind: "CUSTOM",
      interval: clampInterval(Number(basicMatch[1])),
      unit: basicMatch[2] as RecurrenceUnit,
    };
  }

  return { kind: "NONE" };
}

export function serializeRecurrenceRule(spec: CustomRecurrenceSpec): RecurrenceRule {
  const interval = clampInterval(spec.interval);
  const weekdays = spec.unit === "WEEKS" ? sortWeekdays(spec.weekdays) : undefined;
  const monthDay =
    spec.unit === "MONTHS" && spec.monthDay !== undefined
      ? Math.max(1, Math.min(31, Math.round(spec.monthDay)))
      : undefined;

  if (interval === 1 && !weekdays && !monthDay) {
    if (spec.unit === "DAYS") return "DAILY";
    if (spec.unit === "WEEKS") return "WEEKLY";
    if (spec.unit === "MONTHS") return "MONTHLY";
    if (spec.unit === "YEARS") return "YEARLY";
  }

  if (
    interval === 1 &&
    spec.unit === "WEEKS" &&
    weekdays &&
    weekdays.join(",") === "MO,TU,WE,TH,FR"
  ) {
    return "WEEKDAYS";
  }

  if (spec.unit === "WEEKS" && weekdays && weekdays.length > 0) {
    return `EVERY:${interval}:WEEKS:${weekdays.join(",")}`;
  }

  if (spec.unit === "MONTHS" && monthDay !== undefined) {
    return `EVERY:${interval}:MONTHS:DAY:${monthDay}`;
  }

  return `EVERY:${interval}:${spec.unit}`;
}

export function formatRecurrenceLabel(rule?: RecurrenceRule | null): string {
  if (!rule || rule === "NONE") return "Does not repeat";
  switch (rule) {
    case "DAILY":
      return "Daily";
    case "WEEKDAYS":
      return "Weekdays (Mon–Fri)";
    case "WEEKLY":
      return "Weekly";
    case "MONTHLY":
      return "Monthly";
    case "YEARLY":
      return "Yearly";
  }

  const parsed = parseRecurrenceRule(rule);
  if (parsed.kind === "NONE") return "Does not repeat";

  const unitWord = (unit: RecurrenceUnit, count: number): string => {
    const singular = unit.slice(0, -1).toLowerCase();
    return count === 1 ? singular : unit.toLowerCase();
  };

  if (parsed.unit === "WEEKS" && parsed.weekdays && parsed.weekdays.length > 0) {
    const dayStr = parsed.weekdays.map((d) => WEEKDAY_LABELS[d]).join(", ");
    return parsed.interval === 1
      ? `Weekly (${dayStr})`
      : `Every ${parsed.interval} weeks (${dayStr})`;
  }

  if (parsed.unit === "MONTHS" && parsed.monthDay !== undefined) {
    return parsed.interval === 1
      ? `Monthly on day ${parsed.monthDay}`
      : `Every ${parsed.interval} months on day ${parsed.monthDay}`;
  }

  return `Every ${parsed.interval} ${unitWord(parsed.unit, parsed.interval)}`;
}

export function matchesRecurrenceOnDate(
  startDate: string,
  rule: RecurrenceRule,
  targetDate: string,
): boolean {
  if (targetDate < startDate) return false;
  const parsed = parseRecurrenceRule(rule);
  if (parsed.kind === "NONE") return targetDate === startDate;

  switch (parsed.unit) {
    case "DAYS": {
      const diff = calendarDayDiff(startDate, targetDate);
      return diff >= 0 && diff % parsed.interval === 0;
    }
    case "WEEKS": {
      if (parsed.weekdays && parsed.weekdays.length > 0) {
        const targetCode = JS_DOW_TO_CODE[getDayOfWeek(targetDate)];
        if (!targetCode || !parsed.weekdays.includes(targetCode)) return false;
        const weekDiff = Math.round(
          (getMondayUtcMs(targetDate) - getMondayUtcMs(startDate)) / (7 * 86_400_000),
        );
        return weekDiff >= 0 && weekDiff % parsed.interval === 0;
      }
      const diff = calendarDayDiff(startDate, targetDate);
      return diff >= 0 && diff % (parsed.interval * 7) === 0;
    }
    case "MONTHS": {
      const startParts = startDate.split("-").map(Number);
      const targetParts = targetDate.split("-").map(Number);
      const sy = startParts[0] ?? 2026;
      const sm = (startParts[1] ?? 1) - 1;
      const sd = startParts[2] ?? 1;
      const ty = targetParts[0] ?? 2026;
      const tm = (targetParts[1] ?? 1) - 1;
      const td = targetParts[2] ?? 1;

      const monthDiff = (ty - sy) * 12 + (tm - sm);
      if (monthDiff < 0 || monthDiff % parsed.interval !== 0) return false;
      const desiredDay = parsed.monthDay ?? sd;
      const expectedDay = Math.min(desiredDay, daysInMonth(ty, tm));
      return td === expectedDay;
    }
    case "YEARS": {
      const startParts = startDate.split("-").map(Number);
      const targetParts = targetDate.split("-").map(Number);
      const sy = startParts[0] ?? 2026;
      const sm = (startParts[1] ?? 1) - 1;
      const sd = startParts[2] ?? 1;
      const ty = targetParts[0] ?? 2026;
      const tm = (targetParts[1] ?? 1) - 1;
      const td = targetParts[2] ?? 1;

      const yearDiff = ty - sy;
      if (yearDiff < 0 || yearDiff % parsed.interval !== 0) return false;
      if (tm !== sm) return false;
      const expectedDay = Math.min(sd, daysInMonth(ty, tm));
      return td === expectedDay;
    }
  }
}

export function nextRecurringDate(currentDue: string | null, rule: RecurrenceRule): string {
  const base = currentDue ?? toDateString();
  const parsed = parseRecurrenceRule(rule);
  if (parsed.kind === "NONE") return base;

  switch (parsed.unit) {
    case "DAYS":
      return addDays(base, parsed.interval);
    case "WEEKS": {
      if (parsed.weekdays && parsed.weekdays.length > 0) {
        const maxSearchDays = parsed.interval * 7 + 7;
        for (let offset = 1; offset <= maxSearchDays; offset += 1) {
          const candidate = addDays(base, offset);
          if (matchesRecurrenceOnDate(base, rule, candidate)) {
            return candidate;
          }
        }
      }
      return addDays(base, parsed.interval * 7);
    }
    case "MONTHS": {
      const d = parseDateString(base);
      const desiredDay = parsed.monthDay ?? d.getDate();
      const targetMonthIdx = d.getMonth() + parsed.interval;
      const targetYear = d.getFullYear() + Math.floor(targetMonthIdx / 12);
      const normalizedMonth = ((targetMonthIdx % 12) + 12) % 12;
      const clampedDay = Math.min(desiredDay, daysInMonth(targetYear, normalizedMonth));
      return toDateString(new Date(targetYear, normalizedMonth, clampedDay));
    }
    case "YEARS": {
      const d = parseDateString(base);
      const targetYear = d.getFullYear() + parsed.interval;
      const month = d.getMonth();
      const clampedDay = Math.min(d.getDate(), daysInMonth(targetYear, month));
      return toDateString(new Date(targetYear, month, clampedDay));
    }
  }
}

export function recurrenceRuleToRrule(rule: RecurrenceRule): string | null {
  if (!rule || rule === "NONE") return null;
  if (rule === "WEEKDAYS") return "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR";

  const parsed = parseRecurrenceRule(rule);
  if (parsed.kind === "NONE") return null;

  const freqMap: Record<RecurrenceUnit, string> = {
    DAYS: "DAILY",
    WEEKS: "WEEKLY",
    MONTHS: "MONTHLY",
    YEARS: "YEARLY",
  };
  const parts = [`FREQ=${freqMap[parsed.unit]}`];
  if (parsed.interval > 1) {
    parts.push(`INTERVAL=${parsed.interval}`);
  }
  if (parsed.unit === "WEEKS" && parsed.weekdays && parsed.weekdays.length > 0) {
    parts.push(`BYDAY=${parsed.weekdays.join(",")}`);
  }
  if (parsed.unit === "MONTHS" && parsed.monthDay !== undefined) {
    parts.push(`BYMONTHDAY=${parsed.monthDay}`);
  }
  return parts.join(";");
}

export function rruleToRecurrenceRule(raw: string): RecurrenceRule {
  const upper = raw.toUpperCase();
  const freqMatch = /\bFREQ=(DAILY|WEEKLY|MONTHLY|YEARLY)\b/.exec(upper);
  if (!freqMatch?.[1]) return "NONE";

  const intervalMatch = /\bINTERVAL=(\d+)\b/.exec(upper);
  const interval = clampInterval(intervalMatch?.[1] ? Number(intervalMatch[1]) : 1);

  const byDayMatch = /\bBYDAY=([A-Z,]+)\b/.exec(upper);
  const weekdays = byDayMatch?.[1]
    ? sortWeekdays(
        byDayMatch[1]
          .split(",")
          .filter((d): d is RecurrenceWeekday =>
            (RECURRENCE_WEEKDAYS as readonly string[]).includes(d),
          ),
      )
    : undefined;

  const byMonthDayMatch = /\bBYMONTHDAY=(\d+)\b/.exec(upper);
  const rawMonthDay = byMonthDayMatch?.[1] ? Number(byMonthDayMatch[1]) : undefined;
  const monthDay =
    rawMonthDay !== undefined && rawMonthDay >= 1 && rawMonthDay <= 31 ? rawMonthDay : undefined;

  const unitMap: Record<string, RecurrenceUnit> = {
    DAILY: "DAYS",
    WEEKLY: "WEEKS",
    MONTHLY: "MONTHS",
    YEARLY: "YEARS",
  };
  const unit = unitMap[freqMatch[1]] ?? "DAYS";
  return serializeRecurrenceRule({ interval, unit, weekdays, monthDay });
}
