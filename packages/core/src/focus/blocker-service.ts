import type { AppBlockerRulePayload, BlockerRuleType } from "@spine/types";
import { toDateString } from "../habits/date-utils.js";
import { HabitService, getCheckinPayload } from "../habits/habit-service.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";

export const SAFETY_WHITELIST_APPS = [
  "Dialer",
  "UPI / Banking",
  "Maps",
  "Camera",
  "Emergency SOS",
] as const;

export const SAFETY_WHITELIST_PACKAGES = [
  "com.google.android.dialer",
  "com.android.dialer",
  "com.android.incallui",
  "com.oneplus.dialer",
  "com.google.android.apps.maps",
  "com.android.camera",
  "com.android.camera2",
  "com.oneplus.camera",
  "com.oplus.camera",
  "com.google.android.apps.nbu.paisa.user",
  "com.phonepe.app",
  "net.one97.paytm",
  "in.org.npci.upiapp",
  "com.android.emergency",
] as const;

export function isSafetyWhitelisted(appOrPackage: string): boolean {
  const normalized = appOrPackage.trim().toLowerCase();
  if (!normalized) return false;
  return (
    SAFETY_WHITELIST_APPS.some((safe) => safe.toLowerCase() === normalized) ||
    SAFETY_WHITELIST_PACKAGES.some((pkg) => pkg === normalized)
  );
}

export function getBlockerRulePayload(record: LocalEntityRecord): AppBlockerRulePayload {
  return record.payload as unknown as AppBlockerRulePayload;
}

export interface UpsertBlockerRuleInput {
  id?: string;
  rule_type: BlockerRuleType;
  name: string;
  is_enabled?: boolean;
  package_or_domain?: string | null;
  daily_cap_mins?: number | null;
  weekly_grace_mins?: number | null;
  used_grace_mins?: number;
  earn_to_unlock_enabled?: boolean;
  earn_habit_ids?: string[];
  reels_blocked_today?: number;
  nsfw_keywords?: string[];
  anti_tamper_lock_until_ms?: number | null;
  allowed_apps?: string[];
  full_phone_lockdown?: boolean;
  lockdown_until_ms?: number | null;
  lockdown_schedule_start_hhmm?: string | null;
  lockdown_schedule_end_hhmm?: string | null;
}

export interface BlockerSummary {
  allowlistRule: LocalEntityRecord | null;
  reelsRule: LocalEntityRecord | null;
  nsfwRule: LocalEntityRecord | null;
  appLimits: LocalEntityRecord[];
  weeklyGraceMins: number;
  usedGraceMins: number;
  remainingGraceMins: number;
  earnToUnlockEnabled: boolean;
  earnToUnlockSatisfied: boolean;
  reelsBlockedToday: number;
  antiTamperLockUntilMs: number | null;
  isAntiTamperActive: boolean;
  fullPhoneLockdown: boolean;
  lockdownUntilMs: number | null;
  lockdownScheduleStartHHMM: string | null;
  lockdownScheduleEndHHMM: string | null;
  isLockdownActiveNow: boolean;
}

function isNowInScheduleWindow(
  startHHMM: string | null,
  endHHMM: string | null,
  nowMs: number,
): boolean {
  if (!startHHMM || !endHHMM) return false;
  const parseMins = (hhmm: string): number | null => {
    const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
    if (!m) return null;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h > 23 || min > 59) return null;
    return h * 60 + min;
  };
  const start = parseMins(startHHMM);
  const end = parseMins(endHHMM);
  if (start === null || end === null || start === end) return false;
  const d = new Date(nowMs);
  const cur = d.getHours() * 60 + d.getMinutes();
  if (start < end) {
    return cur >= start && cur < end;
  }
  return cur >= start || cur < end;
}

export class BlockerService {
  constructor(private db: LocalDatabase) {}

  async listRules(options: { ruleType?: BlockerRuleType } = {}): Promise<LocalEntityRecord[]> {
    const all = await this.db.listEntities("app_blocker_rule");
    return all
      .filter((r) => {
        if (!options.ruleType) return true;
        return getBlockerRulePayload(r).rule_type === options.ruleType;
      })
      .sort((a, b) => a.created_at_ms - b.created_at_ms);
  }

