import { describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  Platform: { OS: "android" },
}));

import { buildWidgetSnapshot } from "../widget-sync";

describe("widget-sync", () => {
  it("builds sanitized non-private widget snapshot and selects next incomplete habit", () => {
    const snap = buildWidgetSnapshot({
      openTasksCount: 4,
      habits: [
        { id: "h1", title: "Morning Run", isArchived: false, isCompletedToday: true },
        { id: "h2", title: "Pay ₹5000 rent", isArchived: false, isCompletedToday: false },
        { id: "h3", title: "Old Habit", isArchived: true, isCompletedToday: false },
      ],
      hydrationMl: 1250,
      hydrationTargetMl: 3000,
      caloriesConsumed: 1450,
      caloriesTarget: 2200,
      dailySafeToSpendPaise: 15_000,
      activeFocusLabel: "Deep Work ₹100",
      weeklyGraceRemainingMins: 42,
      nowMs: 1_700_000_000_000,
    });

    expect(snap.habitsDone).toBe(1);
    expect(snap.habitsTotal).toBe(2);
    expect(snap.nextHabitId).toBe("h2");
    expect(snap.nextHabitTitle).not.toContain("₹");
    expect(snap.financeStatusLabel).toBe("Tight");
    expect(snap.activeFocusLabel).toBe("Deep Work [redacted]");
    expect(JSON.stringify(snap)).not.toContain("15000");
  });

  it("reports Over Budget when daily safe-to-spend is negative", () => {
    const snap = buildWidgetSnapshot({
      openTasksCount: 0,
      habits: [],
      hydrationMl: 0,
      hydrationTargetMl: 3000,
      caloriesConsumed: 0,
      caloriesTarget: 2200,
      dailySafeToSpendPaise: -500,
      activeFocusLabel: null,
      weeklyGraceRemainingMins: 0,
    });

    expect(snap.financeStatusLabel).toBe("Over Budget");
    expect(snap.nextHabitId).toBeNull();
  });
});
