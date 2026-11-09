import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const vaultMocks = vi.hoisted(() => ({
  fetchVaultKeys: vi.fn(),
  resetVaultState: vi.fn(),
}));

const localDbMocks = vi.hoisted(() => ({
  configureLocalDbScope: vi.fn(),
  purgeLocalDbScope: vi.fn(),
}));

const syncMocks = vi.hoisted(() => ({
  hydrateSyncStatus: vi.fn(),
  resetSyncState: vi.fn(),
  syncNow: vi.fn(),
}));

const storageMocks = vi.hoisted(() => ({
  clearAuthUser: vi.fn(),
  clearTokens: vi.fn(),
  loadAuthUser: vi.fn(),
  loadServerUrl: vi.fn(),
  loadTokens: vi.fn(),
  saveAuthUser: vi.fn(),
  saveServerUrl: vi.fn(),
  saveTokens: vi.fn(),
}));

vi.mock("expo-constants", () => ({
  default: { expoConfig: null, expoGoConfig: null },
}));

vi.mock("../lib/biometrics", () => ({
  authenticateBiometric: vi.fn(),
  isBiometricAvailable: vi.fn(),
}));

vi.mock("../lib/local-db", () => localDbMocks);

vi.mock("../lib/secure-storage", () => storageMocks);

vi.mock("../state/sync-store", () => ({
  useSyncStore: {
    getState: () => ({
      hydrateSyncStatus: syncMocks.hydrateSyncStatus,
      resetSyncState: syncMocks.resetSyncState,
      syncNow: syncMocks.syncNow,
    }),
  },
}));

vi.mock("../state/vault-key-store", () => ({
  useVaultKeyStore: {
    getState: () => ({
      fetchVaultKeys: vaultMocks.fetchVaultKeys,
      resetVaultState: vaultMocks.resetVaultState,
    }),
  },
}));

import { useAuthStore } from "../state/auth-store";

const user = {
  id: "user-new",
  email: "new@example.com",
  name: "New Owner",
  two_factor_enabled: false,
  biometric_enabled: false,
  enabled_modules: ["vault"],
  appearance_theme: "light" as const,
  created_at_ms: 1,
  updated_at_ms: 1,
};

