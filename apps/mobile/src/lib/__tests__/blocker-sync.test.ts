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
  });
});
