import { afterEach, describe, expect, it } from "vitest";
import { BlockerService } from "../focus/blocker-service.js";
import { LocalDatabase } from "../sqlite/local-store.js";
import { initLocalDatabase } from "../sqlite/migrations.js";
import { NodeSqliteExecutor } from "../testing/node-sqlite-executor.js";
import {
  XP_REWARDS,
  XpService,
  computeLevelInfo,
  getAppUnlockPassPayload,
} from "../xp/xp-service.js";

describe("XpService & Full-Phone Lockdown", () => {
  const cleanups: Array<() => void> = [];

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  });

  async function setupDb() {
    const executor = new NodeSqliteExecutor(":memory:");
    cleanups.push(() => executor.close());
    await initLocalDatabase(executor);
    return new LocalDatabase(executor);
  }

  it("computes level progression and rank titles deterministically", () => {
    expect(computeLevelInfo(0)).toMatchObject({ level: 1, rankTitle: "Initiate", progressPct: 0 });
    expect(computeLevelInfo(100)).toMatchObject({
      level: 2,
      rankTitle: "Initiate",
      progressPct: 0,
    });
    expect(computeLevelInfo(400)).toMatchObject({ level: 3, rankTitle: "Operator" });
    expect(computeLevelInfo(2500)).toMatchObject({ level: 6, rankTitle: "Sentinel" });
  });

  it("awards XP idempotently per (sourceType, sourceId, dateStr) and applies streak multiplier", async () => {
    const db = await setupDb();
    const xp = new XpService(db);

    const day1 = Date.parse("2026-12-28T09:00:00Z");
    const day2 = Date.parse("2026-12-29T09:00:00Z");

    const r1 = await xp.awardXp({
      sourceType: "HABIT",
      sourceId: "habit-1",
      baseXp: XP_REWARDS.HABIT,
      label: "Morning Run",
      dateStr: "2026-12-28",
      nowMs: day1,
    });
    expect(r1.awarded).toBe(true);
    expect(r1.deltaXp).toBe(20);

    // Re-toggling same habit same day should not farm XP
    const rDup = await xp.awardXp({
      sourceType: "HABIT",
      sourceId: "habit-1",
      baseXp: XP_REWARDS.HABIT,
      label: "Morning Run",
      dateStr: "2026-12-28",
      nowMs: day1 + 1000,
    });
    expect(rDup.awarded).toBe(false);
    expect(rDup.deltaXp).toBe(0);

    // Next consecutive day gets 1.1x streak multiplier
    const r2 = await xp.awardXp({
      sourceType: "HABIT",
      sourceId: "habit-1",
      baseXp: XP_REWARDS.HABIT,
      label: "Morning Run",
      dateStr: "2026-12-29",
      nowMs: day2,
    });
    expect(r2.awarded).toBe(true);
    expect(r2.deltaXp).toBe(22);
  });

  it("purchases and revokes timed app unlock passes when XP is sufficient", async () => {
    const db = await setupDb();
    const xp = new XpService(db);
    const now = Date.parse("2026-12-29T10:00:00Z");

    await expect(
      xp.purchaseUnlockPass({
        packageName: "com.instagram.android",
        appLabel: "Instagram",
        durationMins: 15,
        xpCost: 35,
        nowMs: now,
      }),
    ).rejects.toThrow(/Not enough XP/);

    await xp.awardXp({
      sourceType: "WORKOUT",
      sourceId: "w-1",
      baseXp: 60,
      label: "Push Day",
      dateStr: "2026-12-29",
      nowMs: now,
    });

    const pass = await xp.purchaseUnlockPass({
      packageName: "com.instagram.android",
      appLabel: "Instagram",
      durationMins: 15,
      xpCost: 35,
      nowMs: now,
    });

    const p = getAppUnlockPassPayload(pass);
    expect(p.status).toBe("ACTIVE");
    expect(p.expires_at_ms).toBe(now + 15 * 60_000);

    const summary = await xp.getSummary("2026-12-29", now + 60_000);
    expect(summary.totalEarnedXp).toBe(60);
    expect(summary.spentXp).toBe(35);
    expect(summary.availableXp).toBe(25);
    expect(summary.todayXp).toBe(60);
    expect(summary.unlockedTiers.map((t) => t.tier)).toEqual([1]);
    expect(summary.activePasses).toHaveLength(1);

    await xp.revokeUnlockPass(pass.id, now + 120_000);
    const afterRevoke = await xp.getSummary("2026-12-29", now + 120_000);
    expect(afterRevoke.activePasses).toHaveLength(0);
  });

  it("supports full-phone lockdown toggle, duration, schedule, and allowed apps", async () => {
    const db = await setupDb();
    const blocker = new BlockerService(db);
    const now = new Date(2026, 11, 29, 22, 30, 0, 0).getTime();

    await blocker.setFullPhoneLockdown(
      {
        enabled: false,
        scheduleStartHHMM: "22:00",
        scheduleEndHHMM: "07:00",
      },
      now,
    );
    await blocker.updateAllowedApps(["com.whatsapp", "com.spotify.music"], now);

    const summary = await blocker.getBlockerSummary("2026-12-29", now);
    expect(summary.fullPhoneLockdown).toBe(false);
    expect(summary.isLockdownActiveNow).toBe(true); // 22:30 is inside 22:00-07:00
    expect(summary.allowlistRule).not.toBeNull();
  });
});
