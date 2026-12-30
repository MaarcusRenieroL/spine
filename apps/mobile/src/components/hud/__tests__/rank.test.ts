import { describe, expect, it } from "vitest";
import {
  computeDailyBoss,
  computeRpgAttributes,
  getHunterRank,
  xpBountyForPriority,
} from "../rank";

describe("HUD RPG rank, attributes, and daily boss", () => {
  it("maps hunter levels to Solo Leveling ranks", () => {
    expect(getHunterRank(1).tier).toBe("E");
    expect(getHunterRank(4).tier).toBe("D");
    expect(getHunterRank(7).tier).toBe("C");
    expect(getHunterRank(12).tier).toBe("B");
    expect(getHunterRank(16).tier).toBe("A");
    expect(getHunterRank(25).tier).toBe("S");
    expect(getHunterRank(35).tier).toBe("SS");
    expect(getHunterRank(45).tier).toBe("MONARCH");
  });

  it("maps task priorities to XP bounties", () => {
    expect(xpBountyForPriority("P1")).toBe(50);
    expect(xpBountyForPriority("P2")).toBe(35);
    expect(xpBountyForPriority("P3")).toBe(20);
    expect(xpBountyForPriority("P4")).toBe(10);
  });

  it("computes clamped 6-stat RPG attributes and power rating", () => {
    const res = computeRpgAttributes({
      level: 5,
      habitCompletionPct: 80,
      focusMinsToday: 50,
      tasksDoneToday: 4,
      activeGoalsCount: 2,
      streakDays: 7,
    });
    expect(res.attributes).toHaveLength(6);
    expect(res.powerRating).toBeGreaterThan(500);
    for (const attr of res.attributes) {
      expect(attr.value).toBeGreaterThanOrEqual(5);
      expect(attr.value).toBeLessThanOrEqual(99);
    }
  });

  it("computes daily raid boss HP and defeat state", () => {
    const fresh = computeDailyBoss({
      dateIso: "2026-12-30",
      tasksDoneToday: 0,
      tasksOpenToday: 3,
      habitCompletionPct: 0,
      focusMinsToday: 0,
    });
    expect(fresh.defeated).toBe(false);
    expect(fresh.hpPct).toBe(100);

    const slain = computeDailyBoss({
      dateIso: "2026-12-30",
      tasksDoneToday: 6,
      tasksOpenToday: 0,
      habitCompletionPct: 100,
      focusMinsToday: 90,
    });
    expect(slain.defeated).toBe(true);
    expect(slain.currentHp).toBe(0);
    expect(slain.hpPct).toBe(0);
  });
});
