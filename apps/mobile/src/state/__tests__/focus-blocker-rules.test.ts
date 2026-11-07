import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const serviceMocks = vi.hoisted(() => ({
  upsertRule: vi.fn(),
  deleteRule: vi.fn(),
  toggleRule: vi.fn(),
  enableAntiTamperLock: vi.fn(),
  spendGraceMinutes: vi.fn(),
  resetWeeklyGrace: vi.fn(),
  incrementReelsBlocked: vi.fn(),
  addNsfwKeyword: vi.fn(),
  removeNsfwKeyword: vi.fn(),
  getBlockerSummary: vi.fn(),
  listRules: vi.fn(),
  getActiveSession: vi.fn(),
  listSessions: vi.fn(),
  getFocusStats: vi.fn(),
}));

const localDbMocks = vi.hoisted(() => ({
  getLocalDb: vi.fn(),
  getLocalDbScopeId: vi.fn(),
}));

const syncMocks = vi.hoisted(() => ({
  hydrateSyncStatus: vi.fn(),
  resetSyncState: vi.fn(),
  syncNow: vi.fn(),
  registerPostSyncHook: vi.fn(),
}));

vi.mock("@spine/core", () => ({
  BlockerService: class {
    upsertRule(...args: unknown[]) {
      return serviceMocks.upsertRule(...args);
    }
    deleteRule(...args: unknown[]) {
      return serviceMocks.deleteRule(...args);
    }
    toggleRule(...args: unknown[]) {
      return serviceMocks.toggleRule(...args);
    }
    enableAntiTamperLock(...args: unknown[]) {
      return serviceMocks.enableAntiTamperLock(...args);
    }
    spendGraceMinutes(...args: unknown[]) {
      return serviceMocks.spendGraceMinutes(...args);
    }
    resetWeeklyGrace(...args: unknown[]) {
      return serviceMocks.resetWeeklyGrace(...args);
    }
    incrementReelsBlocked(...args: unknown[]) {
      return serviceMocks.incrementReelsBlocked(...args);
    }
    addNsfwKeyword(...args: unknown[]) {
      return serviceMocks.addNsfwKeyword(...args);
    }
    removeNsfwKeyword(...args: unknown[]) {
      return serviceMocks.removeNsfwKeyword(...args);
    }
    getBlockerSummary(...args: unknown[]) {
      return serviceMocks.getBlockerSummary(...args);
    }
    listRules(...args: unknown[]) {
      return serviceMocks.listRules(...args);
    }
  },
  FocusService: class {
    getActiveSession() {
      return serviceMocks.getActiveSession() ?? Promise.resolve(null);
    }
    listSessions() {
      return serviceMocks.listSessions() ?? Promise.resolve([]);
    }
    getFocusStats() {
      return (
        serviceMocks.getFocusStats() ??
        Promise.resolve({
          todayFocusMins: 0,
          weekFocusMins: 0,
          totalFocusMins: 0,
          completedSessionsCount: 0,
        })
      );
    }
  },
  computeFocusElapsedSec: () => 0,
  getBlockerRulePayload: (record: { payload: unknown }) => record.payload,
  getFocusSessionPayload: (record: { payload: unknown }) => record.payload,
  toDateString: () => "2026-12-09",
}));

vi.mock("../../lib/local-db", () => ({
  getLocalDb: localDbMocks.getLocalDb,
  getLocalDbScopeId: localDbMocks.getLocalDbScopeId,
}));

vi.mock("../sync-store", () => ({
  registerPostSyncHook: syncMocks.registerPostSyncHook,
  useSyncStore: {
    getState: () => ({
      hydrateSyncStatus: syncMocks.hydrateSyncStatus,
      resetSyncState: syncMocks.resetSyncState,
      syncNow: syncMocks.syncNow,
    }),
  },
}));

import { appLimitRuleSchema, submitAppLimitRuleForm, useFocusStore } from "../focus-store";

const SCOPE_ID = "a".repeat(64);

function makeDb() {
  return { marker: "fake-db" };
}

