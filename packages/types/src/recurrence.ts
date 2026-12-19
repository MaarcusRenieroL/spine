import { z } from "zod";

export const RECURRENCE_PRESETS = [
  "NONE",
  "DAILY",
  "WEEKDAYS",
  "WEEKLY",
  "MONTHLY",
  "YEARLY",
] as const;
export type RecurrencePreset = (typeof RECURRENCE_PRESETS)[number];

export const RECURRENCE_UNITS = ["DAYS", "WEEKS", "MONTHS", "YEARS"] as const;
export type RecurrenceUnit = (typeof RECURRENCE_UNITS)[number];

export const RECURRENCE_WEEKDAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;
export type RecurrenceWeekday = (typeof RECURRENCE_WEEKDAYS)[number];

export const CUSTOM_RECURRENCE_REGEX =
  /^EVERY:([1-9]\d{0,2}):(?:(DAYS|WEEKS|MONTHS|YEARS)|WEEKS:(?:MO|TU|WE|TH|FR|SA|SU)(?:,(?:MO|TU|WE|TH|FR|SA|SU))*|MONTHS:DAY:([1-9]|[12]\d|3[01]))$/;

export function isValidRecurrenceRule(value: string): boolean {
  if ((RECURRENCE_PRESETS as readonly string[]).includes(value)) return true;
  const match = CUSTOM_RECURRENCE_REGEX.exec(value);
  if (!match?.[1]) return false;
  const interval = Number(match[1]);
  return Number.isInteger(interval) && interval >= 1 && interval <= 365;
}

export const RecurrenceRuleSchema = z
  .string()
  .refine(isValidRecurrenceRule, "Invalid recurrence rule");

export type RecurrenceRule = string;
