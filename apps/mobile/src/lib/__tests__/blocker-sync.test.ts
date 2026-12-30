import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Platform: { OS: "android" },
}));

import { SAFETY_WHITELIST_PACKAGES } from "@spine/core";
import { buildNativeBlockerPolicy } from "../blocker-sync";

function makeRule(id: string, payload: Record<string, unknown>) {
  return {
    id,
    entity_type: "app_blocker_rule" as const,
    created_at_ms: 1,
    updated_at_ms: 1,
    deleted_at_ms: null,
    version: 1,
    server_seq: null,
    payload,
  };
}

describe("blocker-sync", () => {
  it("projects hard-block, strict focus, earn-to-unlock, and preserves safety whitelist", () => {
    const nowMs = 1_700_000_000_000;
    const policy = buildNativeBlockerPolicy({
      nowMs,
      activeHardBlock: {
        id: "a1",
        created_at_ms: nowMs,
        updated_at_ms: nowMs,
        deleted_at_ms: null,
        version: 1,
        server_seq: null,
        title: "Pay ₹1000 bill",
        message: "Required",
        severity: "HARD_BLOCK",
        required_action_type: "complete_task",
        required_entity_type: null,
        required_entity_id: null,
        snooze_count: 0,
        max_snoozes: 1,
        status: "ACTIVE",
        triggered_at_ms: nowMs,
        snoozed_until_ms: null,
        resolved_at_ms: null,
        override_reason: null,
      },
      activeFocusSession: {
        id: "f1",
        entity_type: "focus_session",
        created_at_ms: nowMs,
        updated_at_ms: nowMs,
        deleted_at_ms: null,
        version: 1,
        server_seq: null,
        payload: {
          mode: "POMODORO",
          label: "Deep Work",
          planned_duration_sec: 1500,
          actual_duration_sec: 0,
          status: "RUNNING",
          strict_lock: true,
          started_at_ms: nowMs,
          resumed_at_ms: nowMs,
        },
      },
      blocker: {
        allowlistRule: makeRule("r1", {
          rule_type: "ALLOWLIST",
          name: "Allowlist",
          is_enabled: true,
          allowed_apps: ["com.Slack"],
        }),
        reelsRule: makeRule("r2", {
          rule_type: "REELS_LIMIT",
          name: "Reels",
          is_enabled: true,
        }),
        nsfwRule: makeRule("r3", {
          rule_type: "NSFW_FILTER",
          name: "NSFW",
          is_enabled: true,
          nsfw_keywords: ["BadWord"],
        }),
        appLimits: [
          makeRule("l1", {
            rule_type: "APP_LIMIT",
            name: "Instagram",
            is_enabled: true,
            package_or_domain: "com.instagram.android",
            daily_cap_mins: 15,
          }),
          // Attempt to cap a Safety Whitelist package must be stripped
          makeRule("l2", {
            rule_type: "APP_LIMIT",
            name: "Dialer",
            is_enabled: true,
            package_or_domain: "com.google.android.dialer",
            daily_cap_mins: 5,
          }),
        ],
        weeklyGraceMins: 60,
        usedGraceMins: 60,
        remainingGraceMins: 0,
        earnToUnlockEnabled: true,
        earnToUnlockSatisfied: false,
        reelsBlockedToday: 0,
        antiTamperLockUntilMs: nowMs + 3_600_000,
        isAntiTamperActive: true,
        fullPhoneLockdown: false,
        lockdownUntilMs: null,
        lockdownScheduleStartHHMM: null,
        lockdownScheduleEndHHMM: null,
        isLockdownActiveNow: false,
      },
    });

    expect(policy.hardBlockActive).toBe(true);
    expect(policy.hardBlockTitle).toBe("Pay [redacted] bill");
    expect(policy.strictFocusActive).toBe(true);
    expect(policy.allowlistEnabled).toBe(true);
    expect(policy.graceExhausted).toBe(true);
    expect(policy.earnToUnlockBlocked).toBe(true);
    expect(policy.reelsBlockerEnabled).toBe(true);
    expect(policy.nsfwBlockerEnabled).toBe(true);
    expect(policy.nsfwKeywords).toEqual(["badword"]);
    expect(policy.blockedDomains.length).toBeGreaterThan(0);
    expect(policy.appLimits).toEqual([
      { packageOrDomain: "com.instagram.android", dailyCapMins: 15 },
    ]);
    for (const safePkg of SAFETY_WHITELIST_PACKAGES) {
      expect(policy.allowedPackages).toContain(safePkg);
    }
    expect(policy.allowedPackages).toContain("com.slack");
    expect(policy.hardBlockDeepLink).toBe("spine://automations");
  });

  it("projects scheduledHardBlocks for hydration, snoozed alerts, habits, tasks, and events", () => {
    const now = new Date(2026, 11, 25, 10, 0, 0, 0).getTime();
    const policy = buildNativeBlockerPolicy({
      nowMs: now,
      blocker: null,
      activeHardBlock: null,
      activeFocusSession: null,
      alerts: [
        {
          id: "snoozed-1",
          created_at_ms: now - 60_000,
          updated_at_ms: now - 60_000,
          deleted_at_ms: null,
          version: 1,
          server_seq: null,
          title: "Pay ₹500 rent",
          message: "Due",
          severity: "HARD_BLOCK",
          required_action_type: "complete_task",
          required_entity_type: "task",
          required_entity_id: "t-old",
          snooze_count: 1,
          max_snoozes: 2,
          status: "SNOOZED",
          triggered_at_ms: now - 60_000,
          snoozed_until_ms: now + 600_000,
          resolved_at_ms: null,
          override_reason: null,
        },
      ],
      hydration: {
        enabled: true,
        enabledAtMs: now - 30 * 60_000,
        latestLogMs: null,
      },
      habits: [
        {
          id: "h1",
          title: "Morning Run",
          cutoff_time_hhmm: "11:00",
          blocking_alert_enabled: true,
          is_archived: false,
          isCompletedToday: false,
        },
        {
          id: "h2",
          title: "Done Habit",
          cutoff_time_hhmm: "11:00",
          blocking_alert_enabled: true,
          is_archived: false,
          isCompletedToday: true,
        },
      ],
      tasks: [
        {
          id: "t1",
          title: "Submit Report",
          due_date: "2026-12-25",
          due_time_hhmm: "12:00",
          status: "OPEN",
          is_blocking_task: true,
        },
      ],
      events: [
        {
          eventId: "e1",
          title: "Standup",
          start_date: "2026-12-25",
          start_time_hhmm: "13:00",
          is_all_day: false,
          is_cancelled: false,
          is_blocking_reminder: true,
          reminder_mins_before: 15,
        },
      ],
    });

    const ids = (policy.scheduledHardBlocks ?? []).map((b) => b.id);
    expect(ids).toEqual([
      "alert:snoozed-1",
      "habit:h1",
      "task:t1",
      "hydration-3h",
      "event:e1:2026-12-25",
    ]);
    expect(policy.scheduledHardBlocks?.[0]?.title).toBe("Pay [redacted] rent");
    expect(policy.scheduledHardBlocks?.[0]?.deepLink).toBe("spine://modules/tasks");
    expect(policy.scheduledHardBlocks?.[3]?.deepLink).toBe("spine://modules/health");

    // When an open hydration alert already exists, hydration-3h should not be duplicated
    const withOpenHydration = buildNativeBlockerPolicy({
      nowMs: now,
      blocker: null,
      activeHardBlock: {
        id: "hyd-active",
        created_at_ms: now,
        updated_at_ms: now,
        deleted_at_ms: null,
        version: 1,
        server_seq: null,
        title: "Hydration Check",
        message: "Drink water",
        severity: "HARD_BLOCK",
        required_action_type: "log_hydration",
        required_entity_type: "hydration_log",
        required_entity_id: null,
        snooze_count: 0,
        max_snoozes: 1,
        status: "ACTIVE",
        triggered_at_ms: now,
        snoozed_until_ms: null,
        resolved_at_ms: null,
        override_reason: null,
      },
      activeFocusSession: null,
      hydration: {
        enabled: true,
        enabledAtMs: now - 30 * 60_000,
        latestLogMs: null,
      },
    });
    expect(withOpenHydration.hardBlockDeepLink).toBe("spine://modules/health");
    expect((withOpenHydration.scheduledHardBlocks ?? []).some((b) => b.id === "hydration-3h")).toBe(
      false,
    );
  });

  it("projects full-phone lockdown and active XP unlock passes", () => {
    const now = 1_700_000_000_000;
    const policy = buildNativeBlockerPolicy({
      nowMs: now,
      activeHardBlock: null,
      activeFocusSession: null,
      blocker: {
        allowlistRule: null,
        reelsRule: null,
        nsfwRule: null,
        appLimits: [],
        weeklyGraceMins: 0,
        usedGraceMins: 0,
        remainingGraceMins: 0,
        earnToUnlockEnabled: false,
        earnToUnlockSatisfied: true,
        reelsBlockedToday: 0,
        antiTamperLockUntilMs: null,
        isAntiTamperActive: false,
        fullPhoneLockdown: true,
        lockdownUntilMs: now + 3_600_000,
        lockdownScheduleStartHHMM: null,
        lockdownScheduleEndHHMM: null,
        isLockdownActiveNow: true,
      },
      xpSummary: {
        totalEarnedXp: 150,
        spentXp: 35,
        availableXp: 115,
        todayXp: 60,
        dailyStreakDays: 2,
        streakMultiplier: 1.2,
        levelInfo: {
          level: 2,
          rankTitle: "Initiate",
          levelStartXp: 100,
          nextLevelXp: 400,
          progressPct: 16,
        },
        unlockedTiers: [],
        nextTier: null,
        recentEvents: [],
        activePasses: [
          {
            id: "pass-1",
            entity_type: "app_unlock_pass",
            created_at_ms: now - 60_000,
            updated_at_ms: now - 60_000,
            deleted_at_ms: null,
            version: 1,
            server_seq: null,
            payload: {
              package_name: "com.instagram.android",
              app_label: "Instagram",
              xp_cost: 35,
              duration_mins: 15,
              started_at_ms: now - 60_000,
              expires_at_ms: now + 14 * 60_000,
              status: "ACTIVE",
            },
          },
        ],
      },
    });

    expect(policy.fullPhoneLockdown).toBe(true);
    expect(policy.lockdownUntilMs).toBe(now + 3_600_000);
    expect(policy.availableXp).toBe(115);
    expect(policy.todayXp).toBe(60);
    expect(policy.level).toBe(2);
    expect(policy.activeUnlockPasses).toHaveLength(1);
    expect(policy.activeUnlockPasses?.[0]?.packageName).toBe("com.instagram.android");
  });
});
