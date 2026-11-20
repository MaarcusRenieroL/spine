import type { FocusSessionPayload } from "@spine/types";
import type { LocalDatabase } from "../sqlite/local-store.js";
import { BlockerService } from "./blocker-service.js";
import { FocusService } from "./focus-service.js";

export interface MockFocusSeedResult {
  seeded: boolean;
  sessionsCreated: number;
  rulesCreated: number;
}

export async function seedMockFocusData(
  db: LocalDatabase,
  options: { nowMs?: number; force?: boolean } = {},
): Promise<MockFocusSeedResult> {
  const focusService = new FocusService(db);
  const blockerService = new BlockerService(db);

  if (!options.force) {
    const [existingSessions, existingRules] = await Promise.all([
      focusService.listSessions(),
      blockerService.listRules(),
    ]);
    if (existingSessions.length > 0 || existingRules.length > 0) {
      return { seeded: false, sessionsCreated: 0, rulesCreated: 0 };
    }
  }

  const nowMs = options.nowMs ?? Date.now();
  const hourMs = 3_600_000;
  const dayMs = 24 * hourMs;

  const sessionDefs: Array<
    Omit<FocusSessionPayload, "linked_habit_id" | "linked_task_id" | "linked_project_id">
  > = [
    {
      mode: "CUSTOM",
      label: "Architecture Deep Work",
      planned_duration_sec: 3000,
      actual_duration_sec: 3000,
      status: "COMPLETED",
      strict_lock: true,
      started_at_ms: nowMs - 2 * hourMs,
      ended_at_ms: nowMs - 2 * hourMs + 3_000_000,
      notes: "Finished Habits & Focus engine",
    },
    {
      mode: "POMODORO",
      label: "Inbox Zero Sprint",
      planned_duration_sec: 1500,
      actual_duration_sec: 1500,
      status: "COMPLETED",
      strict_lock: true,
      started_at_ms: nowMs - 4 * hourMs,
      ended_at_ms: nowMs - 4 * hourMs + 1_500_000,
      notes: null,
    },
    {
      mode: "CUSTOM",
      label: "System Design Study",
      planned_duration_sec: 2700,
      actual_duration_sec: 2700,
      status: "COMPLETED",
      strict_lock: true,
      started_at_ms: nowMs - 1 * dayMs,
      ended_at_ms: nowMs - 1 * dayMs + 2_700_000,
      notes: "Read DDIA chapter 7",
    },
    {
      mode: "POMODORO",
      label: "API Refactor Pomodoro",
      planned_duration_sec: 1500,
      actual_duration_sec: 1500,
      status: "COMPLETED",
      strict_lock: false,
      started_at_ms: nowMs - 2 * dayMs,
      ended_at_ms: nowMs - 2 * dayMs + 1_500_000,
      notes: null,
    },
    {
      mode: "STOPWATCH",
      label: "Morning Writing Sprint",
      planned_duration_sec: 0,
      actual_duration_sec: 1800,
      status: "COMPLETED",
      strict_lock: true,
      started_at_ms: nowMs - 3 * dayMs,
      ended_at_ms: nowMs - 3 * dayMs + 1_800_000,
      notes: null,
    },
    {
      mode: "CUSTOM",
      label: "Database Indexing Lab",
      planned_duration_sec: 3000,
      actual_duration_sec: 3000,
      status: "COMPLETED",
      strict_lock: true,
      started_at_ms: nowMs - 5 * dayMs,
      ended_at_ms: nowMs - 5 * dayMs + 3_000_000,
      notes: null,
    },
  ];

  for (const s of sessionDefs) {
    await db.upsertEntity("focus_session", {
      ...s,
      linked_habit_id: null,
      linked_task_id: null,
      linked_project_id: null,
    } satisfies FocusSessionPayload);
  }

  await blockerService.upsertRule({
    rule_type: "ALLOWLIST_CONFIG",
    name: "Default-Deny Allowlist",
    is_enabled: true,
    weekly_grace_mins: 120,
    used_grace_mins: 45,
    earn_to_unlock_enabled: true,
    earn_habit_ids: [],
    allowed_apps: ["Spine", "Notes", "Spotify", "Kindle"],
  });

  await blockerService.upsertRule({
    rule_type: "APP_LIMIT",
    name: "Instagram & X Daily Cap",
    is_enabled: true,
    package_or_domain: "instagram.com",
    daily_cap_mins: 15,
  });

  await blockerService.upsertRule({
    rule_type: "REELS_BLOCKER",
    name: "Reels & Shorts Feed Blocker",
    is_enabled: true,
    reels_blocked_today: 14,
  });

  await blockerService.upsertRule({
    rule_type: "NSFW_FILTER",
    name: "System-Wide NSFW DNS & Input Guard",
    is_enabled: true,
    nsfw_keywords: ["nsfw", "adult", "betting"],
  });

  return {
    seeded: true,
    sessionsCreated: sessionDefs.length,
    rulesCreated: 4,
  };
}
