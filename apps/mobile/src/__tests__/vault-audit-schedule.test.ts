import { describe, expect, it, vi } from "vitest";

vi.mock("expo-secure-store", () => ({
  deleteItemAsync: vi.fn(),
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
}));

import {
  DEFAULT_AUDIT_SCHEDULE,
  auditIntervalMs,
  isBreachCheckDue,
  isLocalAuditDue,
  normalizeAuditSchedule,
} from "../lib/vault-audit-schedule";

describe("vault audit schedule", () => {
  it("computes intervals correctly", () => {
    expect(auditIntervalMs("off")).toBe(0);
    expect(auditIntervalMs("weekly")).toBe(7 * 24 * 60 * 60 * 1000);
    expect(auditIntervalMs("monthly")).toBe(30 * 24 * 60 * 60 * 1000);
  });

  it("normalizes interval and preserves valid timestamps", () => {
    const input = {
      interval: "monthly" as const,
      lastLocalAuditAtMs: 1234567890,
      lastBreachCheckAtMs: 987654321,
    };
    const normalized = normalizeAuditSchedule(input);
    expect(normalized.interval).toBe("monthly");
    expect(normalized.lastLocalAuditAtMs).toBe(1234567890);
    expect(normalized.lastBreachCheckAtMs).toBe(987654321);
  });

  it("defaults invalid intervals to weekly", () => {
    expect(
      normalizeAuditSchedule({ interval: "yearly" } as unknown as Partial<
        typeof DEFAULT_AUDIT_SCHEDULE
      >).interval,
    ).toBe("weekly");
  });

  it("treats missing or non-positive timestamps as null", () => {
    expect(
      normalizeAuditSchedule({ lastLocalAuditAtMs: 0 } as Partial<typeof DEFAULT_AUDIT_SCHEDULE>)
        .lastLocalAuditAtMs,
    ).toBeNull();
    expect(
      normalizeAuditSchedule({ lastBreachCheckAtMs: -1 } as Partial<typeof DEFAULT_AUDIT_SCHEDULE>)
        .lastBreachCheckAtMs,
    ).toBeNull();
    expect(
      normalizeAuditSchedule({ lastLocalAuditAtMs: "oops" } as unknown as Partial<
        typeof DEFAULT_AUDIT_SCHEDULE
      >).lastLocalAuditAtMs,
    ).toBeNull();
  });

  it("detects due local audits and breach checks", () => {
    const schedule = {
      interval: "weekly" as const,
      lastLocalAuditAtMs: 1_000_000_000_000,
      lastBreachCheckAtMs: 1_000_000_000_000,
    };
    expect(isLocalAuditDue(schedule, schedule.lastLocalAuditAtMs + 8 * 24 * 60 * 60 * 1000)).toBe(
      true,
    );
    expect(isBreachCheckDue(schedule, schedule.lastBreachCheckAtMs + 8 * 24 * 60 * 60 * 1000)).toBe(
      true,
    );

    expect(isLocalAuditDue(schedule, schedule.lastLocalAuditAtMs + 3 * 24 * 60 * 60 * 1000)).toBe(
      false,
    );
    expect(isBreachCheckDue(schedule, schedule.lastBreachCheckAtMs + 3 * 24 * 60 * 60 * 1000)).toBe(
      false,
    );
  });

  it("never runs when interval is off", () => {
    const off = { ...DEFAULT_AUDIT_SCHEDULE, interval: "off" as const };
    expect(isLocalAuditDue(off, Date.now())).toBe(false);
    expect(isBreachCheckDue(off, Date.now())).toBe(false);
  });

  it("runs immediately when there is no prior audit", () => {
    const fresh = {
      ...DEFAULT_AUDIT_SCHEDULE,
      lastLocalAuditAtMs: null,
      lastBreachCheckAtMs: null,
    } as const;
    expect(isLocalAuditDue(fresh, Date.now())).toBe(true);
    expect(isBreachCheckDue(fresh, Date.now())).toBe(true);
  });
});
