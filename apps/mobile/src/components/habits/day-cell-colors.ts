import type { ThemePalette } from "../../theme/themes";
import { contrastRatio, lerpColor, luminance } from "./heat-ramp";

/** Text colour used on COMPLETED / PARTIAL / SKIPPED / RELAPSED day cells. */
function dayTextColor(cell: { status: string | null } | undefined, palette: ThemePalette): string {
  if (!cell || !cell.status) return palette.fg;
  // SKIPPED is drawn on a mix of surfaceAlt→fg (see below), so it inverts like
  // the other filled states. Empty cells keep `fg` on the bare card.
  return palette.invertedFg;
}

const AA_LARGE = 4.5;

/**
 * Smallest `surfaceAlt → fg` mix ratio that still clears AA (4.5:1) against
 * `invertedFg`. Mixing in linear-light space keeps the step perceptual, and
 * solving for the ratio means the answer holds for all 20 themes instead of
 * being tuned to one palette.
 */
function minLegibleMix(palette: ThemePalette): number {
  const text = palette.invertedFg;
  // If the foreground itself cannot reach AA against the inverted foreground,
  // no mix will — fall back to pure fg and accept it.
  if (contrastRatio(palette.fg, text) < AA_LARGE) return 1;
  let lo = 0; // known to fail
  let hi = 1; // known to pass (guarded above)
  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) / 2;
    const candidate = lerpColor(palette.surfaceAlt, palette.fg, mid);
    // Contrast rises monotonically with the mix ratio, so a passing midpoint
    // means the boundary is at or below it.
    if (contrastRatio(candidate, text) >= AA_LARGE) hi = mid;
    else lo = mid;
  }
  return hi;
}

/**
 * Background colours for the habit month calendar. Every filled state is a
 * mix of `surfaceAlt → fg` picked so the day number stays readable, and the
 * three states stay strictly ordered: empty < skipped < partial < completed.
 */
export function monthCellColors(palette: ThemePalette): {
  empty: string;
  skipped: string;
  partial: string;
  completed: string;
  text: string;
} {
  // `base` is the dimmest legible mix; spread the two softer states inside the
  // remaining headroom so neither ever collapses into `completed`.
  const base = minLegibleMix(palette);
  const headroom = Math.max(0, 1 - base);
  return {
    empty: palette.surfaceAlt,
    skipped: lerpColor(palette.surfaceAlt, palette.fg, base + headroom * 0.3),
    partial: lerpColor(palette.surfaceAlt, palette.fg, base + headroom * 0.65),
    completed: palette.fg,
    text: palette.invertedFg,
  };
}

export { dayTextColor, luminance };
