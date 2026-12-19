import { isValidRecurrenceRule } from "@spine/types";
import { describe, expect, it } from "vitest";
import {
  formatRecurrenceLabel,
  matchesRecurrenceOnDate,
  nextRecurringDate,
  recurrenceRuleToRrule,
  rruleToRecurrenceRule,
  serializeRecurrenceRule,
} from "../recurrence/index.js";

describe("custom recurrence engine", () => {
  it("validates presets and custom recurrence strings", () => {
    expect(isValidRecurrenceRule("NONE")).toBe(true);
    expect(isValidRecurrenceRule("DAILY")).toBe(true);
    expect(isValidRecurrenceRule("EVERY:28:DAYS")).toBe(true);
    expect(isValidRecurrenceRule("EVERY:2:WEEKS:MO,WE,FR")).toBe(true);
    expect(isValidRecurrenceRule("EVERY:1:MONTHS:DAY:15")).toBe(true);
    expect(isValidRecurrenceRule("EVERY:0:DAYS")).toBe(false);
    expect(isValidRecurrenceRule("EVERY:400:DAYS")).toBe(false);
    expect(isValidRecurrenceRule("EVERY:1:MONTHS:DAY:32")).toBe(false);
  });

  it("matches every 28 days accurately across months and years", () => {
    const start = "2026-01-01";
    const rule = "EVERY:28:DAYS";
    expect(matchesRecurrenceOnDate(start, rule, "2025-12-04")).toBe(false);
    expect(matchesRecurrenceOnDate(start, rule, "2026-01-01")).toBe(true);
    expect(matchesRecurrenceOnDate(start, rule, "2026-01-28")).toBe(false);
    expect(matchesRecurrenceOnDate(start, rule, "2026-01-29")).toBe(true);
    expect(matchesRecurrenceOnDate(start, rule, "2026-02-26")).toBe(true);
    expect(matchesRecurrenceOnDate(start, rule, "2026-03-26")).toBe(true);
    expect(nextRecurringDate("2026-01-29", rule)).toBe("2026-02-26");
  });

  it("matches custom multi-week weekday schedules", () => {
    // 2026-01-05 is Monday
    const start = "2026-01-05";
    const rule = "EVERY:2:WEEKS:MO,WE,FR";
    expect(matchesRecurrenceOnDate(start, rule, "2026-01-05")).toBe(true); // Mon wk 0
    expect(matchesRecurrenceOnDate(start, rule, "2026-01-07")).toBe(true); // Wed wk 0
    expect(matchesRecurrenceOnDate(start, rule, "2026-01-12")).toBe(false); // Mon wk 1
    expect(matchesRecurrenceOnDate(start, rule, "2026-01-19")).toBe(true); // Mon wk 2
    expect(nextRecurringDate("2026-01-09", rule)).toBe("2026-01-19");
  });

  it("matches monthly on a particular day and clamps short months", () => {
    const start = "2026-01-01";
    expect(matchesRecurrenceOnDate(start, "EVERY:1:MONTHS:DAY:15", "2026-01-15")).toBe(true);
    expect(matchesRecurrenceOnDate(start, "EVERY:1:MONTHS:DAY:15", "2026-02-15")).toBe(true);
    expect(matchesRecurrenceOnDate(start, "EVERY:1:MONTHS:DAY:15", "2026-02-14")).toBe(false);

    // Day 31 clamps to Feb 28 in non-leap year 2026
    expect(matchesRecurrenceOnDate(start, "EVERY:1:MONTHS:DAY:31", "2026-02-28")).toBe(true);
    expect(nextRecurringDate("2026-01-31", "EVERY:1:MONTHS:DAY:31")).toBe("2026-02-28");
  });

  it("formats labels, serializes canonical presets, and round-trips ICS RRULE", () => {
    expect(serializeRecurrenceRule({ interval: 1, unit: "DAYS" })).toBe("DAILY");
    expect(serializeRecurrenceRule({ interval: 28, unit: "DAYS" })).toBe("EVERY:28:DAYS");
    expect(formatRecurrenceLabel("EVERY:28:DAYS")).toBe("Every 28 days");
    expect(formatRecurrenceLabel("EVERY:1:MONTHS:DAY:15")).toBe("Monthly on day 15");

    const rrule = recurrenceRuleToRrule("EVERY:28:DAYS");
    expect(rrule).toBe("FREQ=DAILY;INTERVAL=28");
    expect(rruleToRecurrenceRule(rrule ?? "")).toBe("EVERY:28:DAYS");

    const monthRrule = recurrenceRuleToRrule("EVERY:3:MONTHS:DAY:10");
    expect(monthRrule).toBe("FREQ=MONTHLY;INTERVAL=3;BYMONTHDAY=10");
    expect(rruleToRecurrenceRule(monthRrule ?? "")).toBe("EVERY:3:MONTHS:DAY:10");
  });
});