  async upsertRule(
    input: UpsertBlockerRuleInput,
    nowMs: number = Date.now(),
  ): Promise<LocalEntityRecord> {
    if (input.package_or_domain && isSafetyWhitelisted(input.package_or_domain)) {
      throw new Error(
        `${input.package_or_domain} is on the Safety Whitelist and cannot be blocked`,
      );
    }
    if (input.id) {
      const existing = await this.db.getEntity("app_blocker_rule", input.id);
      if (existing) {
        const prev = getBlockerRulePayload(existing);
        if (prev.anti_tamper_lock_until_ms && nowMs < prev.anti_tamper_lock_until_ms) {
          const isDisabling = input.is_enabled === false;
          const isClearingLock =
            input.anti_tamper_lock_until_ms === null ||
            (typeof input.anti_tamper_lock_until_ms === "number" &&
              input.anti_tamper_lock_until_ms < prev.anti_tamper_lock_until_ms);
          if (isDisabling || isClearingLock) {
            throw new Error(
              "Anti-Tamper Lock is active; rule cannot be disabled or unlocked until cooldown ends",
            );
          }
        }
      }
    }
    const payload: AppBlockerRulePayload = {
      rule_type: input.rule_type,
      name: input.name.trim(),
      is_enabled: input.is_enabled ?? true,
      package_or_domain: input.package_or_domain?.trim() || null,
      daily_cap_mins: input.daily_cap_mins ?? null,
      weekly_grace_mins: input.weekly_grace_mins ?? null,
      used_grace_mins: input.used_grace_mins ?? 0,
      earn_to_unlock_enabled: input.earn_to_unlock_enabled ?? false,
      earn_habit_ids: input.earn_habit_ids ?? [],
      reels_blocked_today: input.reels_blocked_today ?? 0,
      nsfw_keywords: input.nsfw_keywords ?? [],
      anti_tamper_lock_until_ms: input.anti_tamper_lock_until_ms ?? null,
      allowed_apps: input.allowed_apps ?? [],
      full_phone_lockdown: input.full_phone_lockdown ?? false,
      lockdown_until_ms: input.lockdown_until_ms ?? null,
      lockdown_schedule_start_hhmm: input.lockdown_schedule_start_hhmm ?? null,
      lockdown_schedule_end_hhmm: input.lockdown_schedule_end_hhmm ?? null,
    };
    return this.db.upsertEntity("app_blocker_rule", payload, { id: input.id });
  }

  async deleteRule(ruleId: string, nowMs: number = Date.now()): Promise<boolean> {
    const existing = await this.db.getEntity("app_blocker_rule", ruleId);
    if (!existing) return false;
    const p = getBlockerRulePayload(existing);
    if (p.anti_tamper_lock_until_ms && nowMs < p.anti_tamper_lock_until_ms) {
      throw new Error("Anti-Tamper Lock is active; rule cannot be deleted until cooldown ends");
    }
    return this.db.deleteEntity("app_blocker_rule", ruleId);
  }

  async toggleRule(
    ruleId: string,
    enabled: boolean,
    nowMs: number = Date.now(),
  ): Promise<LocalEntityRecord> {
    const existing = await this.db.getEntity("app_blocker_rule", ruleId);
    if (!existing) throw new Error("Blocker rule not found");
    const p = getBlockerRulePayload(existing);
    if (!enabled && p.anti_tamper_lock_until_ms && nowMs < p.anti_tamper_lock_until_ms) {
      const hoursLeft = Math.ceil((p.anti_tamper_lock_until_ms - nowMs) / 3_600_000);
      throw new Error(`Anti-Tamper Lock active (${hoursLeft}h remaining)`);
    }
    return this.db.upsertEntity(
      "app_blocker_rule",
      { ...p, is_enabled: enabled },
      { id: ruleId, nowMs },
    );
  }

  async enableAntiTamperLock(
    ruleId: string,
    durationHours = 24,
    nowMs: number = Date.now(),
  ): Promise<LocalEntityRecord> {
    const existing = await this.db.getEntity("app_blocker_rule", ruleId);
    if (!existing) throw new Error("Blocker rule not found");
    const p = getBlockerRulePayload(existing);
    const untilMs = nowMs + durationHours * 3_600_000;
    return this.db.upsertEntity(
      "app_blocker_rule",
      { ...p, is_enabled: true, anti_tamper_lock_until_ms: untilMs },
      { id: ruleId, nowMs },
    );
  }

  async spendGraceMinutes(
    ruleId: string,
    mins: number,
    options: { todayDateStr?: string } = {},
  ): Promise<LocalEntityRecord> {
    if (!Number.isFinite(mins) || mins <= 0) {
      throw new Error("Grace minutes to spend must be a positive number");
    }
    const existing = await this.db.getEntity("app_blocker_rule", ruleId);
    if (!existing) throw new Error("Allowlist rule not found");
    const p = getBlockerRulePayload(existing);
    const todayDateStr = options.todayDateStr ?? toDateString();

    if (p.earn_to_unlock_enabled) {
      const satisfied = await this.areEarnHabitsSatisfied(p.earn_habit_ids, todayDateStr);
      if (!satisfied) {
        throw new Error("Complete required habits first (Earn-to-Unlock)");
      }
    }

    const total = p.weekly_grace_mins ?? 0;
    const remaining = Math.max(0, total - p.used_grace_mins);
    if (mins > remaining) {
      throw new Error("Weekly Grace Allowance exhausted");
    }

    return this.db.upsertEntity(
      "app_blocker_rule",
      { ...p, used_grace_mins: p.used_grace_mins + mins },
      { id: ruleId },
    );
  }