const tokens = {
  access_token: "access",
  refresh_token: "refresh",
  token_type: "Bearer" as const,
  expires_in_secs: 3600,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("authentication account isolation", { timeout: 30_000 }, () => {
  beforeEach(() => {
    vaultMocks.fetchVaultKeys.mockReset();
    vaultMocks.resetVaultState.mockReset();
    vaultMocks.resetVaultState.mockResolvedValue(undefined);
    localDbMocks.configureLocalDbScope.mockReset();
    localDbMocks.purgeLocalDbScope.mockReset();
    syncMocks.hydrateSyncStatus.mockReset();
    syncMocks.hydrateSyncStatus.mockResolvedValue(undefined);
    syncMocks.resetSyncState.mockReset();
    syncMocks.syncNow.mockReset();
    syncMocks.syncNow.mockResolvedValue(true);
    for (const mock of Object.values(storageMocks)) mock.mockReset();
    storageMocks.loadServerUrl.mockResolvedValue("https://new.example");
    storageMocks.loadTokens.mockResolvedValue(null);
    storageMocks.loadAuthUser.mockResolvedValue(null);

    useAuthStore.setState({
      hydrating: false,
      locked: false,
      onboardingStep: null,
      serverUrl: "https://new.example",
      serverReachable: true,
      loading: false,
      apiError: null,
      user: null,
      tokens: null,
      sessions: [],
      email: "",
      displayName: "",
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("does not allow an authenticated session to switch servers", () => {
    useAuthStore.setState({ user: { ...user, id: "user-old" }, tokens });

    useAuthStore.getState().setServerUrl("https://other.example");

    expect(useAuthStore.getState().serverUrl).toBe("https://new.example");
    expect(localDbMocks.configureLocalDbScope).not.toHaveBeenCalled();
    expect(useAuthStore.getState().apiError).toContain("Sign out before changing servers");
  });

  it("restores the scoped local session when the server is unreachable", async () => {
    storageMocks.loadTokens.mockResolvedValue(tokens);
    storageMocks.loadAuthUser.mockResolvedValue(user);
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await useAuthStore.getState().hydrateSession();

    expect(localDbMocks.configureLocalDbScope).toHaveBeenCalledWith({
      serverUrl: "https://new.example",
      userId: user.id,
    });
    expect(useAuthStore.getState().user?.id).toBe(user.id);
    expect(useAuthStore.getState().tokens).toEqual(tokens);
    expect(useAuthStore.getState().serverReachable).toBe(false);
    expect(storageMocks.clearAuthUser).not.toHaveBeenCalled();
  });

  it("resets the previous Vault scope before signing in as another account", async () => {
    useAuthStore.setState({ user: { ...user, id: "user-old" }, tokens });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        jsonResponse({
          two_factor_required: false,
          user,
          session: {
            id: "session-new",
            user_id: user.id,
            family_id: "family-new",
            expires_at_ms: 2,
            created_at_ms: 1,
          },
          tokens,
        }),
      ),
    );

    await expect(useAuthStore.getState().signIn(user.email, "AccountPassword#1")).resolves.toBe(
      true,
    );

    expect(vaultMocks.resetVaultState).toHaveBeenCalledWith({
      preserveBundleCache: true,
      preserveRecoveryDraft: true,
      preservePreferences: true,
    });
    expect(localDbMocks.configureLocalDbScope).toHaveBeenCalledWith({
      serverUrl: "https://new.example",
      userId: user.id,
    });
    expect(vaultMocks.fetchVaultKeys).toHaveBeenCalled();
    expect(useAuthStore.getState().user?.id).toBe(user.id);
  });

  it("locks and disconnects local Vault state when the current session is revoked", async () => {
    useAuthStore.setState({
      user: { ...user, id: "user-old" },
      tokens,
      sessions: [
        {
          id: "session-current",
          user_id: user.id,
          family_id: "family-old",
          created_at_ms: 1,
          expires_at_ms: 2,
          is_current: true,
        },
      ],
    });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ ok: true })));

    await expect(useAuthStore.getState().revokeSession("session-current")).resolves.toBe(true);

    expect(vaultMocks.resetVaultState).toHaveBeenCalled();
    expect(localDbMocks.configureLocalDbScope).toHaveBeenCalledWith(null);
    expect(syncMocks.resetSyncState).toHaveBeenCalled();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().tokens).toBeNull();
  });

  it("ignores a stale settings response after another identity signs in", async () => {
    useAuthStore.setState({ user: { ...user, id: "user-old", name: "Old Owner" }, tokens });
    let resolveSettings!: (response: Response) => void;
    const settingsResponse = new Promise<Response>((resolve) => {
      resolveSettings = resolve;
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.endsWith("/api/v1/settings")) return settingsResponse;
        return jsonResponse({
          two_factor_required: false,
          user,
          session: {
            id: "session-new",
            user_id: user.id,
            family_id: "family-new",
            expires_at_ms: 2,
            created_at_ms: 1,
          },
          tokens,
        });
      }),
    );

    const staleSettings = useAuthStore.getState().updateSettings({ name: "Stale Name" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    await expect(useAuthStore.getState().signIn(user.email, "AccountPassword#1")).resolves.toBe(
      true,
    );
    resolveSettings(jsonResponse({ user: { ...user, id: "user-old", name: "Stale Name" } }));

    await expect(staleSettings).resolves.toBe(false);
    expect(useAuthStore.getState().user?.id).toBe(user.id);
    expect(useAuthStore.getState().displayName).toBe("New Owner");
    expect(storageMocks.saveAuthUser).not.toHaveBeenCalledWith(
      expect.objectContaining({ id: "user-old", name: "Stale Name" }),
    );
  });
});
