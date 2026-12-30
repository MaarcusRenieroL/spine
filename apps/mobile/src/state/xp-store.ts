import {
  type AwardXpInput,
  type PurchaseUnlockPassInput,
  XpService,
  type XpSummary,
  toDateString,
} from "@spine/core";
import { Vibration } from "react-native";
import { create } from "zustand";
import { syncBlockerToNative } from "../lib/blocker-sync";
import { recordDiagnosticError } from "../lib/diagnostics";
import { getLocalDb } from "../lib/local-db";
import { createScopeGuard, triggerBackgroundSync } from "../lib/store-scope";
import { registerPostSyncHook } from "./sync-store";

export interface XpToast {
  id: string;
  deltaXp: number;
  label: string;
  levelUp?: boolean;
  newLevel?: number;
}

interface XpAccountState {
  scopeId: string | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  summary: XpSummary | null;
  lastToast: XpToast | null;
}

export interface XpState extends XpAccountState {
  loadXp: () => Promise<void>;
  awardXp: (input: AwardXpInput) => Promise<number>;
  purchasePass: (input: PurchaseUnlockPassInput) => Promise<boolean>;
  revokePass: (passId: string) => Promise<void>;
  dismissToast: () => void;
  clearError: () => void;
  resetXpState: () => void;
}

function emptyXpState(scopeId: string | null): XpAccountState {
  return {
    scopeId,
    loading: false,
    saving: false,
    error: null,
    summary: null,
    lastToast: null,
  };
}

const guard = createScopeGuard<XpAccountState>(emptyXpState);

export const useXpStore = create<XpState>((set, get) => ({
  ...emptyXpState(null),

  clearError: () => set({ error: null }),

  dismissToast: () => set({ lastToast: null }),

  resetXpState: () => {
    guard.bumpEpoch();
    set(emptyXpState(null));
  },

  loadXp: async () => {
    const op = guard.capture();
    guard.bind(set, get, op.scopeId);
    set({ loading: true, error: null });
    try {
      const db = await getLocalDb(op.scopeId);
      const summary = await new XpService(db).getSummary(toDateString());
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return;
      }
      set({ summary, loading: false });
      void syncBlockerToNative().catch((err) => recordDiagnosticError("xp.syncBlocker", err));
    } catch (err) {
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return;
      }
      set({
        loading: false,
        error: err instanceof Error ? err.message : "Failed to load XP data",
      });
    }
  },

  awardXp: async (input) => {
    const op = guard.capture();
    guard.bind(set, get, op.scopeId);
    const prevLevel = get().summary?.levelInfo.level ?? 1;
    try {
      const db = await getLocalDb(op.scopeId);
      const service = new XpService(db);
      const result = await service.awardXp(input);
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return 0;
      }
      const summary = await service.getSummary(toDateString());
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return 0;
      }
      if (result.awarded && result.deltaXp > 0) {
        const levelUp = summary.levelInfo.level > prevLevel;
        try {
          Vibration.vibrate(levelUp ? [0, 30, 40, 50] : 15);
        } catch {
          // Ignore on environments without vibration
        }
        set({
          summary,
          lastToast: {
            id: `${Date.now()}-${Math.random()}`,
            deltaXp: result.deltaXp,
            label: input.label,
            levelUp,
            newLevel: summary.levelInfo.level,
          },
        });
        void syncBlockerToNative().catch((err) => recordDiagnosticError("xp.syncBlocker", err));
        triggerBackgroundSync(op.scopeId);
      } else {
        set({ summary });
      }
      return result.deltaXp;
    } catch (err) {
      recordDiagnosticError("xp.award", err);
      return 0;
    }
  },

  purchasePass: async (input) => {
    const op = guard.capture();
    guard.bind(set, get, op.scopeId);
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb(op.scopeId);
      const service = new XpService(db);
      await service.purchaseUnlockPass(input);
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return false;
      }
      const summary = await service.getSummary(toDateString());
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return false;
      }
      set({ summary, saving: false });
      void syncBlockerToNative().catch((err) => recordDiagnosticError("xp.syncBlocker", err));
      triggerBackgroundSync(op.scopeId);
      return true;
    } catch (err) {
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return false;
      }
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to purchase unlock pass",
      });
      return false;
    }
  },

  revokePass: async (passId) => {
    const op = guard.capture();
    guard.bind(set, get, op.scopeId);
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb(op.scopeId);
      const service = new XpService(db);
      await service.revokeUnlockPass(passId);
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return;
      }
      const summary = await service.getSummary(toDateString());
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return;
      }
      set({ summary, saving: false });
      void syncBlockerToNative().catch((err) => recordDiagnosticError("xp.syncBlocker", err));
      triggerBackgroundSync(op.scopeId);
    } catch (err) {
      if (!guard.isCurrent(op)) {
        guard.discardIfStale(op, set, get);
        return;
      }
      set({
        saving: false,
        error: err instanceof Error ? err.message : "Failed to revoke pass",
      });
    }
  },
}));

registerPostSyncHook(() => useXpStore.getState().loadXp());