  async resetWeeklyGrace(ruleId: string, nowMs: number = Date.now()): Promise<LocalEntityRecord> {
    const existing = await this.db.getEntity("app_blocker_rule", ruleId);
    if (!existing) throw new Error("Allowlist rule not found");
    const p = getBlockerRulePayload(existing);
    if (p.anti_tamper_lock_until_ms && nowMs < p.anti_tamper_lock_until_ms) {
      throw new Error("Anti-Tamper Lock is active; weekly grace cannot be reset");
    }
    if (p.used_grace_mins === 0) {
      return existing;
    }
    return this.db.upsertEntity(
      "app_blocker_rule",
      { ...p, used_grace_mins: 0 },
      { id: ruleId, nowMs },
    );
  }

  async incrementReelsBlocked(ruleId: string, delta = 1): Promise<LocalEntityRecord> {
    const existing = await this.db.getEntity("app_blocker_rule", ruleId);
    if (!existing) throw new Error("Reels blocker rule not found");
    const p = getBlockerRulePayload(existing);
    return this.db.upsertEntity(
      "app_blocker_rule",
      { ...p, reels_blocked_today: Math.max(0, p.reels_blocked_today + delta) },
      { id: ruleId },
    );
  }

  async addNsfwKeyword(ruleId: string, keyword: string): Promise<LocalEntityRecord> {
    const existing = await this.db.getEntity("app_blocker_rule", ruleId);
    if (!existing) throw new Error("NSFW filter rule not found");
    const p = getBlockerRulePayload(existing);
    const clean = keyword.trim().toLowerCase();
    if (!clean) return existing;
    if (p.nsfw_keywords.includes(clean)) return existing;
    return this.db.upsertEntity(
      "app_blocker_rule",
      { ...p, nsfw_keywords: [...p.nsfw_keywords, clean] },
      { id: ruleId },
    );
  }

  async removeNsfwKeyword(
    ruleId: string,
    keyword: string,
    nowMs: number = Date.now(),
  ): Promise<LocalEntityRecord> {
    const existing = await this.db.getEntity("app_blocker_rule", ruleId);
    if (!existing) throw new Error("NSFW filter rule not found");
    const p = getBlockerRulePayload(existing);
    if (p.anti_tamper_lock_until_ms && nowMs < p.anti_tamper_lock_until_ms) {
      throw new Error("Anti-Tamper Lock is active; keywords cannot be removed");
    }
    return this.db.upsertEntity(
      "app_blocker_rule",
      { ...p, nsfw_keywords: p.nsfw_keywords.filter((k) => k !== keyword) },
      { id: ruleId, nowMs },
    );
  }

  private async areEarnHabitsSatisfied(
    habitIds: readonly string[],
    dateStr: string,
  ): Promise<boolean> {
    if (habitIds.length === 0) return true;
    const habitService = new HabitService(this.db);
    const checkins = await habitService.listCheckins({ fromDate: dateStr, toDate: dateStr });
    const completedSet = new Set(
      checkins
        .filter((c) => getCheckinPayload(c).status === "COMPLETED")
        .map((c) => getCheckinPayload(c).habit_id),
    );
    return habitIds.every((id) => completedSet.has(id));
  }

