import { useSyncStore } from "../state/sync-store";
import { getLocalDbScopeId } from "./local-db";

export interface ScopeOperation {
  scopeId: string;
  epoch: number;
}

export interface ScopeGuard<TState extends { scopeId: string | null }> {
  capture: () => ScopeOperation;
  isCurrent: (operation: ScopeOperation) => boolean;
  bind: (set: (partial: Partial<TState>) => void, get: () => TState, scopeId: string) => void;
  discardIfStale: (
    operation: ScopeOperation,
    set: (partial: Partial<TState>) => void,
    get: () => TState,
  ) => void;
  bumpEpoch: () => void;
}

/**
 * Shared account-scope & async-epoch guard for Zustand stores so account switches
 * and sign-outs immediately drop stale in-flight queries and prevent cross-account leakage.
 */
export function createScopeGuard<TState extends { scopeId: string | null }>(
  emptyState: (scopeId: string | null) => TState,
): ScopeGuard<TState> {
  let scopeEpoch = 0;

  return {
    capture: () => ({ scopeId: getLocalDbScopeId(), epoch: scopeEpoch }),
    isCurrent: (operation) =>
      operation.epoch === scopeEpoch && getLocalDbScopeId() === operation.scopeId,
    bind: (set, get, scopeId) => {
      if (get().scopeId === scopeId) return;
      set(emptyState(scopeId));
    },
    discardIfStale: (operation, set, get) => {
      if (operation.epoch !== scopeEpoch) return;
      const currentScopeId = getLocalDbScopeId();
      if (currentScopeId === operation.scopeId || get().scopeId !== operation.scopeId) return;
      set(emptyState(currentScopeId));
    },
    bumpEpoch: () => {
      scopeEpoch += 1;
    },
  };
}

/**
 * Queues a non-blocking background delta sync for the active account scope.
 */
export function triggerBackgroundSync(scopeId: string): void {
  void useSyncStore
    .getState()
    .hydrateSyncStatus()
    .then(() => {
      if (getLocalDbScopeId() !== scopeId) return;
      return useSyncStore.getState().syncNow();
    })
    .catch(() => {});
}
