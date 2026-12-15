export type FontId = "system" | "editorial" | "humanist" | "rounded" | "mono" | "grotesk";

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
  humanist: {
    id: "humanist",
    name: "Inter",
    description: "Google Fonts · Crisp modern UI sans-serif",
    ios: "Inter_400Regular",
    android: "Inter_400Regular",
  },
  rounded: {
    id: "rounded",
    name: "Plus Jakarta Sans",
    description: "Google Fonts · Warm geometric sans-serif",
    ios: "PlusJakartaSans_400Regular",
    android: "PlusJakartaSans_400Regular",
  },
  grotesk: {
    id: "grotesk",
    name: "Space Grotesk",
    description: "Google Fonts · Expressive tech display sans",
    ios: "SpaceGrotesk_400Regular",
    android: "SpaceGrotesk_400Regular",
  },
  editorial: {
    id: "editorial",
    name: "Lora Serif",
    description: "Google Fonts · Editorial bookish serif",
    ios: "Lora_400Regular",
    android: "Lora_400Regular",
  },
  mono: {
    id: "mono",
    name: "JetBrains Mono",
    description: "Google Fonts · Sharp developer monospace",
    ios: "JetBrainsMono_400Regular",
    android: "JetBrainsMono_400Regular",
  },
};

export const FONT_LIST: readonly FontPreset[] = [
  FONT_PRESETS.system,
  FONT_PRESETS.humanist,
  FONT_PRESETS.rounded,
  FONT_PRESETS.grotesk,
  FONT_PRESETS.editorial,
  FONT_PRESETS.mono,
];

export function isFontId(value: string | null | undefined): value is FontId {
  return Boolean(value && value in FONT_PRESETS);
}
