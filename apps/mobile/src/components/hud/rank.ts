import type { TaskPriority } from "@spine/types";

export type HunterRankTier = "E" | "D" | "C" | "B" | "A" | "S" | "SS" | "MONARCH";

export interface HunterRankInfo {
  tier: HunterRankTier;
  label: string;
  color: string;
  glow: string;
}

export function getHunterRank(level: number): HunterRankInfo {
  if (level >= 40) {
    return {
      tier: "MONARCH",
      label: "Shadow Monarch",
      color: "#C084FC",
      glow: "rgba(192, 132, 252, 0.24)",
    };
  }
  if (level >= 30) {
    return {
      tier: "SS",
      label: "National Authority",
      color: "#F472B6",
      glow: "rgba(244, 114, 182, 0.24)",
    };
  }
  if (level >= 20) {
    return {
      tier: "S",
      label: "S-Rank Hunter",
      color: "#FBBF24",
      glow: "rgba(251, 191, 36, 0.24)",
    };
  }
  if (level >= 15) {
    return {
      tier: "A",
      label: "A-Rank Vanguard",
      color: "#FB7185",
      glow: "rgba(251, 113, 133, 0.22)",
    };
  }
  if (level >= 10) {
    return {
      tier: "B",
      label: "B-Rank Striker",
      color: "#A78BFA",
      glow: "rgba(167, 139, 250, 0.22)",
    };
  }
  if (level >= 6) {
    return {
      tier: "C",
      label: "C-Rank Raider",
      color: "#00F0FF",
      glow: "rgba(0, 240, 255, 0.20)",
    };
  }
  if (level >= 3) {
    return {
      tier: "D",
      label: "D-Rank Awakened",
      color: "#34D399",
      glow: "rgba(52, 211, 153, 0.20)",
    };
  }
  return {
    tier: "E",
    label: "E-Rank Novice",
    color: "#94A3B8",
    glow: "rgba(148, 163, 184, 0.18)",
  };
}

export function xpBountyForPriority(priority: TaskPriority): number {
  switch (priority) {
    case "P1":
      return 50;
    case "P2":
      return 35;
    case "P3":
      return 20;
    default:
      return 10;
  }
}

export type RpgAttrCode = "STR" | "INT" | "DIS" | "WLT" | "CHA" | "VIT";

export interface RpgAttribute {
  code: RpgAttrCode;
  name: string;
  value: number;
  color: string;
}

export interface RpgAttributesResult {
  powerRating: number;
  attributes: readonly RpgAttribute[];
}

function clampAttr(n: number): number {
  return Math.min(99, Math.max(5, Math.round(n)));
}

export function computeRpgAttributes(input: {
  level: number;
  habitCompletionPct: number;
  focusMinsToday: number;
  tasksDoneToday: number;
  activeGoalsCount: number;
  streakDays: number;
}): RpgAttributesResult {
  const lvlBonus = input.level * 2;
  const str = clampAttr(10 + lvlBonus + input.tasksDoneToday * 6 + input.activeGoalsCount * 3);
  const intel = clampAttr(10 + lvlBonus + Math.floor(input.focusMinsToday * 0.6));
  const dis = clampAttr(
    10 + lvlBonus + input.streakDays * 4 + Math.floor(input.habitCompletionPct * 0.35),
  );
  const wlt = clampAttr(10 + lvlBonus + input.activeGoalsCount * 5 + input.tasksDoneToday * 3);
  const cha = clampAttr(
    10 + lvlBonus + input.streakDays * 3 + Math.floor(input.habitCompletionPct * 0.25),
  );
  const vit = clampAttr(
    10 +
      lvlBonus +
      Math.floor(input.habitCompletionPct * 0.45) +
      Math.floor(input.focusMinsToday * 0.2),
  );

  const attributes: readonly RpgAttribute[] = [
    { code: "STR", name: "Execution", value: str, color: "#FF3B6B" },
    { code: "INT", name: "Deep Focus", value: intel, color: "#00F0FF" },
    { code: "DIS", name: "Discipline", value: dis, color: "#A78BFA" },
    { code: "WLT", name: "Ambition", value: wlt, color: "#FFB800" },
    { code: "CHA", name: "Consistency", value: cha, color: "#F472B6" },
    { code: "VIT", name: "Vitality", value: vit, color: "#00FFA3" },
  ];

  const sum = attributes.reduce((acc, a) => acc + a.value, 0);
  const powerRating = Math.round(sum * 12 + input.level * 100);
  return { powerRating, attributes };
}

const DAILY_BOSS_ROSTER: readonly { name: string; rank: string }[] = [
  { name: "Iron Warden of Procrastination", rank: "C-RANK" },
  { name: "Crimson Distraction Wyrm", rank: "B-RANK" },
  { name: "Phantom Entropy Sovereign", rank: "A-RANK" },
  { name: "Obsidian Doom Golem", rank: "B-RANK" },
  { name: "Hollow Drift Specter", rank: "C-RANK" },
  { name: "Apex Focus Colossus", rank: "S-RANK" },
  { name: "Void Scroll Leviathan", rank: "A-RANK" },
];

export interface DailyBossState {
  name: string;
  rank: string;
  maxHp: number;
  currentHp: number;
  damageDealt: number;
  hpPct: number;
  defeated: boolean;
  bonusXp: number;
}

export function computeDailyBoss(input: {
  dateIso: string;
  tasksDoneToday: number;
  tasksOpenToday: number;
  habitCompletionPct: number;
  focusMinsToday: number;
}): DailyBossState {
  const daySeed = input.dateIso.split("").reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const boss = DAILY_BOSS_ROSTER[daySeed % DAILY_BOSS_ROSTER.length] ?? {
    name: "Iron Warden of Procrastination",
    rank: "C-RANK",
  };

  const totalWorkUnits = Math.max(4, input.tasksDoneToday + input.tasksOpenToday + 3);
  const maxHp = Math.max(300, totalWorkUnits * 50);
  const damageDealt =
    input.tasksDoneToday * 50 +
    Math.round((input.habitCompletionPct / 100) * 150) +
    Math.floor(input.focusMinsToday * 2);

  const currentHp = Math.max(0, maxHp - damageDealt);
  const hpPct = Math.min(100, Math.max(0, Math.round((currentHp / maxHp) * 100)));
  const defeated = currentHp === 0;

  return {
    name: boss.name,
    rank: boss.rank,
    maxHp,
    currentHp,
    damageDealt: Math.min(maxHp, damageDealt),
    hpPct,
    defeated,
    bonusXp: 150,
  };
}
