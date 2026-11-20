import {
  BlockerService,
  FocusService,
  HabitService,
  LocalDatabase,
  getBlockerRulePayload,
  getCheckinPayload,
  getFocusSessionPayload,
  initLocalDatabase,
  isSafetyWhitelisted,
  seedMockFocusData,
  toDateString,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { describe, expect, it } from "vitest";

async function setupFocusDb() {
  const executor = new NodeSqliteExecutor(":memory:");
  await initLocalDatabase(executor);
  const db = new LocalDatabase(executor);
  const focus = new FocusService(db);
  const blocker = new BlockerService(db);
  const habits = new HabitService(db);
  return { executor, db, focus, blocker, habits };
}

describe("Focus & Digital Wellbeing core", () => {
  it("runs Focus session lifecycle and auto-completes linked habit", async () => {
    const { executor, focus, habits } = await setupFocusDb();
    try {
      const deepWorkHabit = await habits.createHabit({ title: "Deep Work" });
      const nowMs = Date.now();
      const session = await focus.startSession({
        mode: "POMODORO",
        label: "Ship Focus Engine",
        planned_duration_sec: 1500,
        linked_habit_id: deepWorkHabit.id,
        nowMs,
      });
      expect(getFocusSessionPayload(session).status).toBe("RUNNING");

      const paused = await focus.pauseSession(session.id, 600);
      expect(paused && getFocusSessionPayload(paused).status).toBe("PAUSED");

      const resumed = await focus.resumeSession(session.id);
      expect(resumed && getFocusSessionPayload(resumed).status).toBe("RUNNING");

      const completed = await focus.completeSession(session.id, 1500, "Done!", nowMs + 1_500_000);
      expect(completed && getFocusSessionPayload(completed).status).toBe("COMPLETED");

      const today = toDateString(nowMs + 1_500_000);
      const checkin = await habits.findCheckinByHabitAndDate(deepWorkHabit.id, today);
      expect(checkin).not.toBeNull();
      expect(checkin && getCheckinPayload(checkin).status).toBe("COMPLETED");
      expect(checkin && getCheckinPayload(checkin).source).toBe("AUTO");

      const stats = await focus.getFocusStats(today);
      expect(stats.completedSessionsCount).toBe(1);
      expect(stats.todayFocusMins).toBe(25);
    } finally {
      executor.close();
    }
  });

  it("enforces Safety Whitelist, Weekly Grace Bank, and Earn-to-Unlock", async () => {
    const { executor, blocker, habits } = await setupFocusDb();
    try {
      expect(isSafetyWhitelisted("Dialer")).toBe(true);
      expect(isSafetyWhitelisted("Emergency SOS")).toBe(true);

      await expect(
        blocker.upsertRule({
          rule_type: "APP_LIMIT",
          name: "Block Dialer",
          package_or_domain: "Dialer",
        }),
      ).rejects.toThrow("Safety Whitelist");

      const requiredHabit = await habits.createHabit({ title: "Morning Walk" });
      const allowRule = await blocker.upsertRule({
        rule_type: "ALLOWLIST_CONFIG",
        name: "Default-Deny",
        weekly_grace_mins: 60,
        used_grace_mins: 0,
        earn_to_unlock_enabled: true,
        earn_habit_ids: [requiredHabit.id],
      });

      const today = "2026-12-06";
      await expect(
        blocker.spendGraceMinutes(allowRule.id, 15, { todayDateStr: today }),
      ).rejects.toThrow("Earn-to-Unlock");

      await habits.toggleBinaryCheckin(requiredHabit.id, today);
      const afterSpend = await blocker.spendGraceMinutes(allowRule.id, 15, {
        todayDateStr: today,
      });
      expect(getBlockerRulePayload(afterSpend).used_grace_mins).toBe(15);
    } finally {
      executor.close();
    }
  });

  it("enforces Anti-Tamper lock and increments Reels counter", async () => {
    const { executor, blocker } = await setupFocusDb();
    try {
      const nsfw = await blocker.upsertRule({
        rule_type: "NSFW_FILTER",
        name: "NSFW Guard",
        nsfw_keywords: ["nsfw", "adult"],
      });
      const nowMs = 1_700_000_000_000;
      await blocker.enableAntiTamperLock(nsfw.id, 24, nowMs);

      await expect(blocker.toggleRule(nsfw.id, false, nowMs + 60_000)).rejects.toThrow(
        "Anti-Tamper Lock",
      );
      await expect(blocker.removeNsfwKeyword(nsfw.id, "nsfw", nowMs + 60_000)).rejects.toThrow(
        "Anti-Tamper Lock",
      );

      const reels = await blocker.upsertRule({
        rule_type: "REELS_BLOCKER",
        name: "Reels Blocker",
        reels_blocked_today: 2,
      });
      const updatedReels = await blocker.incrementReelsBlocked(reels.id, 3);
      expect(getBlockerRulePayload(updatedReels).reels_blocked_today).toBe(5);
    } finally {
      executor.close();
    }
  });

  it("seeds realistic Focus sessions and Blocker rules idempotently", async () => {
    const { executor, db, focus, blocker } = await setupFocusDb();
    try {
      const first = await seedMockFocusData(db);
      expect(first.seeded).toBe(true);
      expect(first.sessionsCreated).toBe(6);
      expect(first.rulesCreated).toBe(4);

      const second = await seedMockFocusData(db);
      expect(second.seeded).toBe(false);

      expect(await focus.listSessions()).toHaveLength(6);
      expect(await blocker.listRules()).toHaveLength(4);
    } finally {
      executor.close();
    }
  });
});