  async getBlockerSummary(
    todayDateStr: string = toDateString(),
    nowMs: number = Date.now(),
  ): Promise<BlockerSummary> {
    const rules = await this.listRules();
    const allowlistRule =
      rules.find((r) => getBlockerRulePayload(r).rule_type === "ALLOWLIST_CONFIG") ?? null;
    const reelsRule =
      rules.find((r) => getBlockerRulePayload(r).rule_type === "REELS_BLOCKER") ?? null;
    const nsfwRule =
      rules.find((r) => getBlockerRulePayload(r).rule_type === "NSFW_FILTER") ?? null;
    const appLimits = rules.filter((r) => getBlockerRulePayload(r).rule_type === "APP_LIMIT");

    const allowP = allowlistRule ? getBlockerRulePayload(allowlistRule) : null;
    const weeklyGraceMins = allowP?.weekly_grace_mins ?? 0;
    const usedGraceMins = allowP?.used_grace_mins ?? 0;
    const remainingGraceMins = Math.max(0, weeklyGraceMins - usedGraceMins);
    const earnToUnlockEnabled = allowP?.earn_to_unlock_enabled ?? false;
    const earnToUnlockSatisfied = earnToUnlockEnabled
      ? await this.areEarnHabitsSatisfied(allowP?.earn_habit_ids ?? [], todayDateStr)
      : true;

    const reelsBlockedToday = reelsRule ? getBlockerRulePayload(reelsRule).reels_blocked_today : 0;
    const antiTamperLockUntilMs = nsfwRule
      ? getBlockerRulePayload(nsfwRule).anti_tamper_lock_until_ms
      : null;
    const isAntiTamperActive = Boolean(antiTamperLockUntilMs && nowMs < antiTamperLockUntilMs);

    const fullPhoneLockdown = Boolean(allowP?.full_phone_lockdown);
    const lockdownUntilMs = allowP?.lockdown_until_ms ?? null;
    const lockdownScheduleStartHHMM = allowP?.lockdown_schedule_start_hhmm ?? null;
    const lockdownScheduleEndHHMM = allowP?.lockdown_schedule_end_hhmm ?? null;
    const isTimedLockdown = Boolean(lockdownUntilMs && nowMs < lockdownUntilMs);
    const isScheduledLockdown = isNowInScheduleWindow(
      lockdownScheduleStartHHMM,
      lockdownScheduleEndHHMM,
      nowMs,
    );
    const isLockdownActiveNow = fullPhoneLockdown || isTimedLockdown || isScheduledLockdown;

    return {
      allowlistRule,
      reelsRule,
      nsfwRule,
      appLimits,
      weeklyGraceMins,
      usedGraceMins,
      remainingGraceMins,
      earnToUnlockEnabled,
      earnToUnlockSatisfied,
      reelsBlockedToday,
      antiTamperLockUntilMs,
      isAntiTamperActive,
      fullPhoneLockdown,
      lockdownUntilMs,
      lockdownScheduleStartHHMM,
      lockdownScheduleEndHHMM,
      isLockdownActiveNow,
    };
  }

  async setFullPhoneLockdown(
    options: {
      enabled: boolean;
      durationMins?: number | null;
      scheduleStartHHMM?: string | null;
      scheduleEndHHMM?: string | null;
    },
    nowMs: number = Date.now(),
  ): Promise<LocalEntityRecord> {
    const rules = await this.listRules({ ruleType: "ALLOWLIST_CONFIG" });
    const existing = rules[0];
    if (!existing) {
      return this.upsertRule(
        {
          rule_type: "ALLOWLIST_CONFIG",
          name: "Allowlist & Phone Lockdown",
          is_enabled: true,
          full_phone_lockdown: options.enabled,
          lockdown_until_ms:
            options.durationMins && options.durationMins > 0
              ? nowMs + options.durationMins * 60_000
              : null,
          lockdown_schedule_start_hhmm: options.scheduleStartHHMM ?? null,
          lockdown_schedule_end_hhmm: options.scheduleEndHHMM ?? null,
        },
        nowMs,
      );
    }

    const p = getBlockerRulePayload(existing);
    if (!options.enabled && p.anti_tamper_lock_until_ms && nowMs < p.anti_tamper_lock_until_ms) {
      throw new Error("Anti-Tamper Lock is active; Phone Lockdown cannot be disabled");
    }

    const nextUntil =
      options.durationMins === undefined
        ? options.enabled
          ? p.lockdown_until_ms
          : null
        : options.durationMins && options.durationMins > 0
          ? nowMs + options.durationMins * 60_000
          : null;

    return this.db.upsertEntity(
      "app_blocker_rule",
      {
        ...p,
        full_phone_lockdown: options.enabled,
        lockdown_until_ms: nextUntil,
        lockdown_schedule_start_hhmm:
          options.scheduleStartHHMM !== undefined
            ? options.scheduleStartHHMM
            : p.lockdown_schedule_start_hhmm,
        lockdown_schedule_end_hhmm:
          options.scheduleEndHHMM !== undefined
            ? options.scheduleEndHHMM
            : p.lockdown_schedule_end_hhmm,
      },
      { id: existing.id, nowMs },
    );
  }

  async updateAllowedApps(
    packages: readonly string[],
    nowMs: number = Date.now(),
  ): Promise<LocalEntityRecord> {
    const cleaned = Array.from(
      new Set(packages.map((p) => p.trim().toLowerCase()).filter(Boolean)),
    );
    const rules = await this.listRules({ ruleType: "ALLOWLIST_CONFIG" });
    const existing = rules[0];
    if (!existing) {
      return this.upsertRule(
        {
          rule_type: "ALLOWLIST_CONFIG",
          name: "Allowlist & Phone Lockdown",
          is_enabled: true,
          allowed_apps: cleaned,
        },
        nowMs,
      );
    }
    const p = getBlockerRulePayload(existing);
    return this.db.upsertEntity(
      "app_blocker_rule",
      { ...p, allowed_apps: cleaned },
      { id: existing.id, nowMs },
    );
  }
}
