import type { TaskPriority } from "@spine/types";

export interface Rarity {
  label: string;
  color: string;
  glow: string;
}

const DARK: Record<TaskPriority, Rarity> = {
  P1: { label: "Critical", color: "#FB7185", glow: "rgba(251, 113, 133, 0.22)" },
  P2: { label: "Epic", color: "#A78BFA", glow: "rgba(167, 139, 250, 0.20)" },
  P3: { label: "Rare", color: "#38BDF8", glow: "rgba(56, 189, 248, 0.18)" },
  P4: { label: "Common", color: "#94A3B8", glow: "rgba(148, 163, 184, 0.14)" },
};

const LIGHT: Record<TaskPriority, Rarity> = {
  P1: { label: "Critical", color: "#E11D48", glow: "rgba(225, 29, 72, 0.10)" },
  P2: { label: "Epic", color: "#7C3AED", glow: "rgba(124, 58, 237, 0.10)" },
  P3: { label: "Rare", color: "#0284C7", glow: "rgba(2, 132, 199, 0.10)" },
  P4: { label: "Common", color: "#64748B", glow: "rgba(100, 116, 139, 0.08)" },
};

/** Maps a task priority to its quest rarity tier (P1 Critical → P4 Common). */
export function rarityForPriority(priority: TaskPriority, isDark: boolean): Rarity {
  return (isDark ? DARK : LIGHT)[priority];
}
