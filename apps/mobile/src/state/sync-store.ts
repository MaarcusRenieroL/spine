import { SpineApiClient } from "@spine/api-client";
import { type SyncConflictResolution, type SyncConflictRow, SyncEngine } from "@spine/core";
import { create } from "zustand";
import { getLocalDb, getLocalDbScopeId } from "../lib/local-db";
import { clearTokens, saveTokens } from "../lib/secure-storage";
import { getAuthSessionEpoch, useAuthStore } from "./auth-store";

export type SyncStatus = "idle" | "syncing" | "error";

/** A successful sync older than this counts as stale, not broken. */
export const SYNC_STALE_AFTER_MS = 60 * 60 * 1000;

export type SyncConfidenceKind =
  | "syncing"
  | "offline"
  | "error"
  | "synced"
  | "stale"
  | "never-synced";

export type SyncConfidenceTone = "calm" | "alert";

export interface SyncConfidence {
  kind: SyncConfidenceKind;
  /** Short state label: "Syncing...", "Offline", "Sync failed", "Up to date". */
  headline: string;
  /** How long ago the last successful sync was: "Synced 4 min ago" / "Never synced". */
  lastSyncLabel: string;
  /** Queued local mutations: "2 changes waiting" / null when nothing is queued. */
  unsentLabel: string | null;
  unsentCount: number;
  tone: SyncConfidenceTone;
  canRetry: boolean;
}

export interface SyncConfidenceInput {
  status: SyncStatus;
  pendingCount: number;
  lastError: string | null;
  lastSyncedAtMs: number | null;
  nowMs: number;
  staleAfterMs?: number;
}

/**
 * Fetch-level failures ("Network request failed") mean the device is offline.
 * Offline is the normal state for an offline-first app, so it is reported as
 * its own calm state rather than as a sync error.
 */
const NETWORK_FAILURE_PATTERN =
  /network request failed|failed to fetch|network error|networkerror|offline|unreachable|load failed|connection refused|econnrefused|getaddrinfo|enotfound/i;

