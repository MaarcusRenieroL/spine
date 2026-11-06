import type { ThemePalette } from "../../theme/themes";

/**
 * Convert sRGB component (0-255) to linear-light (0-1).
 */
function srgbToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

/**
 * Convert linear-light component (0-1) to sRGB (0-255).
 */
function linearToSrgb(v: number): number {
  const c = v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055;
  return Math.round(Math.max(0, Math.min(255, c * 255)));
}

/**
 * Parse hex color string to RGB components.
 */
function parseHex(hex: string): [number, number, number] {
  const clean = hex.startsWith("#") ? hex.slice(1) : hex;
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return [r, g, b];
}

/**
 * Format RGB components to hex string (uppercase).
 */
function toHex(r: number, g: number, b: number): string {
  return `#${r.toString(16).padStart(2, "0").toUpperCase()}${g.toString(16).padStart(2, "0").toUpperCase()}${b.toString(16).padStart(2, "0").toUpperCase()}`;
}

/**
 * Interpolate between two colors in linear-light space.
 */
export function lerpColor(hexA: string, hexB: string, t: number): string {
  const [r1, g1, b1] = parseHex(hexA);
  const [r2, g2, b2] = parseHex(hexB);

  const lr1 = srgbToLinear(r1);
  const lg1 = srgbToLinear(g1);
  const lb1 = srgbToLinear(b1);
  const lr2 = srgbToLinear(r2);
  const lg2 = srgbToLinear(g2);
  const lb2 = srgbToLinear(b2);

  const lr = lr1 + (lr2 - lr1) * t;
  const lg = lg1 + (lg2 - lg1) * t;
  const lb = lb1 + (lb2 - lb1) * t;

  return toHex(linearToSrgb(lr), linearToSrgb(lg), linearToSrgb(lb));
}

/**
 * Compute relative luminance (0-1) for WCAG contrast.
 */
export function luminance(hex: string): number {
  const [r, g, b] = parseHex(hex);
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  return 0.2126 * lr + 0.7152 * lg + 0.0722 * lb;
}

/**
 * WCAG 2.1 contrast ratio between two colors.
 */
export function contrastRatio(hexA: string, hexB: string): number {
  const l1 = luminance(hexA);
  const l2 = luminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Returns a 5-step perceptual heat ramp for habit heatmaps.
 *
 * Index 0: empty/background (dark anchor on dark themes, surfaceAlt on light)
 * Index 4: maximum intensity (always palette.fg)
 * Indices 1-3: perceptually even steps between anchor and fg in linear-light space.
 *
 * RELAPSED cells use palette.danger separately (not part of this ramp).
 */
export function heatLevelColors(
  palette: ThemePalette,
): readonly [string, string, string, string, string] {
  const anchor = palette.isDark ? palette.border : palette.surfaceAlt;
  const target = palette.fg;

  return [
    lerpColor(anchor, target, 0),
    lerpColor(anchor, target, 0.25),
    lerpColor(anchor, target, 0.5),
    lerpColor(anchor, target, 0.75),
    lerpColor(anchor, target, 1),
  ];
}
