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
    };

/**
 * Strict 2-tier priority selector for OS Live Surfaces (Dynamic Island / OnePlus Live Alerts):
 * 1. Active HARD_BLOCK alert (#EF4444)
 * 2. Active Focus session (RUNNING or PAUSED, #000000)
 * 3. null (dismisses Live Surface)
 */
export function selectLiveSurfaceState(input: {
  activeHardBlock: BlockingAlertRecord | null;
  activeFocusSession: LocalEntityRecord | null;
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
      deepLink: "spine://alert",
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
        deepLink: "spine://focus",
      };
    }
  }

  return null;
}

interface LiveSurfaceStore {
  current: LiveSurfaceState | null;
  syncFromStores: (
    hardBlockOverride?: BlockingAlertRecord | null,
    focusOverride?: LocalEntityRecord | null,
  ) => Promise<void>;
}

export const useLiveSurfaceStore = create<LiveSurfaceStore>((set) => ({
  current: null,
  syncFromStores: async (hardBlockOverride, focusOverride) => {
    const [{ useAlertStore }, { useFocusStore }] = await Promise.all([
      import("../state/alert-store"),
      import("../state/focus-store"),
    ]);

    const next = selectLiveSurfaceState({
      activeHardBlock:
        hardBlockOverride !== undefined
          ? hardBlockOverride
          : useAlertStore.getState().activeHardBlock,
      activeFocusSession:
        focusOverride !== undefined ? focusOverride : useFocusStore.getState().activeSession,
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
      endsAtMs: next.kind === "FOCUS" ? next.endsAtMs : null,
      progress: next.kind === "FOCUS" ? next.progress : 1,
      accentHex: next.accent,
      deepLink: next.deepLink,
    });
  },
}));
