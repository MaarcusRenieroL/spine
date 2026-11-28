export type FontId = "system" | "editorial" | "humanist" | "rounded" | "mono";

export interface FontPreset {
  id: FontId;
  name: string;
  description: string;
  ios: string | undefined;
  android: string | undefined;
}

export const FONT_PRESETS: Record<FontId, FontPreset> = {
  system: {
    id: "system",
    name: "System Default",
    description: "Clean native sans-serif (San Francisco / Roboto)",
    ios: undefined,
    android: undefined,
  },
  editorial: {
    id: "editorial",
    name: "Editorial Serif",
    description: "Classic bookish serif for reading & notes",
    ios: "Georgia",
    android: "serif",
  },
  humanist: {
    id: "humanist",
    name: "Humanist Sans",
    description: "Crisp geometric humanist sans-serif",
    ios: "Avenir Next",
    android: "sans-serif-medium",
  },
  rounded: {
    id: "rounded",
    name: "Soft Rounded",
    description: "Warm, approachable rounded UI typography",
    ios: "Avenir",
    android: "sans-serif-light",
  },
  mono: {
    id: "mono",
    name: "Monospace",
    description: "Technical fixed-width terminal feel",
    ios: "Menlo",
    android: "monospace",
  },
};

export const FONT_LIST: readonly FontPreset[] = [
  FONT_PRESETS.system,
  FONT_PRESETS.humanist,
  FONT_PRESETS.editorial,
  FONT_PRESETS.rounded,
  FONT_PRESETS.mono,
];

export function isFontId(value: string | null | undefined): value is FontId {
  return Boolean(value && value in FONT_PRESETS);
}
