import type {
  GoalAutoSource,
  GoalMilestone,
  GoalMode,
  GoalPayload,
  GoalStatus,
} from "@spine/types";
import { toDateString } from "../habits/date-utils.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { uuidv7 } from "../utils/index.js";

export interface CreateGoalInput {
  title: string;
  why_md?: string | null;
  anti_goals?: string[];
  mode?: GoalMode;
  status?: GoalStatus;
  category?: string;
  start_date?: string;
  target_date: string;
  milestones?: Array<{
    id?: string;
    title: string;
    completed?: boolean;
    completed_at_ms?: number | null;
    target_date?: string | null;
  }>;
  current_value?: number;
  target_value?: number;
  unit?: string;
  is_currency_paise?: boolean;
  auto_source?: GoalAutoSource;
  linked_entity_id?: string | null;
  check_in_notes_md?: string | null;
}

export type UpdateGoalInput = Partial<CreateGoalInput>;

export function getGoalPayload(record: LocalEntityRecord): GoalPayload {
  return record.payload as unknown as GoalPayload;
}

function normalizeMilestones(items: CreateGoalInput["milestones"]): GoalMilestone[] {
  if (!items) return [];
  return items.map((m) => ({
    id: m.id ?? uuidv7(),
    title: m.title.trim(),
    completed: m.completed ?? false,
    completed_at_ms: m.completed_at_ms ?? null,
    target_date: m.target_date ?? null,
  }));
}

export class GoalService {
  constructor(private db: LocalDatabase) {}

  async createGoal(
    input: CreateGoalInput,
    options: { id?: string; nowMs?: number } = {},
  ): Promise<LocalEntityRecord> {
    const nowMs = options.nowMs ?? Date.now();
    const startDate = input.start_date ?? toDateString(nowMs);
    const payload: GoalPayload = {
      title: input.title.trim(),
      why_md: input.why_md ?? null,
      anti_goals: (input.anti_goals ?? []).map((a) => a.trim()).filter(Boolean),
      mode: input.mode ?? "MILESTONE",
      status: input.status ?? "ACTIVE",
      category: input.category?.trim() || "Personal",
      start_date: startDate,
      target_date: input.target_date >= startDate ? input.target_date : startDate,
      milestones: normalizeMilestones(input.milestones),
      current_value: input.current_value ?? 0,
      target_value: Math.max(1, input.target_value ?? 100),
      unit: input.unit?.trim() || "%",
      is_currency_paise: input.is_currency_paise ?? false,
      auto_source: input.auto_source ?? "NONE",
      linked_entity_id: input.linked_entity_id ?? null,
      check_in_notes_md: input.check_in_notes_md ?? null,
    };

    return this.db.upsertEntity("goal", payload, options);
  }

  async updateGoal(
    id: string,
    patch: UpdateGoalInput,
    options: { nowMs?: number } = {},
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("goal", id);
    if (!existing) return null;
    const prev = getGoalPayload(existing);

    const startDate = patch.start_date ?? prev.start_date;
    const rawTarget = patch.target_date ?? prev.target_date;
    const merged: GoalPayload = {
      ...prev,
      ...patch,
      title: patch.title !== undefined ? patch.title.trim() : prev.title,
      anti_goals:
        patch.anti_goals !== undefined
          ? patch.anti_goals.map((a) => a.trim()).filter(Boolean)
          : prev.anti_goals,
      milestones:
        patch.milestones !== undefined ? normalizeMilestones(patch.milestones) : prev.milestones,
      start_date: startDate,
      target_date: rawTarget >= startDate ? rawTarget : startDate,
      target_value:
        patch.target_value !== undefined ? Math.max(1, patch.target_value) : prev.target_value,
    };
    return this.db.upsertEntity("goal", merged, { id, nowMs: options.nowMs });
  }

  async deleteGoal(id: string): Promise<boolean> {
    return this.db.deleteEntity("goal", id);
  }

  async listGoals(): Promise<LocalEntityRecord[]> {
    return this.db.listEntities("goal");
  }

  async toggleMilestone(
    goalId: string,
    milestoneId: string,
    options: { nowMs?: number } = {},
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("goal", goalId);
    if (!existing) return null;
    const prev = getGoalPayload(existing);
    const nowMs = options.nowMs ?? Date.now();
    const milestones = prev.milestones.map((m) =>
      m.id === milestoneId
        ? {
            ...m,
            completed: !m.completed,
            completed_at_ms: !m.completed ? nowMs : null,
          }
        : m,
    );
    const allDone = milestones.length > 0 && milestones.every((m) => m.completed);
    return this.updateGoal(
      goalId,
      {
        milestones,
        status: allDone ? "COMPLETED" : prev.status === "COMPLETED" ? "ACTIVE" : prev.status,
      },
      { nowMs },
    );
  }

  async addMilestone(
    goalId: string,
    title: string,
    options: { target_date?: string | null; nowMs?: number } = {},
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("goal", goalId);
    if (!existing) return null;
    const prev = getGoalPayload(existing);
    const trimmed = title.trim();
    if (!trimmed) return existing;
    const next: GoalMilestone[] = [
      ...prev.milestones,
      {
        id: uuidv7(),
        title: trimmed,
        completed: false,
        completed_at_ms: null,
        target_date: options.target_date ?? null,
      },
    ];
    return this.updateGoal(
      goalId,
      { milestones: next, status: prev.status === "COMPLETED" ? "ACTIVE" : prev.status },
      { nowMs: options.nowMs },
    );
  }

  async removeMilestone(
    goalId: string,
    milestoneId: string,
    options: { nowMs?: number } = {},
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("goal", goalId);
    if (!existing) return null;
    const prev = getGoalPayload(existing);
    return this.updateGoal(
      goalId,
      { milestones: prev.milestones.filter((m) => m.id !== milestoneId) },
      { nowMs: options.nowMs },
    );
  }

  async logNumericProgress(
    goalId: string,
    nextValue: number,
    options: { nowMs?: number } = {},
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("goal", goalId);
    if (!existing) return null;
    const prev = getGoalPayload(existing);
    const completed = nextValue >= prev.target_value;
    return this.updateGoal(
      goalId,
      {
        current_value: nextValue,
        status: completed ? "COMPLETED" : prev.status === "COMPLETED" ? "ACTIVE" : prev.status,
      },
      { nowMs: options.nowMs },
    );
  }
}
