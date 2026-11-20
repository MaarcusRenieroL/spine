import {
  BlockerService,
  type BlockerSummary,
  FocusService,
  type FocusStats,
  type LocalEntityRecord,
  type StartFocusSessionInput,
  getFocusSessionPayload,
  seedMockFocusData,
  toDateString,
} from "@spine/core";
import { create } from "zustand";
import { getLocalDb, getLocalDbScopeId } from "../lib/local-db";
import { registerPostSyncHook, useSyncStore } from "./sync-store";

export interface FocusState {
  loading: boolean;
  saving: boolean;
  error: string | null;
  activeSession: LocalEntityRecord | null;
  elapsedSec: number;
  sessions: LocalEntityRecord[];
  stats: FocusStats;
  blocker: BlockerSummary | null;
  lastScopeId: string | null;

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
}

const EMPTY_STATS: FocusStats = {
  todayFocusMins: 0,
  weekFocusMins: 0,
  totalFocusMins: 0,
  completedSessionsCount: 0,
};

async function computeFocusSnapshot() {
  const db = await getLocalDb();
  const focusService = new FocusService(db);
  const blockerService = new BlockerService(db);
  const today = toDateString();

  const [activeSession, sessions, stats, blocker] = await Promise.all([
    focusService.getActiveSession(),
    focusService.listSessions({ limit: 30 }),
    focusService.getFocusStats(today),
    blockerService.getBlockerSummary(today),
  ]);

  const elapsedSec = activeSession ? getFocusSessionPayload(activeSession).actual_duration_sec : 0;

  return { activeSession, elapsedSec, sessions, stats, blocker };
}

export const useFocusStore = create<FocusState>((set, get) => ({
  loading: false,
  saving: false,
  error: null,
  activeSession: null,
  elapsedSec: 0,
  sessions: [],
  stats: EMPTY_STATS,
  blocker: null,
  lastScopeId: null,

  loadFocus: async () => {
    set({ loading: true, error: null });
    try {
      const db = await getLocalDb();
      const scopeId = getLocalDbScopeId();
      const focusService = new FocusService(db);
      const blockerService = new BlockerService(db);
      const [existingSessions, existingRules] = await Promise.all([
        focusService.listSessions({ limit: 1 }),
        blockerService.listRules(),
      ]);
      if (
        existingSessions.length === 0 &&
        existingRules.length === 0 &&
        get().lastScopeId !== scopeId
      ) {
        await seedMockFocusData(db);
      }
      const snapshot = await computeFocusSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, loading: false, lastScopeId: scopeId });
    } catch (err) {
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Failed to load focus data",
      });
    }
  },

  tick: () => {
    const active = get().activeSession;
    if (!active) return;
    if (getFocusSessionPayload(active).status !== "RUNNING") return;
    set((s) => ({ elapsedSec: s.elapsedSec + 1 }));
  },

  startSession: async (input) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new FocusService(db);
      await service.startSession(input);
      const snapshot = await computeFocusSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to start session",
      });
    }
  },

  pauseSession: async () => {
    const { activeSession, elapsedSec } = get();
    if (!activeSession) return;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new FocusService(db);
      await service.pauseSession(activeSession.id, elapsedSec);
      const snapshot = await computeFocusSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to pause session",
      });
    }
  },

  resumeSession: async () => {
    const { activeSession } = get();
    if (!activeSession) return;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new FocusService(db);
      await service.resumeSession(activeSession.id);
      const snapshot = await computeFocusSnapshot();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to resume session",
      });
    }
  },

  completeSession: async (notes = null) => {
    const { activeSession, elapsedSec } = get();
    if (!activeSession) return;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new FocusService(db);
      await service.completeSession(activeSession.id, elapsedSec, notes);
      const snapshot = await computeFocusSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to complete session",
      });
    }
  },

  cancelSession: async () => {
    const { activeSession, elapsedSec } = get();
    if (!activeSession) return;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new FocusService(db);
      await service.cancelSession(activeSession.id, elapsedSec);
      const snapshot = await computeFocusSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to cancel session",
      });
    }
  },

  toggleRule: async (ruleId, enabled) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new BlockerService(db);
      await service.toggleRule(ruleId, enabled);
      const snapshot = await computeFocusSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to update blocker rule",
      });
    }
  },

  spendGrace: async (mins) => {
    const allowRule = get().blocker?.allowlistRule;
    if (!allowRule) return;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new BlockerService(db);
      await service.spendGraceMinutes(allowRule.id, mins);
      const snapshot = await computeFocusSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Cannot spend grace allowance",
      });
    }
  },

  resetGrace: async () => {
    const allowRule = get().blocker?.allowlistRule;
    if (!allowRule) return;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new BlockerService(db);
      await service.resetWeeklyGrace(allowRule.id);
      const snapshot = await computeFocusSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to reset grace bank",
      });
    }
  },

  incrementReelsBlocked: async () => {
    const reelsRule = get().blocker?.reelsRule;
    if (!reelsRule) return;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new BlockerService(db);
      await service.incrementReelsBlocked(reelsRule.id, 1);
      const snapshot = await computeFocusSnapshot();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to update reels counter",
      });
    }
  },

  enableAntiTamper: async (hours = 24) => {
    const nsfwRule = get().blocker?.nsfwRule;
    if (!nsfwRule) return;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new BlockerService(db);
      await service.enableAntiTamperLock(nsfwRule.id, hours);
      const snapshot = await computeFocusSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to enable anti-tamper lock",
      });
    }
  },

  addKeyword: async (keyword) => {
    const nsfwRule = get().blocker?.nsfwRule;
    if (!nsfwRule) return;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new BlockerService(db);
      await service.addNsfwKeyword(nsfwRule.id, keyword);
      const snapshot = await computeFocusSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to add keyword",
      });
    }
  },

  removeKeyword: async (keyword) => {
    const nsfwRule = get().blocker?.nsfwRule;
    if (!nsfwRule) return;
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new BlockerService(db);
      await service.removeNsfwKeyword(nsfwRule.id, keyword);
      const snapshot = await computeFocusSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to remove keyword",
      });
    }
  },

  addAppLimit: async (name, packageOrDomain, dailyCapMins) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new BlockerService(db);
      await service.upsertRule({
        rule_type: "APP_LIMIT",
        name,
        package_or_domain: packageOrDomain,
        daily_cap_mins: dailyCapMins,
        is_enabled: true,
      });
      const snapshot = await computeFocusSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to add app limit",
      });
    }
  },

  deleteRule: async (ruleId) => {
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb();
      const service = new BlockerService(db);
      await service.deleteRule(ruleId);
      const snapshot = await computeFocusSnapshot();
      await useSyncStore.getState().hydrateSyncStatus();
      set({ ...snapshot, saving: false });
    } catch (err) {
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to delete rule",
      });
    }
  },
}));

registerPostSyncHook(() => useFocusStore.getState().loadFocus());
