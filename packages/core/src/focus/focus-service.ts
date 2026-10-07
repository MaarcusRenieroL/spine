import type { FocusMode, FocusSessionPayload, FocusSessionStatus } from "@spine/types";
import { addDays, toDateString } from "../habits/date-utils.js";
import { HabitService } from "../habits/habit-service.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";

export interface StartFocusSessionInput {
  mode?: FocusMode;
  label: string;
  planned_duration_sec?: number;
  strict_lock?: boolean;
  linked_habit_id?: string | null;
  linked_task_id?: string | null;
  linked_project_id?: string | null;
  nowMs?: number;
}

export interface FocusStats {
  todayFocusMins: number;
  weekFocusMins: number;
  totalFocusMins: number;
  completedSessionsCount: number;
}

export function getFocusSessionPayload(record: LocalEntityRecord): FocusSessionPayload {
  return record.payload as unknown as FocusSessionPayload;
}

/**
 * Computes wall-clock elapsed seconds for a focus session so backgrounding,
 * device sleep, or post-sync reloads never drift or reset the timer.
 */
export function computeFocusElapsedSec(
  payload: FocusSessionPayload,
  nowMs: number = Date.now(),
): number {
  const base = Math.max(0, payload.actual_duration_sec);
  if (payload.status !== "RUNNING") {
    return base;
  }
  const anchorMs = payload.resumed_at_ms ?? payload.started_at_ms;
  const runningDelta = Math.max(0, Math.floor((nowMs - anchorMs) / 1000));
  return base + runningDelta;
}

export class FocusService {
  constructor(private db: LocalDatabase) {}

  async startSession(input: StartFocusSessionInput): Promise<LocalEntityRecord> {
    const nowMs = input.nowMs ?? Date.now();
    // Cancel any prior dangling RUNNING/PAUSED session so only one session is active
    const active = await this.getActiveSession();
    if (active) {
      await this.cancelSession(
        active.id,
        getFocusSessionPayload(active).actual_duration_sec,
        nowMs,
      );
    }

    const payload: FocusSessionPayload = {
      mode: input.mode ?? "POMODORO",
      label: input.label.trim(),
      planned_duration_sec: input.planned_duration_sec ?? 1500,
      actual_duration_sec: 0,
      status: "RUNNING",
      strict_lock: input.strict_lock ?? true,
      linked_habit_id: input.linked_habit_id ?? null,
      linked_task_id: input.linked_task_id ?? null,
      linked_project_id: input.linked_project_id ?? null,
      started_at_ms: nowMs,
      resumed_at_ms: nowMs,
      ended_at_ms: null,
      notes: null,
    };
    return this.db.upsertEntity("focus_session", payload, { nowMs });
  }

  async pauseSession(
    sessionId: string,
    elapsedSec: number,
    nowMs: number = Date.now(),
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("focus_session", sessionId);
    if (!existing) return null;
    const prev = getFocusSessionPayload(existing);
    const wallClockElapsed = computeFocusElapsedSec(prev, nowMs);
    return this.db.upsertEntity(
      "focus_session",
      {
        ...prev,
        status: "PAUSED",
        actual_duration_sec: Math.max(0, Math.round(Math.max(elapsedSec, wallClockElapsed))),
        resumed_at_ms: null,
      },
      { id: sessionId, nowMs },
    );
  }

  async resumeSession(
    sessionId: string,
    nowMs: number = Date.now(),
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("focus_session", sessionId);
    if (!existing) return null;
    const prev = getFocusSessionPayload(existing);
    return this.db.upsertEntity(
      "focus_session",
      {
        ...prev,
        status: "RUNNING",
        resumed_at_ms: nowMs,
      },
      { id: sessionId, nowMs },
    );
  }

  async completeSession(
    sessionId: string,
    actualDurationSec?: number,
    notes: string | null = null,
    nowMs: number = Date.now(),
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("focus_session", sessionId);
    if (!existing) return null;
    const prev = getFocusSessionPayload(existing);
    const resolvedDuration =
      actualDurationSec !== undefined ? actualDurationSec : computeFocusElapsedSec(prev, nowMs);
    const updated = await this.db.upsertEntity(
      "focus_session",
      {
        ...prev,
        status: "COMPLETED",
        actual_duration_sec: Math.max(0, Math.round(resolvedDuration)),
        resumed_at_ms: null,
        ended_at_ms: nowMs,
        notes: notes?.trim() || prev.notes,
      },
      { id: sessionId, nowMs },
    );

    if (prev.linked_habit_id) {
      const habitService = new HabitService(this.db);
      await habitService.markHabitAutoCompleted(
        prev.linked_habit_id,
        toDateString(nowMs),
        `Completed Focus: ${prev.label}`,
      );
    }

    return updated;
  }

  async cancelSession(
    sessionId: string,
    actualDurationSec?: number,
    nowMs: number = Date.now(),
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("focus_session", sessionId);
    if (!existing) return null;
    const prev = getFocusSessionPayload(existing);
    const resolvedDuration =
      actualDurationSec !== undefined ? actualDurationSec : computeFocusElapsedSec(prev, nowMs);
    return this.db.upsertEntity(
      "focus_session",
      {
        ...prev,
        status: "CANCELLED",
        actual_duration_sec: Math.max(0, Math.round(resolvedDuration)),
        resumed_at_ms: null,
        ended_at_ms: nowMs,
      },
      { id: sessionId, nowMs },
    );
  }

  async listSessions(
    options: { status?: FocusSessionStatus; limit?: number } = {},
  ): Promise<LocalEntityRecord[]> {
    const all = await this.db.listEntities("focus_session");
    const filtered = all
      .filter((row) => {
        if (!options.status) return true;
        return getFocusSessionPayload(row).status === options.status;
      })
      .sort(
        (a, b) => getFocusSessionPayload(b).started_at_ms - getFocusSessionPayload(a).started_at_ms,
      );

    return options.limit ? filtered.slice(0, options.limit) : filtered;
  }

  async getActiveSession(): Promise<LocalEntityRecord | null> {
    const all = await this.listSessions();
    return (
      all.find((r) => {
        const s = getFocusSessionPayload(r).status;
        return s === "RUNNING" || s === "PAUSED";
      }) ?? null
    );
  }

  async getFocusStats(todayDateStr: string = toDateString()): Promise<FocusStats> {
    const completed = await this.listSessions({ status: "COMPLETED" });
    const weekStartStr = addDays(todayDateStr, -6);

    let todaySec = 0;
    let weekSec = 0;
    let totalSec = 0;

    for (const row of completed) {
      const p = getFocusSessionPayload(row);
      totalSec += p.actual_duration_sec;
      const dStr = toDateString(p.started_at_ms);
      if (dStr === todayDateStr) {
        todaySec += p.actual_duration_sec;
      }
      if (dStr >= weekStartStr && dStr <= todayDateStr) {
        weekSec += p.actual_duration_sec;
      }
    }

    return {
      todayFocusMins: Math.round(todaySec / 60),
      weekFocusMins: Math.round(weekSec / 60),
      totalFocusMins: Math.round(totalSec / 60),
      completedSessionsCount: completed.length,
    };
  }
}
