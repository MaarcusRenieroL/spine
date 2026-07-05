import { createStore } from "zustand/vanilla";

export interface SpineSessionState {
  isAuthenticated: boolean;
  isVaultUnlocked: boolean;
  pendingOutboxCount: number;
  setPendingOutboxCount: (count: number) => void;
  setVaultUnlocked: (unlocked: boolean) => void;
}

export const createSpineSessionStore = () =>
  createStore<SpineSessionState>((set) => ({
    isAuthenticated: false,
    isVaultUnlocked: false,
    pendingOutboxCount: 0,
    setPendingOutboxCount: (pendingOutboxCount) => set({ pendingOutboxCount }),
    setVaultUnlocked: (isVaultUnlocked) => set({ isVaultUnlocked }),
  }));
