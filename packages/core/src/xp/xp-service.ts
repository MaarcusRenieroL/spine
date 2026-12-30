import type { AppUnlockPassPayload, XpEventPayload, XpSourceType } from "@spine/types";
import { toDateString } from "../habits/date-utils.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";

export const XP_REWARDS = {
  HABIT: 20,
  TASK_P1: 35,
  TASK_P2: 25,
  TASK_P3: 20,
  TASK_P4: 15,
  FOCUS_PER_MIN: 2,
  FOCUS_MIN: 15,
  HYDRATION: 10,
  WORKOUT: 60,
  JOURNAL: 25,
} as const;

export interface DailyXpTier {
  tier: number;
  name: string;
  requiredXp: number;
  bonusLabel: string;
}

export const DAILY_XP_TIERS: readonly DailyXpTier[] = [
  { tier: 1, name: "Utility Tier", requiredXp: 50, bonusLabel: "15m Utility Pass unlocked" },
  { tier: 2, name: "Social Tier", requiredXp: 120, bonusLabel: "30m Social Pass unlocked" },
  { tier: 3, name: "Free-Time Tier", requiredXp: 220, bonusLabel: "60m Free-Time Pass unlocked" },
];

export interface UnlockPassCatalogItem {
  id: string;
  label: string;
  durationMins: number;
  xpCost: number;
}

export const UNLOCK_PASS_CATALOG: readonly UnlockPassCatalogItem[] = [
  { id: "pass-15", label: "15m Pass", durationMins: 15, xpCost: 35 },
  { id: "pass-30", label: "30m Pass", durationMins: 30, xpCost: 60 },
  { id: "pass-60", label: "60m Pass", durationMins: 60, xpCost: 110 },
];

export const RANK_TITLES = [
  "Initiate",
  "Operator",
  "Sentinel",
  "Architect",
  "Vanguard",
  "Sovereign",
] as const;

export interface LevelInfo {
  level: number;
  rankTitle: string;
  levelStartXp: number;
  nextLevelXp: number;
  progressPct: number;
}

export interface XpSummary {
  totalEarnedXp: number;
  spentXp: number;
  availableXp: number;
  todayXp: number;
  dailyStreakDays: number;
  streakMultiplier: number;
  levelInfo: LevelInfo;
  unlockedTiers: DailyXpTier[];
  nextTier: DailyXpTier | null;
  recentEvents: LocalEntityRecord[];
  activePasses: LocalEntityRecord[];
}

export interface AwardXpInput {
  sourceType: XpSourceType;
  sourceId?: string | null;
  baseXp: number;
  label: string;
  dateStr?: string;
  nowMs?: number;
}

export interface AwardXpResult {
  awarded: boolean;
  deltaXp: number;
  record: LocalEntityRecord;
}

export interface PurchaseUnlockPassInput {
  packageName: string;
  appLabel: string;
  durationMins: number;
  xpCost: number;
  nowMs?: number;
}

export function getXpEventPayload(record: LocalEntityRecord): XpEventPayload {
  return record.payload as unknown as XpEventPayload;
}

export function getAppUnlockPassPayload(record: LocalEntityRecord): AppUnlockPassPayload {
  return record.payload as unknown as AppUnlockPassPayload;
}

export function computeLevelInfo(totalXp: number): LevelInfo {
  const safeXp = Math.max(0, Math.floor(totalXp));
  const level = Math.floor(Math.sqrt(safeXp / 100)) + 1;
  const levelStartXp = (level - 1) * (level - 1) * 100;
  const nextLevelXp = level * level * 100;
  const span = Math.max(1, nextLevelXp - levelStartXp);
  const progressPct = Math.min(
    100,
    Math.max(0, Math.round(((safeXp - levelStartXp) / span) * 100)),
  );
  const rankIdx = Math.min(RANK_TITLES.length - 1, Math.floor((level - 1) / 2));
  const rankTitle = RANK_TITLES[rankIdx] ?? RANK_TITLES[0];
  return {
    level,
    rankTitle,
    levelStartXp,
    nextLevelXp,
    progressPct,
  };
}

function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function computeDailyStreakDays(activeDates: Set<string>, todayStr: string): number {
  let cursor = activeDates.has(todayStr) ? todayStr : shiftDateStr(todayStr, -1);
  if (!activeDates.has(cursor)) return 0;
  let streak = 0;
  while (activeDates.has(cursor)) {
    streak += 1;
    cursor = shiftDateStr(cursor, -1);
  }
  return streak;
}

export class XpService {
  constructor(private db: LocalDatabase) {}

