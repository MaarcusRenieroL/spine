import type { HeatmapCell } from "@spine/core";
import { describe, expect, it } from "vitest";
import { THEME_LIST } from "../../theme/themes";
import { contrastRatio, heatLevelColors, luminance } from "./heat-ramp";
import { weekdayRailLabels } from "./weekday-rail";

describe("heatLevelColors", () => {
  for (const palette of THEME_LIST) {
    describe(palette.name, () => {
      const ramp = heatLevelColors(palette);

      it("returns exactly 5 colors", () => {
        expect(ramp).toHaveLength(5);
      });

      it("has 5 distinct values", () => {
        const unique = new Set(ramp);
        expect(unique.size).toBe(5);
      });

      it("index 4 equals palette.fg", () => {
        expect(ramp[4]).toBe(palette.fg);
      });

      it("index 0 differs from palette.fg", () => {
        expect(ramp[0]).not.toBe(palette.fg);
      });

      it("luminance is strictly monotonic across indices", () => {
        const lums = ramp.map(luminance);
        const increasing = lums[1]! > lums[0]!;
        for (let i = 1; i < lums.length; i += 1) {
          if (increasing) {
            expect(lums[i]).toBeGreaterThan(lums[i - 1]!);
          } else {
            expect(lums[i]).toBeLessThan(lums[i - 1]!);
          }
        }
      });

      it("adjacent-step WCAG contrast ratio >= 1.2:1", () => {
        for (let i = 1; i < ramp.length; i += 1) {
          const ratio = contrastRatio(ramp[i - 1]!, ramp[i]!);
          expect(ratio).toBeGreaterThanOrEqual(1.2);
        }
      });
    });
  }

  describe("gruvbox-dark regression (bug #4b)", () => {
    const palette = THEME_LIST.find((t) => t.id === "gruvbox-dark")!;
    const ramp = heatLevelColors(palette);

    it("index 0 vs palette.card contrast >= 1.4:1", () => {
      const ratio = contrastRatio(ramp[0]!, palette.card);
      expect(ratio).toBeGreaterThanOrEqual(1.4);
    });
  });
});

describe("weekdayRailLabels", () => {
  const makeCell = (date: string, row: number): HeatmapCell => ({
    date,
    level: 0,
    status: null,
    value: null,
  });

  const makeColumn = (startDate: string, rows: number): HeatmapCell[] => {
    const cols: HeatmapCell[] = [];
    for (let r = 0; r < rows; r += 1) {
      cols.push(makeCell(startDate, r));
    }
    return cols;
  };

  it("returns empty labels for empty cells array", () => {
    const labels = weekdayRailLabels([]);
    expect(labels).toEqual(["", "", "", "", "", "", ""]);
  });

  it("returns empty labels for empty first column", () => {
    const labels = weekdayRailLabels([[]]);
    expect(labels).toEqual(["", "", "", "", "", "", ""]);
  });

  it("labels correctly for Wednesday-anchored range (2026-12-09 is Wednesday)", () => {
    // 2026-12-09 is a Wednesday
    const columns = [makeColumn("2026-12-09", 7)];
    const labels = weekdayRailLabels(columns);
    // Row 0 = Wed, Row 1 = Thu, Row 2 = Fri, Row 3 = Sat, Row 4 = Sun, Row 5 = Mon, Row 6 = Tue
    // Labels at Mon(5), Wed(0), Fri(2) -> rows 5, 0, 2
    expect(labels).toEqual(["W", "", "F", "", "", "M", ""]);
  });

  it("labels correctly for Sunday-anchored range (2026-12-06 is Sunday)", () => {
    // 2026-12-06 is a Sunday
    const columns = [makeColumn("2026-12-06", 7)];
    const labels = weekdayRailLabels(columns);
    // Row 0 = Sun, Row 1 = Mon, Row 2 = Tue, Row 3 = Wed, Row 4 = Thu, Row 5 = Fri, Row 6 = Sat
    // Labels at Mon(1), Wed(3), Fri(5) -> rows 1, 3, 5
    expect(labels).toEqual(["", "M", "", "W", "", "F", ""]);
  });

  it("labels correctly for Monday-anchored range (2026-12-07 is Monday)", () => {
    // 2026-12-07 is a Monday
    const columns = [makeColumn("2026-12-07", 7)];
    const labels = weekdayRailLabels(columns);
    // Row 0 = Mon, Row 1 = Tue, Row 2 = Wed, Row 3 = Thu, Row 4 = Fri, Row 5 = Sat, Row 6 = Sun
    // Labels at Mon(0), Wed(2), Fri(4) -> rows 0, 2, 4
    expect(labels).toEqual(["M", "", "W", "", "F", "", ""]);
  });
});
