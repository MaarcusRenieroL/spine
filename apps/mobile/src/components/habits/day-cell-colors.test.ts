import { describe, expect, it } from "vitest";
import { THEME_LIST } from "../../theme/themes";
import { monthCellColors } from "./day-cell-colors";
import { contrastRatio, luminance } from "./heat-ramp";

/**
 * Bug #3: the month calendar used hardcoded zinc greys for PARTIAL (#52525B)
 * and SKIPPED (#D4D4D8). On gruvbox-dark the SKIPPED day number measured
 * 1.08:1 against its background — effectively invisible. These tests pin the
 * derived palette so that cannot regress.
 */
describe("monthCellColors — bug #3 regression", () => {
  it("renders a legible day number for every theme in THEME_LIST", () => {
    for (const theme of THEME_LIST) {
      const c = monthCellColors(theme);
      const label = `${theme.id} (${theme.isDark ? "dark" : "light"})`;
      for (const [state, bg] of [
        ["skipped", c.skipped],
        ["partial", c.partial],
        ["completed", c.completed],
      ] as const) {
        expect(
          contrastRatio(bg, c.text),
          `${label}: ${state} background must clear 4.5:1 against its day number`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps the four fill states strictly ordered empty < skipped < partial < completed", () => {
    for (const theme of THEME_LIST) {
      const c = monthCellColors(theme);
      // A dark theme ramps up toward a light foreground; a light theme ramps
      // down. Either direction must increase in contrast against the card.
      const dir = theme.isDark ? 1 : -1;
      const key = (hex: string) => luminance(hex) * dir;
      const label = `${theme.id}`;
      expect(
        key(c.skipped),
        `${label}: skipped must be brighter/darker than empty`,
      ).toBeGreaterThan(key(c.empty));
      expect(key(c.partial), `${label}: partial must exceed skipped`).toBeGreaterThan(
        key(c.skipped),
      );
      expect(key(c.completed), `${label}: completed must exceed partial`).toBeGreaterThan(
        key(c.partial),
      );
    }
  });

  it("does not regress to the removed hardcoded hexes", () => {
    for (const theme of THEME_LIST) {
      const c = monthCellColors(theme);
      expect(c.skipped.toUpperCase()).not.toBe("#D4D4D8");
      expect(c.partial.toUpperCase()).not.toBe("#52525B");
    }
  });

  it("reports gruvbox-dark's old failure as fixed (1.08:1 -> >= 4.5:1)", () => {
    const gruvboxDark = THEME_LIST.find((t) => t.id === "gruvbox-dark")!;
    const c = monthCellColors(gruvboxDark);
    // The pre-fix measurement, asserted here so the regression is documented.
    expect(contrastRatio("#D4D4D8", gruvboxDark.fg)).toBeLessThan(1.2);
    expect(contrastRatio(c.skipped, c.text)).toBeGreaterThanOrEqual(4.5);
  });
});