  async awardXp(input: AwardXpInput): Promise<AwardXpResult> {
    const nowMs = input.nowMs ?? Date.now();
    const dateStr = input.dateStr ?? toDateString(nowMs);
    const sourceId = input.sourceId ?? null;
    const baseXp = Math.max(0, Math.round(input.baseXp));

    const allEvents = await this.db.listEntities("xp_event");

    if (sourceId !== null) {
      const existing = allEvents.find((rec) => {
        const p = getXpEventPayload(rec);
        return (
          p.source_type === input.sourceType &&
          p.source_id === sourceId &&
          p.date_str === dateStr &&
          p.delta_xp > 0
        );
      });
      if (existing) {
        return { awarded: false, deltaXp: 0, record: existing };
      }
    }

    const activeDates = new Set(
      allEvents
        .map((r) => getXpEventPayload(r))
        .filter((p) => p.delta_xp > 0)
        .map((p) => p.date_str),
    );
    const streakDays = computeDailyStreakDays(activeDates, dateStr);
    const multiplier = Math.min(2.0, 1.0 + streakDays * 0.1);
    const deltaXp = Math.max(1, Math.round(baseXp * multiplier));

    const payload: XpEventPayload = {
      source_type: input.sourceType,
      source_id: sourceId,
      delta_xp: deltaXp,
      label: input.label.trim().slice(0, 160) || "XP Earned",
      date_str: dateStr,
      created_at_ms: nowMs,
    };

    const record = await this.db.upsertEntity("xp_event", payload, { nowMs });
    return { awarded: true, deltaXp, record };
  }

  async getSummary(
    todayStr: string = toDateString(),
    nowMs: number = Date.now(),
  ): Promise<XpSummary> {
    const [events, passes] = await Promise.all([
      this.db.listEntities("xp_event"),
      this.db.listEntities("app_unlock_pass"),
    ]);

    let totalEarnedXp = 0;
    let spentXp = 0;
    let todayXp = 0;
    const activeDates = new Set<string>();

    for (const rec of events) {
      const p = getXpEventPayload(rec);
      if (p.delta_xp > 0) {
        totalEarnedXp += p.delta_xp;
        activeDates.add(p.date_str);
        if (p.date_str === todayStr) {
          todayXp += p.delta_xp;
        }
      } else if (p.delta_xp < 0) {
        spentXp += Math.abs(p.delta_xp);
      }
    }

    const availableXp = Math.max(0, totalEarnedXp - spentXp);
    const dailyStreakDays = computeDailyStreakDays(activeDates, todayStr);
    const streakMultiplier = Math.min(2.0, Number((1.0 + dailyStreakDays * 0.1).toFixed(1)));
    const levelInfo = computeLevelInfo(totalEarnedXp);

    const unlockedTiers = DAILY_XP_TIERS.filter((t) => todayXp >= t.requiredXp);
    const nextTier = DAILY_XP_TIERS.find((t) => todayXp < t.requiredXp) ?? null;

    const recentEvents = [...events]
      .sort((a, b) => getXpEventPayload(b).created_at_ms - getXpEventPayload(a).created_at_ms)
      .slice(0, 20);

    const activePasses = passes
      .filter((rec) => {
        const p = getAppUnlockPassPayload(rec);
        return p.status === "ACTIVE" && p.expires_at_ms > nowMs;
      })
      .sort(
        (a, b) =>
          getAppUnlockPassPayload(a).expires_at_ms - getAppUnlockPassPayload(b).expires_at_ms,
      );

    return {
      totalEarnedXp,
      spentXp,
      availableXp,
      todayXp,
      dailyStreakDays,
      streakMultiplier,
      levelInfo,
      unlockedTiers,
      nextTier,
      recentEvents,
      activePasses,
    };
  }

  async purchaseUnlockPass(input: PurchaseUnlockPassInput): Promise<LocalEntityRecord> {
    const nowMs = input.nowMs ?? Date.now();
    const todayStr = toDateString(nowMs);
    const cost = Math.max(0, Math.round(input.xpCost));
    const durationMins = Math.max(1, Math.round(input.durationMins));

    const summary = await this.getSummary(todayStr, nowMs);
    if (summary.availableXp < cost) {
      throw new Error(`Not enough XP (need ${cost} XP, have ${summary.availableXp} XP)`);
    }

    const spendPayload: XpEventPayload = {
      source_type: "UNLOCK_SPEND",
      source_id: input.packageName.trim().toLowerCase(),
      delta_xp: -cost,
      label: `Unlocked ${input.appLabel.trim()} (${durationMins}m)`,
      date_str: todayStr,
      created_at_ms: nowMs,
    };
    await this.db.upsertEntity("xp_event", spendPayload, { nowMs });

    const passPayload: AppUnlockPassPayload = {
      package_name: input.packageName.trim().toLowerCase(),
      app_label: input.appLabel.trim().slice(0, 120) || input.packageName,
      xp_cost: cost,
      duration_mins: durationMins,
      started_at_ms: nowMs,
      expires_at_ms: nowMs + durationMins * 60_000,
      status: "ACTIVE",
    };
    return this.db.upsertEntity("app_unlock_pass", passPayload, { nowMs });
  }

  async revokeUnlockPass(passId: string, nowMs: number = Date.now()): Promise<LocalEntityRecord> {
    const existing = await this.db.getEntity("app_unlock_pass", passId);
    if (!existing) throw new Error("Unlock pass not found");
    const p = getAppUnlockPassPayload(existing);
    return this.db.upsertEntity(
      "app_unlock_pass",
      { ...p, status: "REVOKED", expires_at_ms: Math.min(p.expires_at_ms, nowMs) },
      { id: passId, nowMs },
    );
  }
}