/** "just now" / "4 min ago" / "3 h ago" / "2 d ago" — human scale, never scary. */
export function formatSyncAge(ageMs: number): string {
  const mins = Math.floor(ageMs / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

/** "1 change waiting" / "3 changes waiting" / null when the queue is empty. */
export function formatUnsentCount(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count === 1 ? "1 change waiting" : `${count} changes waiting`;
}

/**
 * Pure view model behind the Today sync status line. It always states whether
 * the device is offline (expected and fine) or errored (needs attention), when
 * the last successful sync happened, and how many mutations are queued locally.
 */
export function computeSyncConfidence(input: SyncConfidenceInput): SyncConfidence {
  const staleAfterMs = input.staleAfterMs ?? SYNC_STALE_AFTER_MS;
  const unsentCount = Math.max(0, input.pendingCount);
  const unsentLabel = formatUnsentCount(unsentCount);
  const ageMs =
    input.lastSyncedAtMs === null ? null : Math.max(0, input.nowMs - input.lastSyncedAtMs);
  const lastSyncLabel =
    ageMs === null
      ? "Never synced"
      : ageMs < 60_000
        ? "Synced just now"
        : `Synced ${formatSyncAge(ageMs)}`;

  if (input.status === "syncing") {
    return {
      kind: "syncing",
      headline: "Syncing...",
      lastSyncLabel,
      unsentLabel,
      unsentCount,
      tone: "calm",
      canRetry: false,
    };
  }

  if (input.lastError) {
    return NETWORK_FAILURE_PATTERN.test(input.lastError)
      ? {
          kind: "offline",
          headline: "Offline",
          lastSyncLabel,
          unsentLabel,
          unsentCount,
          tone: "calm",
          canRetry: true,
        }
      : {
          kind: "error",
          headline: "Sync failed",
          lastSyncLabel,
          unsentLabel,
          unsentCount,
          tone: "alert",
          canRetry: true,
        };
  }

  if (input.lastSyncedAtMs === null) {
    return {
      kind: "never-synced",
      headline: "Never synced",
      lastSyncLabel,
      unsentLabel,
      unsentCount,
      tone: "calm",
      canRetry: true,
    };
  }

  const isStale = input.nowMs - input.lastSyncedAtMs >= staleAfterMs;
  return {
    kind: isStale ? "stale" : "synced",
    headline: isStale ? "Synced" : "Up to date",
    lastSyncLabel,
    unsentLabel,
    unsentCount,
    tone: "calm",
    canRetry: true,
  };
}

type PostSyncHook = () => Promise<void> | void;
const postSyncHooks = new Set<PostSyncHook>();
let syncRunSequence = 0;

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
  conflicts: SyncConflictRow[];
  conflictsLoading: boolean;
  lastSyncedAtMs: number | null;
  lastError: string | null;
  hydrateSyncStatus: () => Promise<void>;
  loadConflicts: () => Promise<void>;
  resolveConflict: (conflictId: string, strategy: SyncConflictResolution) => Promise<boolean>;
  syncNow: () => Promise<boolean>;
  resetSyncState: () => void;
}

export const useSyncStore = create<SyncState>((set, get) => ({
  status: "idle",
  pendingCount: 0,
  conflictCount: 0,
  deadLetterCount: 0,
  conflicts: [],
  conflictsLoading: false,
  lastSyncedAtMs: null,
  lastError: null,

  hydrateSyncStatus: async () => {
    const scopeId = getLocalDbScopeId();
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
      if (getLocalDbScopeId() !== scopeId) return;
      set({
        pendingCount,
        conflictCount,
        deadLetterCount,
        lastSyncedAtMs: lastSyncRaw ? Number(lastSyncRaw) : null,
        lastError: lastErrorRaw || null,
        status: lastErrorRaw ? "error" : "idle",
      });
    } catch (err) {
      if (getLocalDbScopeId() !== scopeId) return;
      set({
        lastError: err instanceof Error ? err.message : "Failed to read local sync status",
      });
    }
  },

  loadConflicts: async () => {
    const scopeId = getLocalDbScopeId();
    const authEpoch = getAuthSessionEpoch();
    set({ conflictsLoading: true });
    try {
      const db = await getLocalDb();
      const [conflicts, conflictCount] = await Promise.all([
        db.listSyncConflicts({ limit: 100 }),
        db.countSyncConflicts(),
      ]);
      if (getLocalDbScopeId() !== scopeId || getAuthSessionEpoch() !== authEpoch) return;
      set({ conflicts, conflictCount, conflictsLoading: false });
    } catch (err) {
      if (getLocalDbScopeId() !== scopeId || getAuthSessionEpoch() !== authEpoch) return;
      set({
        conflictsLoading: false,
        lastError: err instanceof Error ? err.message : "Failed to load sync conflicts",
      });
    }
  },

  resolveConflict: async (conflictId, strategy) => {
    const scopeId = getLocalDbScopeId();
    const authEpoch = getAuthSessionEpoch();
    try {
      const db = await getLocalDb();
      const resolved = await db.resolveSyncConflictWithStrategy(conflictId, strategy);
      if (getLocalDbScopeId() !== scopeId || getAuthSessionEpoch() !== authEpoch) return false;
      if (!resolved) {
        set({ lastError: "This conflict was already resolved." });
        return false;
      }
      const [conflicts, conflictCount] = await Promise.all([
        db.listSyncConflicts({ limit: 100 }),
        db.countSyncConflicts(),
      ]);
      if (getLocalDbScopeId() !== scopeId || getAuthSessionEpoch() !== authEpoch) return false;
      set({ conflicts, conflictCount, lastError: null });
      for (const hook of postSyncHooks) {
        void Promise.resolve(hook()).catch(() => {});
      }
      void get().syncNow();
      return true;
    } catch (err) {
      if (getLocalDbScopeId() !== scopeId || getAuthSessionEpoch() !== authEpoch) return false;
      set({ lastError: err instanceof Error ? err.message : "Failed to resolve sync conflict" });
      return false;
    }
  },

  syncNow: async () => {
    if (get().status === "syncing") return true;
    const auth = useAuthStore.getState();
    if (!auth.tokens?.access_token) return false;

    const scopeId = getLocalDbScopeId();
    const authEpoch = getAuthSessionEpoch();
    const runId = ++syncRunSequence;
    // An auth identity transition (even to the same account) must invalidate
    // this run: its tokens, post-sync hooks, and status updates belong to the
    // previous session.
    const isCurrentRun = () =>
      getLocalDbScopeId() === scopeId && getAuthSessionEpoch() === authEpoch;
    const abandonStaleRun = () => {
      // Only clear "syncing" if no newer run has taken ownership. The status
      // must not stay stuck when the stale run is the last one to finish.
      if (runId === syncRunSequence && get().status === "syncing") {
        set({ status: "idle" });
      }
      return false;
    };
    const capturedAccessToken = auth.tokens.access_token;
    const capturedRefreshToken = auth.tokens.refresh_token;
    const capturedServerUrl = auth.serverUrl;
    let activeAccessToken: string | null = capturedAccessToken;
    let activeRefreshToken: string | null = capturedRefreshToken;

    set({ status: "syncing", lastError: null });
    try {
      const db = await getLocalDb();
      const client = new SpineApiClient({
        baseUrl: capturedServerUrl.replace(/\/+$/, ""),
        // Bind this sync run to the account that started it. Reading tokens
        // dynamically would let an in-flight sync for account A authenticate
        // as account B after a sign-in or sign-out.
        getAccessToken: () => activeAccessToken,
        getRefreshToken: () => activeRefreshToken,
        onTokensUpdated: (tokens) => {
          activeAccessToken = tokens?.access_token ?? null;
          activeRefreshToken = tokens?.refresh_token ?? null;
          if (!isCurrentRun()) return;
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
      if (!isCurrentRun()) return abandonStaleRun();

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
      if (!isCurrentRun()) return abandonStaleRun();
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
      conflicts: [],
      conflictsLoading: false,
      lastSyncedAtMs: null,
      lastError: null,
    });
  },
}));
