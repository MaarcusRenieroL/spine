import {
  BlockerService,
  type BlockerSummary,
  FocusService,
  type FocusStats,
  type LocalEntityRecord,
  type StartFocusSessionInput,
  XP_REWARDS,
  computeFocusElapsedSec,
  getBlockerRulePayload,
  getFocusSessionPayload,
  getTaskPayload,
  toDateString,
} from "@spine/core";
import { z } from "zod";
import { create } from "zustand";
import { syncBlockerToNative } from "../lib/blocker-sync";
import { recordDiagnosticError } from "../lib/diagnostics";
import { getLocalDb } from "../lib/local-db";
import { createScopeGuard, triggerBackgroundSync } from "../lib/store-scope";
import { registerPostSyncHook } from "./sync-store";
import { useTasksStore } from "./tasks-store";

interface FocusAccountState {
  scopeId: string | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  activeSession: LocalEntityRecord | null;
  elapsedSec: number;
  sessions: LocalEntityRecord[];
  stats: FocusStats;
  blocker: BlockerSummary | null;
}

export interface FocusState extends FocusAccountState {
  loadFocus: () => Promise<void>;
  tick: () => void;
  startSession: (input: StartFocusSessionInput) => Promise<void>;
  pauseSession: () => Promise<void>;
  resumeSession: () => Promise<void>;
  completeSession: (notes?: string | null) => Promise<void>;
  cancelSession: () => Promise<void>;
  toggleRule: (ruleId: string, enabled: boolean) => Promise<void>;
  spendGrace: (mins: number) => Promise<void>;
  resetGrace: () => Promise<void>;
  incrementReelsBlocked: () => Promise<void>;
  enableAntiTamper: (hours?: number) => Promise<void>;
  addKeyword: (keyword: string) => Promise<void>;
  removeKeyword: (keyword: string) => Promise<void>;
  addAppLimit: (name: string, packageOrDomain: string, dailyCapMins: number) => Promise<void>;
  deleteRule: (ruleId: string) => Promise<void>;
  setEarnToUnlock: (enabled: boolean) => Promise<void>;
  setFullPhoneLockdown: (options: {
    enabled: boolean;
    durationMins?: number | null;
    scheduleStartHHMM?: string | null;
    scheduleEndHHMM?: string | null;
  }) => Promise<void>;
  updateAllowedApps: (packages: string[]) => Promise<void>;
  clearError: () => void;
  resetFocusState: () => void;
}

const EMPTY_STATS: FocusStats = {
  todayFocusMins: 0,
  weekFocusMins: 0,
  totalFocusMins: 0,
  completedSessionsCount: 0,
};

function emptyFocusState(scopeId: string | null): FocusAccountState {
  return {
    scopeId,
    loading: false,
    saving: false,
    error: null,
    activeSession: null,
    elapsedSec: 0,
    sessions: [],
    stats: EMPTY_STATS,
    blocker: null,
  };
}

const guard = createScopeGuard<FocusAccountState>(emptyFocusState);

/**
 * Marks the focus session's bound task DONE through the tasks store's own
 * action. Skips silently when the task was deleted or is already DONE so a
 * normal session end never throws and never resurrects a completed task.
 */
export async function completeBoundTask(taskId: string | null): Promise<void> {
  if (!taskId) return;
  const tasks = useTasksStore.getState();
  const record = tasks.allTasks.find((t) => t.id === taskId);
  if (!record || getTaskPayload(record).status === "DONE") return;
  await tasks.setTaskStatus(taskId, "DONE");
}

export const appLimitRuleSchema = z.object({
  name: z.string().trim().min(1, "Rule name is required").max(160, "Max 160 characters"),
  packageOrDomain: z
    .string()
    .trim()
    .min(2, "Enter a package name or domain")
    .max(200, "Max 200 characters"),
  dailyCapMins: z
    .string()
    .trim()
    .regex(/^\d+$/, "Enter a whole number of minutes")
    .refine((v) => Number(v) > 0, "Daily cap must be greater than 0"),
});

