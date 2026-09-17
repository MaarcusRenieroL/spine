import { beforeEach, describe, expect, it, vi } from "vitest";

const localDbMocks = vi.hoisted(() => ({
  getLocalDb: vi.fn(),
  getLocalDbScopeId: vi.fn(),
}));

const authMocks = vi.hoisted(() => ({
  getAuthSessionEpoch: vi.fn(),
  getAuthState: vi.fn(),
}));

const engineMocks = vi.hoisted(() => ({
  syncNow: vi.fn(),
}));

vi.mock("../lib/local-db", () => localDbMocks);

vi.mock("../lib/secure-storage", () => ({
  clearTokens: vi.fn(),
  saveTokens: vi.fn(),
}));

vi.mock("../state/auth-store", () => ({
  getAuthSessionEpoch: authMocks.getAuthSessionEpoch,
  useAuthStore: {
    getState: authMocks.getAuthState,
    setState: vi.fn(),
  },
}));

vi.mock("@spine/api-client", () => ({
  SpineApiClient: class {},
}));

vi.mock("@spine/core", () => ({
  SyncEngine: class {
    syncNow() {
      return engineMocks.syncNow();
    }
  },
}));

import { useSyncStore } from "../state/sync-store";

const scopeId = "a".repeat(64);

function makeDb() {
  return {
    countPendingOutbox: vi.fn(async () => 0),
    countSyncConflicts: vi.fn(async () => 0),
    countDeadLetterOutbox: vi.fn(async () => 0),
    getSyncState: vi.fn(async () => null),
  };
}

describe("sync identity isolation", () => {
  beforeEach(() => {
    localDbMocks.getLocalDb.mockReset();
    localDbMocks.getLocalDb.mockResolvedValue(makeDb());
    localDbMocks.getLocalDbScopeId.mockReset();
    localDbMocks.getLocalDbScopeId.mockReturnValue(scopeId);
    authMocks.getAuthSessionEpoch.mockReset();
    authMocks.getAuthSessionEpoch.mockReturnValue(1);
    authMocks.getAuthState.mockReset();
    authMocks.getAuthState.mockReturnValue({
      serverUrl: "https://spine.example",
      tokens: { access_token: "access", refresh_token: "refresh" },
    });
    engineMocks.syncNow.mockReset();
    useSyncStore.getState().resetSyncState();
  });

  it("does not publish a sync that finishes after the auth session changed", async () => {
    let resolveSync!: (value: { ok: boolean; pulled: number }) => void;
    engineMocks.syncNow.mockReturnValue(
      new Promise<{ ok: boolean; pulled: number }>((resolve) => {
        resolveSync = resolve;
      }),
    );

    const run = useSyncStore.getState().syncNow();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(useSyncStore.getState().status).toBe("syncing");

    authMocks.getAuthSessionEpoch.mockReturnValue(2);
    resolveSync({ ok: true, pulled: 7 });

    await expect(run).resolves.toBe(false);
    expect(useSyncStore.getState().lastSyncedAtMs).toBeNull();
    expect(useSyncStore.getState().pendingCount).toBe(0);
    expect(useSyncStore.getState().status).toBe("idle");
  });
});
