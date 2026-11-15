import {
  type LocalEntityRecord,
  computeFocusElapsedSec,
  getFocusSessionPayload,
} from "@spine/core";
import type { BlockingAlertRecord } from "@spine/types";
import { create } from "zustand";
import {
  endNativeLiveSurface,
  startOrUpdateNativeLiveSurface,
} from "../../modules/spine-live-surface";
import { sanitizeForOsSurface } from "./notifications";

export type LiveSurfaceState =
  | {
      kind: "HARD_BLOCK";
      id: string;
      title: string;
      subtitle: string;
      accent: "#EF4444";
      deepLink: string;
    }
  | {
      kind: "FOCUS";
      id: string;
      title: string;
      subtitle: string;
      isPaused: boolean;
      endsAtMs: number | null;
      remainingSec: number;
      totalSec: number;
      progress: number;
      accent: "#000000";
      deepLink: string;
    }
  | {
      kind: "GYM_REST";
      id: string;
      title: string;
      subtitle: string;
      endsAtMs: number;
      remainingSec: number;
      totalSec: number;
      progress: number;
      accent: "#000000";
      deepLink: string;
    };

export interface GymRestTimerState {
  id: string;
  exerciseName: string;
  endsAtMs: number;
  totalSec: number;
}

/**
 * Strict 3-tier priority selector for OS Live Surfaces (Dynamic Island / OnePlus Live Alerts):
 * 1. Active HARD_BLOCK alert (#EF4444)
 * 2. Active Focus session (RUNNING or PAUSED, #000000)
 * 3. Active Gym Rest countdown (#000000)
 * 4. null (dismisses Live Surface)
 */
export function selectLiveSurfaceState(input: {
  activeHardBlock: BlockingAlertRecord | null;
  activeFocusSession: LocalEntityRecord | null;
  activeGymRest?: GymRestTimerState | null;
  nowMs?: number;
}): LiveSurfaceState | null {
  const nowMs = input.nowMs ?? Date.now();

  if (input.activeHardBlock && input.activeHardBlock.status === "ACTIVE") {
    return {
      kind: "HARD_BLOCK",
      id: input.activeHardBlock.id,
      title: sanitizeForOsSurface("blocking_alert", input.activeHardBlock.title, "Action Gate"),
      subtitle: "Action Gate Active",
      accent: "#EF4444",
      deepLink: "spine://automations",
    };
  }

  if (input.activeFocusSession) {
    const p = getFocusSessionPayload(input.activeFocusSession);
    if (p.status === "RUNNING" || p.status === "PAUSED") {
      const elapsedSec = computeFocusElapsedSec(p, nowMs);
      const totalSec = Math.max(0, p.planned_duration_sec);
      const remainingSec = totalSec > 0 ? Math.max(0, totalSec - elapsedSec) : elapsedSec;
      const isPaused = p.status === "PAUSED";
      const endsAtMs = !isPaused && totalSec > 0 ? nowMs + remainingSec * 1000 : null;
      const progress = totalSec > 0 ? Math.min(1, Math.max(0, elapsedSec / totalSec)) : 0;

      return {
        kind: "FOCUS",
        id: input.activeFocusSession.id,
        title: sanitizeForOsSurface("focus", p.label, "Deep Focus"),
        subtitle: isPaused ? "Paused" : totalSec > 0 ? "Focus Timer" : "Stopwatch",
        isPaused,
        endsAtMs,
        remainingSec,
        totalSec,
        progress,
        accent: "#000000",
        deepLink: "spine://modules/focus",
      };
    }
  }

  if (input.activeGymRest && input.activeGymRest.endsAtMs > nowMs) {
    const totalSec = Math.max(1, input.activeGymRest.totalSec);
    const remainingSec = Math.max(0, Math.ceil((input.activeGymRest.endsAtMs - nowMs) / 1000));
    const elapsedSec = Math.max(0, totalSec - remainingSec);
    return {
      kind: "GYM_REST",
      id: input.activeGymRest.id,
      title: sanitizeForOsSurface("focus", input.activeGymRest.exerciseName, "Gym Rest"),
      subtitle: "Rest Timer",
      endsAtMs: input.activeGymRest.endsAtMs,
      remainingSec,
      totalSec,
      progress: Math.min(1, Math.max(0, elapsedSec / totalSec)),
      accent: "#000000",
      deepLink: "spine://modules/health",
    };
  }

  return null;
}

interface LiveSurfaceStore {
  current: LiveSurfaceState | null;
  gymRest: GymRestTimerState | null;
  startGymRestTimer: (totalSec: number, exerciseName?: string) => Promise<void>;
  clearGymRestTimer: () => Promise<void>;
  syncFromStores: (
    hardBlockOverride?: BlockingAlertRecord | null,
    focusOverride?: LocalEntityRecord | null,
  ) => Promise<void>;
}

export const useLiveSurfaceStore = create<LiveSurfaceStore>((set, get) => ({
  current: null,
  gymRest: null,
  startGymRestTimer: async (totalSec, exerciseName = "Gym Rest") => {
    const clampedSec = Math.max(1, Math.round(totalSec));
    const nowMs = Date.now();
    set({
      gymRest: {
        id: `gym-rest-${nowMs}`,
        exerciseName,
        endsAtMs: nowMs + clampedSec * 1000,
        totalSec: clampedSec,
      },
    });
    await get().syncFromStores();
  },
  clearGymRestTimer: async () => {
    set({ gymRest: null });
    await get().syncFromStores();
  },
  syncFromStores: async (hardBlockOverride, focusOverride) => {
    const [{ useAlertStore }, { useFocusStore }] = await Promise.all([
      import("../state/alert-store"),
      import("../state/focus-store"),
    ]);

    const gymRest = get().gymRest;
    const nowMs = Date.now();
    if (gymRest && gymRest.endsAtMs <= nowMs) {
      set({ gymRest: null });
    }

    const next = selectLiveSurfaceState({
      activeHardBlock:
        hardBlockOverride !== undefined
          ? hardBlockOverride
          : useAlertStore.getState().activeHardBlock,
      activeFocusSession:
        focusOverride !== undefined ? focusOverride : useFocusStore.getState().activeSession,
      activeGymRest: get().gymRest,
      nowMs,
    });

    set({ current: next });

    if (!next) {
      await endNativeLiveSurface();
      return;
    }

    await startOrUpdateNativeLiveSurface({
      kind: next.kind,
      id: next.id,
      title: next.title,
      subtitle: next.subtitle,
      isPaused: next.kind === "FOCUS" ? next.isPaused : false,
      endsAtMs: next.kind === "FOCUS" || next.kind === "GYM_REST" ? next.endsAtMs : null,
      progress: next.kind === "FOCUS" || next.kind === "GYM_REST" ? next.progress : 1,
      accentHex: next.accent,
      deepLink: next.deepLink,
    });
  },
}));