export type AppLimitRuleValues = z.infer<typeof appLimitRuleSchema>;

async function computeFocusSnapshot(scopeId: string) {
  const db = await getLocalDb(scopeId);
  const focusService = new FocusService(db);
  const blockerService = new BlockerService(db);
  const today = toDateString();

  const [activeSession, sessions, stats, blocker] = await Promise.all([
    focusService.getActiveSession(),
    focusService.listSessions({ limit: 30 }),
    focusService.getFocusStats(today),
    blockerService.getBlockerSummary(today),
  ]);

  const elapsedSec = activeSession
    ? computeFocusElapsedSec(getFocusSessionPayload(activeSession), Date.now())
    : 0;

  return { activeSession, elapsedSec, sessions, stats, blocker };
}

export const useFocusStore = create<FocusState>((set, get) => {
  async function runMutation(
    fallbackMsg: string,
    fn: (db: Awaited<ReturnType<typeof getLocalDb>>) => Promise<void>,
  ) {
    const op = guard.capture();
    guard.bind(set, get, op.scopeId);
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb(op.scopeId);
      await fn(db);
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return;
      }
      const snapshot = await computeFocusSnapshot(op.scopeId);
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return;
      }
      set({ ...snapshot, saving: false });
      void syncBlockerToNative().catch((err) => recordDiagnosticError("focus.syncBlocker", err));
      triggerBackgroundSync(op.scopeId);
    } catch (err) {
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return;
      }
      set({
        saving: false,
        error: err instanceof Error ? err.message : fallbackMsg,
      });
    }
  }

  return {
    ...emptyFocusState(null),

    clearError: () => set({ error: null }),

    resetFocusState: () => {
      guard.bumpEpoch();
      set(emptyFocusState(null));
    },

    loadFocus: async () => {
      const op = guard.capture();
      guard.bind(set, get, op.scopeId);
      set({ loading: true, error: null });
      try {
        const snapshot = await computeFocusSnapshot(op.scopeId);
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({ ...snapshot, loading: false });
        void syncBlockerToNative().catch((err) => recordDiagnosticError("focus.syncBlocker", err));
      } catch (err) {
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({
          loading: false,
          error: err instanceof Error ? err.message : "Failed to load focus data",
        });
      }
    },

    tick: () => {
      const active = get().activeSession;
      if (!active) return;
      const payload = getFocusSessionPayload(active);
      if (payload.status !== "RUNNING") return;
      set({ elapsedSec: computeFocusElapsedSec(payload, Date.now()) });
    },

    startSession: (input) =>
      runMutation("Failed to start session", async (db) => {
        await new FocusService(db).startSession(input);
      }),

    pauseSession: async () => {
      const { activeSession, elapsedSec } = get();
      if (!activeSession) return;
      await runMutation("Failed to pause session", async (db) => {
        await new FocusService(db).pauseSession(activeSession.id, elapsedSec);
      });
    },

    resumeSession: async () => {
      const { activeSession } = get();
      if (!activeSession) return;
      await runMutation("Failed to resume session", async (db) => {
        await new FocusService(db).resumeSession(activeSession.id);
      });
    },

    completeSession: async (notes = null) => {
      const { activeSession, elapsedSec } = get();
      if (!activeSession) return;
      const payload = getFocusSessionPayload(activeSession);
      const taskId = payload.linked_task_id;
      await runMutation("Failed to complete session", async (db) => {
        await new FocusService(db).completeSession(activeSession.id, elapsedSec, notes);
      });
      await completeBoundTask(taskId);
      const mins = Math.max(1, Math.round(elapsedSec / 60));
      const baseXp = Math.max(XP_REWARDS.FOCUS_MIN, mins * XP_REWARDS.FOCUS_PER_MIN);
      void import("./xp-store")
        .then(({ useXpStore }) =>
          useXpStore.getState().awardXp({
            sourceType: "FOCUS",
            sourceId: activeSession.id,
            baseXp,
            label: `${payload.label} (${mins}m)`,
          }),
        )
        .catch((err) => recordDiagnosticError("focus.awardXp", err));
    },

    cancelSession: async () => {
      const { activeSession, elapsedSec } = get();
      if (!activeSession) return;
      await runMutation("Failed to cancel session", async (db) => {
        await new FocusService(db).cancelSession(activeSession.id, elapsedSec);
      });
    },

    toggleRule: (ruleId, enabled) =>
      runMutation("Failed to update blocker rule", async (db) => {
        await new BlockerService(db).toggleRule(ruleId, enabled);
      }),

    spendGrace: async (mins) => {
      const allowRule = get().blocker?.allowlistRule;
      if (!allowRule) return;
      await runMutation("Cannot spend grace allowance", async (db) => {
        await new BlockerService(db).spendGraceMinutes(allowRule.id, mins);
      });
    },

    resetGrace: async () => {
      const allowRule = get().blocker?.allowlistRule;
      if (!allowRule) return;
      await runMutation("Failed to reset grace bank", async (db) => {
        await new BlockerService(db).resetWeeklyGrace(allowRule.id);
      });
    },

    incrementReelsBlocked: async () => {
      const reelsRule = get().blocker?.reelsRule;
      if (!reelsRule) return;
      await runMutation("Failed to update reels counter", async (db) => {
        await new BlockerService(db).incrementReelsBlocked(reelsRule.id, 1);
      });
    },

    enableAntiTamper: async (hours = 24) => {
      const nsfwRule = get().blocker?.nsfwRule;
      if (!nsfwRule) return;
      await runMutation("Failed to enable anti-tamper lock", async (db) => {
        await new BlockerService(db).enableAntiTamperLock(nsfwRule.id, hours);
      });
    },

    addKeyword: async (keyword) => {
      const nsfwRule = get().blocker?.nsfwRule;
      if (!nsfwRule) return;
      await runMutation("Failed to add keyword", async (db) => {
        await new BlockerService(db).addNsfwKeyword(nsfwRule.id, keyword);
      });
    },

    removeKeyword: async (keyword) => {
      const nsfwRule = get().blocker?.nsfwRule;
      if (!nsfwRule) return;
      await runMutation("Failed to remove keyword", async (db) => {
        await new BlockerService(db).removeNsfwKeyword(nsfwRule.id, keyword);
      });
    },

    addAppLimit: (name, packageOrDomain, dailyCapMins) =>
      runMutation("Failed to add app limit", async (db) => {
        await new BlockerService(db).upsertRule({
          rule_type: "APP_LIMIT",
          name,
          package_or_domain: packageOrDomain,
          daily_cap_mins: dailyCapMins,
          is_enabled: true,
        });
      }),

    deleteRule: (ruleId) =>
      runMutation("Failed to delete rule", async (db) => {
        await new BlockerService(db).deleteRule(ruleId);
      }),

    setEarnToUnlock: async (enabled) => {
      const allowRule = get().blocker?.allowlistRule;
      if (!allowRule) return;
      await runMutation("Failed to update Earn-to-Unlock", async (db) => {
        await new BlockerService(db).upsertRule({
          ...getBlockerRulePayload(allowRule),
          id: allowRule.id,
          earn_to_unlock_enabled: enabled,
        });
      });
    },

    setFullPhoneLockdown: async (options) => {
      await runMutation("Failed to update Phone Lockdown", async (db) => {
        await new BlockerService(db).setFullPhoneLockdown(options);
      });
    },

    updateAllowedApps: async (packages) => {
      await runMutation("Failed to update allowed apps", async (db) => {
        await new BlockerService(db).updateAllowedApps(packages);
      });
    },
  };
});

registerPostSyncHook(() => useFocusStore.getState().loadFocus());

/**
 * Form-submit boundary for the App Daily Limit rule editor: turns validated
 * form values into the existing `addAppLimit` store action.
 */
export async function submitAppLimitRuleForm(values: AppLimitRuleValues): Promise<void> {
  await useFocusStore
    .getState()
    .addAppLimit(values.name.trim(), values.packageOrDomain.trim(), Number(values.dailyCapMins));
}