describe("focus blocker rule store", () => {
  beforeEach(() => {
    for (const mock of Object.values(serviceMocks)) {
      mock.mockReset();
    }
    localDbMocks.getLocalDb.mockReset();
    localDbMocks.getLocalDb.mockResolvedValue(makeDb());
    localDbMocks.getLocalDbScopeId.mockReset();
    localDbMocks.getLocalDbScopeId.mockReturnValue(SCOPE_ID);
    syncMocks.syncNow.mockReset();
    syncMocks.syncNow.mockReturnValue(Promise.resolve(undefined));
    syncMocks.hydrateSyncStatus.mockReset();
    syncMocks.hydrateSyncStatus.mockReturnValue(Promise.resolve(undefined));
    useFocusStore.getState().resetFocusState();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("app limit rule form schema", () => {
    it("rejects an empty rule name", () => {
      const result = appLimitRuleSchema.safeParse({
        name: "   ",
        packageOrDomain: "com.instagram.android",
        dailyCapMins: "30",
      });
      expect(result.success).toBe(false);
      expect(result.success === false && result.error.issues[0]?.path).toEqual(["name"]);
    });

    it("rejects a non-positive or non-numeric daily cap", () => {
      for (const bad of ["0", "-15", "12.5", "abc", ""]) {
        const result = appLimitRuleSchema.safeParse({
          name: "Instagram",
          packageOrDomain: "com.instagram.android",
          dailyCapMins: bad,
        });
        expect(result.success, `cap "${bad}" should be rejected`).toBe(false);
        expect(result.success === false && result.error.issues[0]?.path).toEqual(["dailyCapMins"]);
      }
    });

    it("accepts a valid rule and trims whitespace", () => {
      const result = appLimitRuleSchema.safeParse({
        name: "  Instagram  ",
        packageOrDomain: "  com.instagram.android ",
        dailyCapMins: " 30 ",
      });
      expect(result.success).toBe(true);
      if (result.success) {
        expect(result.data).toEqual({
          name: "Instagram",
          packageOrDomain: "com.instagram.android",
          dailyCapMins: "30",
        });
      }
    });
  });

  describe("submitAppLimitRuleForm", () => {
    it("calls addAppLimit with trimmed name, package, and a numeric cap", async () => {
      const addAppLimit = vi.spyOn(useFocusStore.getState(), "addAppLimit");

      await submitAppLimitRuleForm({
        name: "  Instagram  ",
        packageOrDomain: "  com.instagram.android ",
        dailyCapMins: " 30 ",
      });

      expect(addAppLimit).toHaveBeenCalledTimes(1);
      expect(addAppLimit).toHaveBeenCalledWith("Instagram", "com.instagram.android", 30);
    });

    it("creates an APP_LIMIT rule through the blocker service", async () => {
      const created = { id: "rule-1", payload: {} };
      serviceMocks.upsertRule.mockResolvedValue(created);
      serviceMocks.getBlockerSummary.mockResolvedValue({
        allowlistRule: null,
        appLimits: [created],
      });
      serviceMocks.listRules.mockResolvedValue([created]);

      await useFocusStore.getState().addAppLimit("Instagram", "com.instagram.android", 30);

      expect(serviceMocks.upsertRule).toHaveBeenCalledWith({
        rule_type: "APP_LIMIT",
        name: "Instagram",
        package_or_domain: "com.instagram.android",
        daily_cap_mins: 30,
        is_enabled: true,
      });
    });
  });

  describe("deleteRule", () => {
    it("deletes by rule id through the blocker service", async () => {
      serviceMocks.deleteRule.mockResolvedValue(true);
      serviceMocks.getBlockerSummary.mockResolvedValue({ appLimits: [] });
      serviceMocks.listRules.mockResolvedValue([]);

      await useFocusStore.getState().deleteRule("rule-1");

      expect(serviceMocks.deleteRule).toHaveBeenCalledWith("rule-1");
    });
  });

  describe("setEarnToUnlock", () => {
    const allowlistRecord = {
      id: "allowlist-1",
      payload: {
        rule_type: "ALLOWLIST_CONFIG",
        name: "Default-Deny Allowlist",
        is_enabled: true,
        earn_to_unlock_enabled: false,
      },
    };

    function stubSummary(enabled: boolean) {
      const summary = {
        allowlistRule: allowlistRecord,
        appLimits: [],
        earnToUnlockEnabled: enabled,
      };
      serviceMocks.getBlockerSummary.mockResolvedValue(summary);
      serviceMocks.listRules.mockResolvedValue([allowlistRecord]);
      return summary;
    }

    it("persists the flag through BlockerService.upsertRule and refreshes the snapshot", async () => {
      stubSummary(false);
      serviceMocks.upsertRule.mockImplementation(async (input) => ({
        ...allowlistRecord,
        payload: { ...allowlistRecord.payload, ...input },
      }));

      await useFocusStore.getState().loadFocus();
      expect(useFocusStore.getState().blocker?.earnToUnlockEnabled).toBe(false);

      await useFocusStore.getState().setEarnToUnlock(true);

      expect(serviceMocks.upsertRule).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "allowlist-1",
          earn_to_unlock_enabled: true,
          rule_type: "ALLOWLIST_CONFIG",
        }),
      );
      // Second snapshot call reflects the round-tripped value.
      expect(serviceMocks.getBlockerSummary).toHaveBeenCalledTimes(2);
      const refreshed = useFocusStore.getState();
      expect(refreshed.saving).toBe(false);
      expect(refreshed.error).toBeNull();
    });

    it("does nothing when no allowlist rule exists", async () => {
      serviceMocks.getBlockerSummary.mockResolvedValue({
        allowlistRule: null,
        appLimits: [],
        earnToUnlockEnabled: false,
      });
      serviceMocks.listRules.mockResolvedValue([]);

      await useFocusStore.getState().loadFocus();
      await useFocusStore.getState().setEarnToUnlock(true);

      expect(serviceMocks.upsertRule).not.toHaveBeenCalled();
    });

    it("surfaces a service failure as an error", async () => {
      stubSummary(false);
      serviceMocks.upsertRule.mockRejectedValue(new Error("Anti-Tamper Lock is active"));

      await useFocusStore.getState().loadFocus();
      await useFocusStore.getState().setEarnToUnlock(true);

      const state = useFocusStore.getState();
      expect(state.error).toBe("Anti-Tamper Lock is active");
      expect(state.saving).toBe(false);
    });
  });
});
