import { SpineApiClient } from "@spine/api-client";
import { SyncEngine } from "@spine/core";
import { create } from "zustand";
import { getLocalDb } from "../lib/local-db";
import { clearTokens, saveTokens } from "../lib/secure-storage";
import { useAuthStore } from "./auth-store";

export type SyncStatus = "idle" | "syncing" | "error";

type PostSyncHook = () => Promise<void> | void;
const postSyncHooks = new Set<PostSyncHook>();

export function registerPostSyncHook(hook: PostSyncHook): () => void {
  postSyncHooks.add(hook);
  return () => {
    postSyncHooks.delete(hook);
  };
}

interface SyncState {
  status: SyncStatus;
  pendingCount: number;
  conflictCount: number;
  deadLetterCount: number;
  lastSyncedAtMs: number | null;
  lastError: string | null;
  hydrateSyncStatus: () => Promise<void>;
  syncNow: () => Promise<boolean>;
  resetSyncState: () => void;
}

export const useSyncStore = create<SyncState>((set, get) => ({
  status: "idle",
  pendingCount: 0,
  conflictCount: 0,
  deadLetterCount: 0,
  lastSyncedAtMs: null,
  lastError: null,

  hydrateSyncStatus: async () => {
    try {
      const db = await getLocalDb();
      const [pendingCount, conflictCount, deadLetterCount, lastSyncRaw, lastErrorRaw] =
        await Promise.all([
          db.countPendingOutbox(),
          db.countSyncConflicts(),
          db.countDeadLetterOutbox(),
          db.getSyncState("last_sync_at_ms"),
          db.getSyncState("last_sync_error"),
        ]);
      set({
        pendingCount,
        conflictCount,
        deadLetterCount,
        lastSyncedAtMs: lastSyncRaw ? Number(lastSyncRaw) : null,
        lastError: lastErrorRaw || null,
        status: lastErrorRaw ? "error" : "idle",
      });
    } catch {
      // Non-fatal during startup
    }
  },

  syncNow: async () => {
    if (get().status === "syncing") return true;
    const auth = useAuthStore.getState();
    if (!auth.tokens?.access_token) return false;

    set({ status: "syncing", lastError: null });
    try {
      const db = await getLocalDb();
      const client = new SpineApiClient({
        baseUrl: auth.serverUrl.replace(/\/+$/, ""),
        getAccessToken: () => useAuthStore.getState().tokens?.access_token ?? null,
        getRefreshToken: () => useAuthStore.getState().tokens?.refresh_token ?? null,
        onTokensUpdated: (tokens) => {
          useAuthStore.setState({ tokens });
          if (tokens) {
            void saveTokens(tokens);
          } else {
            void clearTokens();
          }
        },
      });

      const engine = new SyncEngine({ db, transport: client });
      const res = await engine.syncNow();
      const [pendingCount, conflictCount, deadLetterCount] = await Promise.all([
        db.countPendingOutbox(),
        db.countSyncConflicts(),
        db.countDeadLetterOutbox(),
      ]);
      const lastSyncRaw = await db.getSyncState("last_sync_at_ms");

      set({
        status: res.ok ? "idle" : "error",
        pendingCount,
        conflictCount,
        deadLetterCount,
        lastSyncedAtMs: lastSyncRaw ? Number(lastSyncRaw) : get().lastSyncedAtMs,
        lastError: res.ok ? null : (res.error ?? "Sync failed"),
      });
      if (res.ok && res.pulled > 0) {
        for (const hook of postSyncHooks) {
          void Promise.resolve(hook()).catch(() => {});
        }
      }
      return res.ok;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Sync failed";
      set({ status: "error", lastError: msg });
      return false;
    }
  },

  resetSyncState: () => {
    set({
      status: "idle",
      pendingCount: 0,
      conflictCount: 0,
      deadLetterCount: 0,
      lastSyncedAtMs: null,
      lastError: null,
    });
  },
}));
