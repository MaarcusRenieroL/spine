import { LocalDatabase, initLocalDatabase } from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { beforeEach, describe, expect, it, vi } from "vitest";

const localDbState = vi.hoisted(() => ({
  scopeId: "unscoped",
  dbs: new Map<string, LocalDatabase>(),
}));

const syncMocks = vi.hoisted(() => ({
  hydrateSyncStatus: vi.fn().mockResolvedValue(undefined),
  syncNow: vi.fn().mockRejectedValue(new Error("Network request failed")),
}));

vi.mock("../../lib/local-db", () => ({
  getLocalDb: async (scopeId: string = localDbState.scopeId) => {
    const db = localDbState.dbs.get(scopeId);
    if (!db) throw new Error(`Missing test DB for scope ${scopeId}`);
    return db;
  },
  getLocalDbScopeId: () => localDbState.scopeId,
}));

vi.mock("../sync-store", () => ({
  registerPostSyncHook: vi.fn(),
  useSyncStore: {
    getState: () => ({
      hydrateSyncStatus: syncMocks.hydrateSyncStatus,
      syncNow: syncMocks.syncNow,
    }),
  },
}));

import { useInboxStore } from "../inbox-store";

async function createMemoryDb(): Promise<LocalDatabase> {
  const executor = new NodeSqliteExecutor(":memory:");
  await initLocalDatabase(executor);
  return new LocalDatabase(executor);
}

describe("Inbox offline persistence & cold-start scope recovery", () => {
  const accountScope = "account-scope-1";

  beforeEach(async () => {
    localDbState.dbs.clear();
    localDbState.dbs.set("unscoped", await createMemoryDb());
    localDbState.dbs.set(accountScope, await createMemoryDb());
    localDbState.scopeId = accountScope;
    syncMocks.hydrateSyncStatus.mockClear();
    syncMocks.syncNow.mockClear();
    useInboxStore.getState().resetInboxState();
  });

  it("persists offline captures in scoped SQLite and recovers them after a cold-start scope transition", async () => {
    const created = await useInboxStore.getState().captureItem({
      raw_text: "Offline captured thought",
    });

    expect(created).not.toBeNull();
    expect(useInboxStore.getState().items).toHaveLength(1);
    expect(useInboxStore.getState().counts.pending).toBe(1);

    const accountDb = localDbState.dbs.get(accountScope)!;
    expect(await accountDb.countPendingOutbox()).toBe(1);

    // Simulate app force-close: in-memory Zustand state resets and scope starts "unscoped".
    useInboxStore.getState().resetInboxState();
    localDbState.scopeId = "unscoped";

    // Simulate an early load while unscoped, followed by auth hydration configuring the account scope.
    const earlyLoad = useInboxStore.getState().loadInbox();
    localDbState.scopeId = accountScope;
    await earlyLoad;
    expect(useInboxStore.getState().items).toHaveLength(0);

    // Once hydration completes and triggers loadInbox() for the configured account scope,
    // the offline-captured item is loaded from the scoped SQLite database.
    await useInboxStore.getState().loadInbox();
    const state = useInboxStore.getState();
    expect(state.items).toHaveLength(1);
    expect(state.items[0]?.raw_text).toBe("Offline captured thought");
    expect(state.counts.pending).toBe(1);
    expect(await accountDb.countPendingOutbox()).toBe(1);
  });
});
