import { describe, expect, it, vi } from "vitest";

// The status line reads store state, but the computation itself is pure — mock
// the store's IO dependencies so only computeSyncConfidence runs.
vi.mock("../../lib/local-db", () => ({
  getLocalDb: vi.fn(),
  getLocalDbScopeId: vi.fn(() => "scope"),
}));

vi.mock("../../lib/secure-storage", () => ({
  clearTokens: vi.fn(),
  saveTokens: vi.fn(),
}));

vi.mock("../../state/auth-store", () => ({
  getAuthSessionEpoch: vi.fn(() => 1),
  useAuthStore: { getState: vi.fn(), setState: vi.fn() },
}));

vi.mock("@spine/api-client", () => ({
  SpineApiClient: class {},
}));

vi.mock("@spine/core", () => ({
  SyncEngine: class {
    syncNow() {
      return Promise.resolve({ ok: true, pulled: 0, pushed: 0, conflicts: [], latestSeq: 0 });
    }
  },
}));

import {
  SYNC_STALE_AFTER_MS,
  computeSyncConfidence,
  formatSyncAge,
  formatUnsentCount,
} from "../sync-store";

const NOW = new Date(2026, 11, 9, 22, 0, 0).getTime();
const MIN = 60_000;
const HOUR = 60 * MIN;

function input(overrides: Partial<Parameters<typeof computeSyncConfidence>[0]> = {}) {
  return {
    status: "idle" as const,
    pendingCount: 0,
    lastError: null,
    lastSyncedAtMs: NOW - 4 * MIN,
    nowMs: NOW,
    ...overrides,
  };
}

describe("sync status confidence", () => {
  it("treats a network failure as offline, not as an error", () => {
    const result = computeSyncConfidence(
      input({ lastError: "Network request failed", pendingCount: 3 }),
    );
    expect(result.kind).toBe("offline");
    expect(result.headline).toBe("Offline");
    expect(result.tone).toBe("calm");
    expect(result.canRetry).toBe(true);
    expect(result.unsentCount).toBe(3);
  });

  it("treats a non-network failure as an alerting error", () => {
    const result = computeSyncConfidence(input({ lastError: "Server responded 500" }));
    expect(result.kind).toBe("error");
    expect(result.headline).toBe("Sync failed");
    expect(result.tone).toBe("alert");
    expect(result.canRetry).toBe(true);
  });

  it("reports a recent sync with its age", () => {
    const result = computeSyncConfidence(input());
    expect(result.kind).toBe("synced");
    expect(result.headline).toBe("Up to date");
    expect(result.lastSyncLabel).toBe("Synced 4 min ago");
    expect(result.tone).toBe("calm");
  });

  it("reports a long-ago sync as stale without alarming", () => {
    const result = computeSyncConfidence(input({ lastSyncedAtMs: NOW - 3 * HOUR }));
    expect(result.kind).toBe("stale");
    expect(result.lastSyncLabel).toBe("Synced 3 h ago");
    expect(result.tone).toBe("calm");
    expect(result.canRetry).toBe(true);
  });

  it("reports never-synced installs calmly", () => {
    const result = computeSyncConfidence(input({ lastSyncedAtMs: null }));
    expect(result.kind).toBe("never-synced");
    expect(result.headline).toBe("Never synced");
    expect(result.lastSyncLabel).toBe("Never synced");
    expect(result.tone).toBe("calm");
  });

  it("locks retry while a sync is in flight", () => {
    const result = computeSyncConfidence(input({ status: "syncing" }));
    expect(result.kind).toBe("syncing");
    expect(result.headline).toBe("Syncing...");
    expect(result.canRetry).toBe(false);
  });

  it("always states when the last successful sync happened, even offline", () => {
    const offline = computeSyncConfidence(
      input({ lastError: "Network request failed", pendingCount: 1 }),
    );
    expect(offline.lastSyncLabel).toBe("Synced 4 min ago");
    expect(offline.unsentLabel).toBe("1 change waiting");
  });

  it("flips to stale exactly at the stale threshold", () => {
    const atThreshold = computeSyncConfidence(input({ lastSyncedAtMs: NOW - SYNC_STALE_AFTER_MS }));
    const justBefore = computeSyncConfidence(
      input({ lastSyncedAtMs: NOW - SYNC_STALE_AFTER_MS + 1 }),
    );
    expect(atThreshold.kind).toBe("stale");
    expect(justBefore.kind).toBe("synced");
  });

  it("formats unsent mutation counts", () => {
    expect(formatUnsentCount(0)).toBeNull();
    expect(formatUnsentCount(-2)).toBeNull();
    expect(formatUnsentCount(1)).toBe("1 change waiting");
    expect(formatUnsentCount(3)).toBe("3 changes waiting");
  });

  it("formats sync ages on a human scale", () => {
    expect(formatSyncAge(30_000)).toBe("just now");
    expect(formatSyncAge(4 * MIN)).toBe("4 min ago");
    expect(formatSyncAge(3 * HOUR)).toBe("3 h ago");
    expect(formatSyncAge(26 * HOUR)).toBe("1 d ago");
  });

  it("never shows a negative age for clock drift", () => {
    const result = computeSyncConfidence(input({ lastSyncedAtMs: NOW + 5 * MIN }));
    expect(result.lastSyncLabel).toBe("Synced just now");
  });
});
