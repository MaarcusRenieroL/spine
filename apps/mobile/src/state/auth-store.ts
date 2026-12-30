import { SpineApiClient } from "@spine/api-client";
import type { ActiveSessionItem, AppearanceTheme, AuthTokens, AuthUser } from "@spine/types";
import { create } from "zustand";
import { createAccountScopeId } from "../lib/account-scope";
import { authenticateBiometric, isBiometricAvailable } from "../lib/biometrics";
import { configureLocalDbScope, purgeLocalDbScope } from "../lib/local-db";
import {
  clearAuthUser,
  clearTokens,
  loadAuthUser,
  loadServerUrl,
  loadTokens,
  saveAuthUser,
  saveServerUrl,
  saveTokens,
} from "../lib/secure-storage";
import { isLoopbackUrl, normalizeServerUrl, resolveDefaultServerUrl } from "../lib/server-url";
import { useSyncStore } from "./sync-store";
import { useVaultKeyStore } from "./vault-key-store";

/**
 * Ordered steps of the first-run flow. `null` means onboarding is complete.
 * The router derives its redirect from this value instead of a screen-name
 * union, so the flow cannot drift out of sync with navigation.
 */
export type OnboardingStep = "two_factor" | "recovery_key" | "biometrics" | "rhythm" | "modules";

export interface BackupCodeItem {
  code: string;
  used: boolean;
}

interface AuthOperationContext {
  epoch: number;
  serverUrl: string;
  userId: string | null;
  scopeId: string | null;
}

let authEpoch = 0;

export function getAuthSessionEpoch(): number {
  return authEpoch;
}

function captureAuthOperationContext(state: AppState): AuthOperationContext {
  const userId = state.user?.id ?? null;
  return {
    epoch: authEpoch,
    serverUrl: state.serverUrl,
    userId,
    scopeId: userId ? createAccountScopeId({ serverUrl: state.serverUrl, userId }) : null,
  };
}

function isAuthOperationContextCurrent(context: AuthOperationContext, state: AppState): boolean {
  return (
    context.epoch === authEpoch &&
    context.serverUrl === state.serverUrl &&
    context.userId === (state.user?.id ?? null)
  );
}

function isAuthEpochCurrent(context: AuthOperationContext): boolean {
  return context.epoch === authEpoch;
}

function beginAuthIdentityOperation(getState: () => AppState): AuthOperationContext {
  authEpoch += 1;
  return captureAuthOperationContext(getState());
}

interface AppState {
  hydrating: boolean;
  /** True when a stored session exists but the OS biometric gate has not passed. */
  locked: boolean;
  autoLockSuppressedUntilMs: number;
  onboardingStep: OnboardingStep | null;
  ownerExists: boolean | null;
  sessions: ActiveSessionItem[];
  returnRouteAfterModules: "authenticated" | "settings";
  serverUrl: string;
  serverReachable: boolean;
  loading: boolean;
  apiError: string | null;

  user: AuthUser | null;
  tokens: AuthTokens | null;
  twoFactorTicket: { ticket: string; serverUrl: string; email: string } | null;
  resetTicket: { ticket: string; serverUrl: string; email: string } | null;
  resetEmail: string;

  email: string;
  displayName: string;
  recoveryWords: string[];
  biometricEnabled: boolean;
  twoFactorEnabled: boolean;
  enabledModules: string[];
  appearanceTheme: AppearanceTheme;
  totpSecret: string;
  totpUri: string;
  backupCodes: BackupCodeItem[];

  setReturnRouteAfterModules: (route: "authenticated" | "settings") => void;
  clearError: () => void;
  setServerUrl: (url: string) => void;
  hydrateSession: () => Promise<void>;
  checkConnection: () => Promise<boolean>;

  createAccount: (params: {
    email: string;
    name: string;
    accountPassword: string;
  }) => Promise<boolean>;
  completeTwoFactorSetup: (code: string) => Promise<boolean>;
  skipTwoFactorSetup: () => void;
  startTwoFactorSetup: () => Promise<boolean>;
  confirmTwoFactorInSettings: (code: string) => Promise<boolean>;
  disableTwoFactor: (password: string) => Promise<boolean>;
  finishRecoveryKeyAck: () => void;
  completeBiometricsSetup: (enabled: boolean) => Promise<void>;
  completeRhythmOnboarding: (recommendedModules?: string[]) => void;
  toggleModule: (id: string) => void;
  setEnabledModules: (ids: string[]) => void;
  completeModuleOnboarding: () => Promise<void>;

  signIn: (email: string, password: string) => Promise<boolean>;
  verifyTwoFactor: (mode: "totp" | "backup", code: string) => Promise<boolean>;
  cancelTwoFactor: () => void;
  startPasswordReset: (
    email: string,
    method: "recovery" | "backup",
    credential: string,
  ) => Promise<boolean>;
  completePasswordReset: (newPassword: string) => Promise<boolean>;
  finishPasswordReset: () => void;
  updateSettings: (patch: {
    name?: string;
    biometric_enabled?: boolean;
    enabled_modules?: string[];
    appearance_theme?: AppearanceTheme;
  }) => Promise<boolean>;
  lockApp: () => void;
  suppressAutoLock: (durationMs?: number) => void;
  unlockBiometric: () => Promise<boolean>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<boolean>;
  loadSessions: () => Promise<void>;
  revokeSession: (sessionId: string) => Promise<boolean>;
  revokeOtherSessions: () => Promise<boolean>;
  deleteAccount: (password: string) => Promise<boolean>;
  signOut: () => Promise<void>;
}

async function resetAccountScopedStores(): Promise<void> {
  // Dynamic imports avoid a static auth -> alert/inbox/automation -> sync ->
  // auth initialization cycle while still making every identity transition
  // invalidate all non-Vault account state before the local DB scope changes.
  const [
    { useAlertStore },
    { useInboxStore },
    { useAutomationStore },
    { useFinanceStore },
    { useTasksStore },
    { useHabitsStore },
    { useGoalsStore },
    { useCalendarStore },
    { useFocusStore },
    { useKnowledgeStore },
    { useHealthStore },
    { useCareerCrmStore },
  ] = await Promise.all([
    import("./alert-store"),
    import("./inbox-store"),
    import("./automation-store"),
    import("./finance-store"),
    import("./tasks-store"),
    import("./habits-store"),
    import("./goals-store"),
    import("./calendar-store"),
    import("./focus-store"),
    import("./knowledge-store"),
    import("./health-store"),
    import("./career-crm-store"),
  ]);
  useAlertStore.getState().resetAlertState();
  useInboxStore.getState().resetInboxState();
  useAutomationStore.getState().resetAutomationState();
  useFinanceStore.getState().resetFinanceState();
  useTasksStore.getState().resetTasksState();
  useHabitsStore.getState().resetHabitsState();
  useGoalsStore.getState().resetGoalsState();
  useCalendarStore.getState().resetCalendarState();
  useFocusStore.getState().resetFocusState();
  useKnowledgeStore.getState().resetKnowledgeState();
  useHealthStore.getState().resetHealthState();
  useCareerCrmStore.getState().resetCareerCrmState();
  // A sync run started under the previous identity may still be in flight and
  // will refuse to publish, but its "syncing" status would otherwise block the
  // next identity's first sync.
  useSyncStore.getState().resetSyncState();
}

async function resetVaultForIdentityChange(): Promise<string | null> {
  const failures: unknown[] = [];
  try {
    await useVaultKeyStore.getState().resetVaultState({
      preserveBundleCache: true,
      preserveRecoveryDraft: true,
      preservePreferences: true,
    });
  } catch (error) {
    failures.push(error);
  }
  try {
    await resetAccountScopedStores();
  } catch (error) {
    failures.push(error);
  }
  try {
    await clearAuthUser();
  } catch (error) {
    failures.push(error);
  }
  return failures.length > 0
    ? "Signed in, but some local device security data could not be reset."
    : null;
}

/**
 * Plaintext account recovery material must never survive an identity boundary.
 * The server does not need to retain it in JavaScript after the user confirms
 * that it was saved offline.
 */
const CLEARED_ACCOUNT_SECRETS = {
  recoveryWords: [] as string[],
  backupCodes: [] as BackupCodeItem[],
  totpSecret: "",
  totpUri: "",
  twoFactorTicket: null as { ticket: string; serverUrl: string; email: string } | null,
  resetTicket: null as { ticket: string; serverUrl: string; email: string } | null,
} as const;

function makeClient(
  getState: () => AppState,
  setState: (partial: Partial<AppState>) => void,
  operation: AuthOperationContext = captureAuthOperationContext(getState()),
): SpineApiClient {
  const state = getState();
  let activeAccessToken = state.tokens?.access_token ?? null;
  let activeRefreshToken = state.tokens?.refresh_token ?? null;
  return new SpineApiClient({
    baseUrl: operation.serverUrl.replace(/\/+$/, ""),
    getAccessToken: () => activeAccessToken,
    getRefreshToken: () => activeRefreshToken,
    onTokensUpdated: (tokens) => {
      activeAccessToken = tokens?.access_token ?? null;
      activeRefreshToken = tokens?.refresh_token ?? null;
      if (!isAuthOperationContextCurrent(operation, getState())) return;
      setState({ tokens });
      if (tokens) {
        void saveTokens(tokens);
      } else {
        setState({ user: null, locked: false });
        void clearTokens();
        void resetVaultForIdentityChange();
      }
    },
  });
}

export const useAuthStore = create<AppState>((set, get) => ({
  hydrating: true,
  locked: false,
  autoLockSuppressedUntilMs: 0,
  onboardingStep: null,
  ownerExists: null,
  sessions: [],
  returnRouteAfterModules: "authenticated",
  serverUrl: resolveDefaultServerUrl(),
  serverReachable: false,
  loading: false,
  apiError: null,

  user: null,
  tokens: null,
  twoFactorTicket: null,
  resetTicket: null,
  resetEmail: "",

  email: "",
  displayName: "",
  recoveryWords: [],
  biometricEnabled: true,
  twoFactorEnabled: false,
  enabledModules: ["today", "tasks", "calendar", "habits", "knowledge", "finance"],
  appearanceTheme: "light",
  totpSecret: "",
  totpUri: "",
  backupCodes: [],

  setReturnRouteAfterModules: (returnRouteAfterModules) => set({ returnRouteAfterModules }),
  clearError: () => set({ apiError: null }),
  setServerUrl: (serverUrl) => {
    if (get().user || get().tokens) {
      set({
        apiError: "Sign out before changing servers. Authenticated data is isolated by server.",
      });
      return;
    }
    const normalized = normalizeServerUrl(serverUrl);
    authEpoch += 1;
    set({ serverUrl: normalized, apiError: null });
    void saveServerUrl(normalized);
  },

  hydrateSession: async () => {
    const hydrationEpoch = ++authEpoch;
    const isHydrationCurrent = () => authEpoch === hydrationEpoch;
    set({ hydrating: true });
    try {
      const [savedUrl, savedTokens, savedUser] = await Promise.all([
        loadServerUrl(),
        loadTokens(),
        loadAuthUser(),
      ]);
      if (!isHydrationCurrent()) return;

      const detectedUrl = resolveDefaultServerUrl();
      if (savedUrl && !(isLoopbackUrl(savedUrl) && !isLoopbackUrl(detectedUrl))) {
        set({ serverUrl: savedUrl });
      } else {
        set({ serverUrl: detectedUrl });
      }
      if (savedTokens) {
        set({ tokens: savedTokens });
      }

      // Restore the last identity before attempting the network. If the server
      // is unreachable, the account-scoped local Vault remains available and
      // still requires its Master Password or biometric DEK.
      if (savedTokens && savedUser) {
        configureLocalDbScope({ serverUrl: get().serverUrl, userId: savedUser.id });
        set({
          user: savedUser,
          email: savedUser.email,
          displayName: savedUser.name ?? "Owner",
          twoFactorEnabled: savedUser.two_factor_enabled,
          biometricEnabled: savedUser.biometric_enabled,
          enabledModules: savedUser.enabled_modules,
          appearanceTheme: savedUser.appearance_theme,
          locked: savedUser.biometric_enabled,
          onboardingStep: null,
        });
      }

      const operation = captureAuthOperationContext(get());
      const client = makeClient(get, set, operation);
      try {
        const statusRes = await client.getAuthStatus();
        if (!isHydrationCurrent()) return;
        if (statusRes.ok && statusRes.data) {
          set({
            serverReachable: true,
            ownerExists: statusRes.data.owner_exists,
          });
        }
      } catch {
        if (!isHydrationCurrent()) return;
        set({ serverReachable: false });
      }

      if (savedTokens) {
        try {
          const sessionRes = await client.getSession();
          if (!isHydrationCurrent()) return;
          if (sessionRes.ok && sessionRes.data) {
            const u = sessionRes.data.user;
            configureLocalDbScope({ serverUrl: get().serverUrl, userId: u.id });
            await saveAuthUser(u);
            if (!isHydrationCurrent()) return;
            set({
              user: u,
              email: u.email,
              displayName: u.name ?? "Owner",
              twoFactorEnabled: u.two_factor_enabled,
              biometricEnabled: u.biometric_enabled,
              enabledModules: u.enabled_modules,
              appearanceTheme: u.appearance_theme,
              locked: u.biometric_enabled,
              onboardingStep: null,
            });
            void useSyncStore
              .getState()
              .hydrateSyncStatus()
              .then(() => useSyncStore.getState().syncNow());
            return;
          }

          if (sessionRes.status === 401 || sessionRes.status === 403) {
            await clearTokens();
            await clearAuthUser();
            if (!isHydrationCurrent()) return;
            try {
              await useVaultKeyStore.getState().resetVaultState({
                preserveBundleCache: true,
                preserveRecoveryDraft: true,
                preservePreferences: true,
              });
            } catch {
              // The invalid session is still removed; local cleanup is retried on
              // the next destructive identity transition.
            }
            try {
              await resetAccountScopedStores();
            } catch {
              // Keep the authentication state fail-closed even if an optional
              // in-memory store could not be reset.
            }
            if (!isHydrationCurrent()) return;
            configureLocalDbScope(null);
            useSyncStore.getState().resetSyncState();
            set({ tokens: null, user: null, locked: false });
            return;
          }
        } catch {
          if (!isHydrationCurrent()) return;
          // A transport failure does not invalidate the local session. Keep the
          // cached identity so the scoped Vault can be unlocked offline.
        }

        if (!isHydrationCurrent()) return;
        if (savedUser) {
          void useSyncStore
            .getState()
            .hydrateSyncStatus()
            .then(() => useSyncStore.getState().syncNow());
          return;
        }

        await clearTokens();
        await clearAuthUser();
        if (!isHydrationCurrent()) return;
        set({ tokens: null, user: null, locked: false });
      }
    } finally {
      set({ hydrating: false });
    }
  },

  checkConnection: async () => {
    const serverUrl = get().serverUrl;
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set);
      const res = await client.health();
      if (!res.ok) {
        const detail = res.error && !res.error.startsWith("HTTP") ? ` — ${res.error}` : "";
        set({
          serverReachable: false,
          apiError: `${serverUrl} answered HTTP ${res.status}${detail}`,
        });
        return false;
      }
      if (res.data?.status !== "ok") {
        set({
          serverReachable: false,
          apiError: `${serverUrl}/health did not report status "ok"`,
        });
        return false;
      }

      const statusRes = await client.getAuthStatus();
      set({
        serverReachable: true,
        ownerExists:
          statusRes.ok && statusRes.data ? statusRes.data.owner_exists : get().ownerExists,
      });
      return true;
    } catch (error) {
      set({
        serverReachable: false,
        apiError: `Cannot reach ${serverUrl} — ${
          error instanceof Error ? error.message : String(error)
        }`,
      });
      return false;
    } finally {
      set({ loading: false });
    }
  },

  createAccount: async ({ email, name, accountPassword }) => {
    const operation = beginAuthIdentityOperation(get);
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res = await client.signUpEmail({
        name,
        email,
        password: accountPassword,
      });
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      if (!res.ok || !res.data) {
        set({
          apiError:
            res.code === "OWNER_ALREADY_REGISTERED"
              ? "This server is already claimed by an owner. Please Sign In."
              : (res.error ?? "Sign up failed"),
        });
        return false;
      }

      const data = res.data;
      const vaultResetWarning = await resetVaultForIdentityChange();
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      await saveTokens(data.tokens);
      await saveAuthUser(data.user);
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      configureLocalDbScope({ serverUrl: get().serverUrl, userId: data.user.id });
      set({
        user: data.user,
        tokens: data.tokens,
        ownerExists: true,
        email: data.user.email,
        displayName: data.user.name ?? name,
        biometricEnabled: data.user.biometric_enabled,
        twoFactorEnabled: data.user.two_factor_enabled,
        enabledModules: data.user.enabled_modules,
        appearanceTheme: data.user.appearance_theme,
        recoveryWords: data.recovery_key.split(" "),
        backupCodes: data.backup_codes.map((code) => ({ code, used: false })),
        totpSecret: data.totp_setup.secret,
        totpUri: data.totp_setup.otpauth_uri,
        twoFactorTicket: null as { ticket: string; serverUrl: string; email: string } | null,
        resetTicket: null as { ticket: string; serverUrl: string; email: string } | null,
        onboardingStep: "two_factor",
        apiError: vaultResetWarning,
      });
      void useVaultKeyStore.getState().fetchVaultKeys();
      return true;
    } catch {
      if (isAuthOperationContextCurrent(operation, get())) {
        set({ apiError: "Network error — check server connection" });
      }
      return false;
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  completeTwoFactorSetup: async (code) => {
    const operation = captureAuthOperationContext(get());
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res = await client.confirmTwoFactor({ code });
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      if (!res.ok) {
        set({ apiError: res.error ?? "Invalid 6-digit code" });
        return false;
      }
      const nextUser = get().user ? { ...get().user!, two_factor_enabled: true } : null;
      set({
        twoFactorEnabled: true,
        user: nextUser,
        onboardingStep: "recovery_key",
      });
      if (nextUser) void saveAuthUser(nextUser);
      return true;
    } catch {
      if (isAuthOperationContextCurrent(operation, get())) {
        set({ apiError: "Network error — check server connection" });
      }
      return false;
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  skipTwoFactorSetup: () =>
    set({ twoFactorEnabled: false, apiError: null, onboardingStep: "recovery_key" }),

  startTwoFactorSetup: async () => {
    const operation = captureAuthOperationContext(get());
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res = await client.setupTwoFactor();
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      if (!res.ok || !res.data) {
        set({ apiError: res.error ?? "Could not start 2FA setup" });
        return false;
      }
      set({
        totpSecret: res.data.secret,
        totpUri: res.data.otpauth_uri,
        backupCodes: res.data.backup_codes.map((code) => ({ code, used: false })),
      });
      return true;
    } catch {
      if (isAuthOperationContextCurrent(operation, get())) {
        set({ apiError: "Network error — check server connection" });
      }
      return false;
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  confirmTwoFactorInSettings: async (code) => {
    const operation = captureAuthOperationContext(get());
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res = await client.confirmTwoFactor({ code });
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      if (!res.ok) {
        set({ apiError: res.error ?? "Invalid 6-digit code" });
        return false;
      }
      const nextUser = get().user ? { ...get().user!, two_factor_enabled: true } : null;
      set({
        twoFactorEnabled: true,
        user: nextUser,
      });
      if (nextUser) void saveAuthUser(nextUser);
      return true;
    } catch {
      if (isAuthOperationContextCurrent(operation, get())) {
        set({ apiError: "Network error — check server connection" });
      }
      return false;
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  disableTwoFactor: async (password) => {
    const operation = captureAuthOperationContext(get());
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res = await client.disableTwoFactor({ password });
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      if (!res.ok) {
        set({ apiError: res.error ?? "Could not disable 2FA" });
        return false;
      }
      const nextUser = get().user ? { ...get().user!, two_factor_enabled: false } : null;
      set({
        twoFactorEnabled: false,
        totpSecret: "",
        totpUri: "",
        user: nextUser,
      });
      if (nextUser) void saveAuthUser(nextUser);
      return true;
    } catch {
      if (isAuthOperationContextCurrent(operation, get())) {
        set({ apiError: "Network error — check server connection" });
      }
      return false;
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  finishRecoveryKeyAck: () =>
    set({ apiError: null, onboardingStep: "biometrics", ...CLEARED_ACCOUNT_SECRETS }),

  completeBiometricsSetup: async (enabled) => {
    const ok = await get().updateSettings({ biometric_enabled: enabled });
    if (!ok) return;
    set({ biometricEnabled: enabled, onboardingStep: "rhythm" });
  },

  completeRhythmOnboarding: (recommendedModules) => {
    set((s) => ({
      ...(recommendedModules && recommendedModules.length > 0
        ? { enabledModules: recommendedModules }
        : {}),
      onboardingStep: "modules",
    }));
  },

  toggleModule: (id) =>
    set((s) => {
      const exists = s.enabledModules.includes(id);
      return {
        enabledModules: exists
          ? s.enabledModules.filter((m) => m !== id)
          : [...s.enabledModules, id],
      };
    }),

  setEnabledModules: (enabledModules) => set({ enabledModules }),

  completeModuleOnboarding: async () => {
    const { enabledModules } = get();
    const ok = await get().updateSettings({ enabled_modules: enabledModules });
    if (!ok) return;
    set({ onboardingStep: null });
  },

  signIn: async (email, password) => {
    const operation = beginAuthIdentityOperation(get);
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res = await client.signInEmail({ email, password });
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      if (!res.ok || !res.data) {
        set({ apiError: res.error ?? "Invalid email or password" });
        return false;
      }
      if (res.data.two_factor_required) {
        set({
          email,
          twoFactorTicket: {
            ticket: res.data.two_factor_ticket,
            serverUrl: get().serverUrl,
            email,
          },
          locked: false,
        });
        return true;
      }
      const vaultResetWarning = await resetVaultForIdentityChange();
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      await saveTokens(res.data.tokens);
      await saveAuthUser(res.data.user);
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      configureLocalDbScope({ serverUrl: get().serverUrl, userId: res.data.user.id });
      set({
        user: res.data.user,
        tokens: res.data.tokens,
        ownerExists: true,
        email: res.data.user.email,
        displayName: res.data.user.name ?? "Owner",
        twoFactorEnabled: res.data.user.two_factor_enabled,
        biometricEnabled: res.data.user.biometric_enabled,
        enabledModules: res.data.user.enabled_modules,
        appearanceTheme: res.data.user.appearance_theme,
        locked: false,
        onboardingStep: null,
        apiError: vaultResetWarning,
        ...CLEARED_ACCOUNT_SECRETS,
      });
      void useVaultKeyStore.getState().fetchVaultKeys();
      void useSyncStore
        .getState()
        .hydrateSyncStatus()
        .then(() => useSyncStore.getState().syncNow());
      return true;
    } catch {
      if (isAuthOperationContextCurrent(operation, get())) {
        set({ apiError: "Network error — check server connection" });
      }
      return false;
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  cancelTwoFactor: () => set({ twoFactorTicket: null, apiError: null }),

  verifyTwoFactor: async (mode, code) => {
    const ticketObj = get().twoFactorTicket;
    if (!ticketObj) return false;
    // Verify the ticket belongs to the current server and email
    if (ticketObj.serverUrl !== get().serverUrl) return false;
    const ticket = ticketObj.ticket;
    const operation = beginAuthIdentityOperation(get);
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res =
        mode === "totp"
          ? await client.verifyTotp({ two_factor_ticket: ticket, code })
          : await client.verifyBackupCode({ two_factor_ticket: ticket, code });

      if (!isAuthOperationContextCurrent(operation, get())) return false;
      if (!res.ok || !res.data) {
        set({ apiError: res.error ?? "Verification failed" });
        return false;
      }
      const vaultResetWarning = await resetVaultForIdentityChange();
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      await saveTokens(res.data.tokens);
      await saveAuthUser(res.data.user);
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      configureLocalDbScope({ serverUrl: get().serverUrl, userId: res.data.user.id });
      set({
        user: res.data.user,
        tokens: res.data.tokens,
        ownerExists: true,
        email: res.data.user.email,
        displayName: res.data.user.name ?? "Owner",
        twoFactorEnabled: res.data.user.two_factor_enabled,
        biometricEnabled: res.data.user.biometric_enabled,
        enabledModules: res.data.user.enabled_modules,
        appearanceTheme: res.data.user.appearance_theme,
        locked: false,
        onboardingStep: null,
        apiError: vaultResetWarning,
        ...CLEARED_ACCOUNT_SECRETS,
      });
      void useVaultKeyStore.getState().fetchVaultKeys();
      void useSyncStore
        .getState()
        .hydrateSyncStatus()
        .then(() => useSyncStore.getState().syncNow());
      return true;
    } catch {
      if (isAuthOperationContextCurrent(operation, get())) {
        set({ apiError: "Network error — check server connection" });
      }
      return false;
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  startPasswordReset: async (email, method, credential) => {
    const operation = captureAuthOperationContext(get());
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res = await client.forgotPasswordVerify({ email, method, credential });
      if (!isAuthEpochCurrent(operation)) return false;
      if (!res.ok || !res.data) {
        set({ apiError: res.error ?? "Verification failed" });
        return false;
      }
      set({
        resetEmail: email,
        resetTicket: { ticket: res.data.reset_ticket, serverUrl: get().serverUrl, email },
      });
      return true;
    } catch {
      if (isAuthEpochCurrent(operation)) {
        set({ apiError: "Network error — check server connection" });
      }
      return false;
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  completePasswordReset: async (newPassword) => {
    const ticketObj = get().resetTicket;
    if (!ticketObj) return false;
    // Verify the ticket belongs to the current server and email
    if (ticketObj.serverUrl !== get().serverUrl) return false;
    const ticket = ticketObj.ticket;
    const operation = captureAuthOperationContext(get());
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res = await client.resetPassword({
        reset_ticket: ticket,
        new_password: newPassword,
      });
      if (!isAuthEpochCurrent(operation)) return false;
      if (!res.ok) {
        set({ apiError: res.error ?? "Failed to update password" });
        return false;
      }
      set({ resetTicket: null });
      return true;
    } catch {
      if (isAuthEpochCurrent(operation)) {
        set({ apiError: "Network error — check server connection" });
      }
      return false;
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  finishPasswordReset: () =>
    set({
      resetEmail: "",
      resetTicket: null as { ticket: string; serverUrl: string; email: string } | null,
      apiError: null,
    }),

  updateSettings: async (patch) => {
    const operation = captureAuthOperationContext(get());
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res = await client.updateSettings(patch);
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      if (!res.ok || !res.data) {
        set({ apiError: res.error ?? "Failed to update settings" });
        return false;
      }
      const u = res.data.user;
      await saveAuthUser(u);
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      set({
        user: u,
        displayName: u.name ?? "Owner",
        biometricEnabled: u.biometric_enabled,
        enabledModules: u.enabled_modules,
        appearanceTheme: u.appearance_theme,
      });
      return true;
    } catch {
      if (isAuthOperationContextCurrent(operation, get())) {
        set({ apiError: "Network error — check server connection" });
      }
      return false;
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  suppressAutoLock: (durationMs = 30_000) => {
    set({ autoLockSuppressedUntilMs: Date.now() + durationMs });
  },

  lockApp: () => {
    if (Date.now() < get().autoLockSuppressedUntilMs) return;
    const { user, tokens, biometricEnabled, onboardingStep } = get();
    if (user && tokens && biometricEnabled && onboardingStep === null) {
      set({ locked: true });
    }
  },

  unlockBiometric: async () => {
    set({ loading: true, apiError: null });
    try {
      const res = await authenticateBiometric("Unlock Spine");
      if (!res.ok) {
        if (!res.cancelled) {
          set({ apiError: res.error ?? "Biometric authentication failed" });
        }
        return false;
      }
      set({ locked: false });
      return true;
    } finally {
      set({ loading: false });
    }
  },

  changePassword: async (currentPassword, newPassword) => {
    const operation = captureAuthOperationContext(get());
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res = await client.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      if (!res.ok) {
        set({ apiError: res.error ?? "Failed to update password" });
        return false;
      }
      return true;
    } catch {
      if (isAuthOperationContextCurrent(operation, get())) {
        set({ apiError: "Network error — check server connection" });
      }
      return false;
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  loadSessions: async () => {
    const operation = captureAuthOperationContext(get());
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res = await client.listSessions();
      if (!isAuthOperationContextCurrent(operation, get())) return;
      if (!res.ok || !res.data) {
        set({ apiError: res.error ?? "Failed to load sessions" });
        return;
      }
      set({ sessions: res.data.sessions });
    } catch {
      if (isAuthOperationContextCurrent(operation, get())) {
        set({ apiError: "Network error — check server connection" });
      }
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  revokeSession: async (sessionId) => {
    const target = get().sessions.find((s) => s.id === sessionId);
    const operation = target?.is_current
      ? beginAuthIdentityOperation(get)
      : captureAuthOperationContext(get());
    // Capture the scope/epoch BEFORE any async operations
    const targetScope = operation.scopeId;
    const targetEpoch = operation.epoch;
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res = await client.revokeSession(sessionId);
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      if (!res.ok) {
        set({ apiError: res.error ?? "Failed to revoke session" });
        return false;
      }
      if (target?.is_current) {
        const cleanupFailures: unknown[] = [];
        // Perform cleanup BEFORE checking epoch again, but pass explicit scope/epoch
        try {
          await clearTokens();
          await clearAuthUser();
        } catch (error) {
          cleanupFailures.push(error);
        }
        try {
          await useVaultKeyStore.getState().resetVaultState({
            preserveBundleCache: true,
            preserveRecoveryDraft: true,
            preservePreferences: true,
            scopeId: targetScope, // Explicit scope to prevent race
          });
        } catch (error) {
          cleanupFailures.push(error);
        }
        try {
          await resetAccountScopedStores();
        } catch (error) {
          cleanupFailures.push(error);
        }
        // Now verify the operation is still current
        if (!isAuthEpochCurrent(operation)) return false;
        configureLocalDbScope(null);
        useSyncStore.getState().resetSyncState();
        set({
          user: null,
          tokens: null,
          sessions: [],
          locked: false,
          onboardingStep: null,
          ...CLEARED_ACCOUNT_SECRETS,
          email: "",
          displayName: "",
          twoFactorEnabled: false,
          apiError:
            cleanupFailures.length > 0
              ? "The session was revoked, but some local device security data could not be removed."
              : null,
        });
        return true;
      }
      set((s) => ({ sessions: s.sessions.filter((item) => item.id !== sessionId) }));
      return true;
    } catch {
      if (isAuthOperationContextCurrent(operation, get())) {
        set({ apiError: "Network error — check server connection" });
      }
      return false;
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  revokeOtherSessions: async () => {
    const operation = captureAuthOperationContext(get());
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res = await client.revokeOtherSessions();
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      if (!res.ok) {
        set({ apiError: res.error ?? "Failed to revoke other sessions" });
        return false;
      }
      set((s) => ({ sessions: s.sessions.filter((item) => item.is_current) }));
      return true;
    } catch {
      if (isAuthOperationContextCurrent(operation, get())) {
        set({ apiError: "Network error — check server connection" });
      }
      return false;
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  deleteAccount: async (password) => {
    const operation = beginAuthIdentityOperation(get);
    // Capture scope/epoch BEFORE any async operations
    const targetScope = operation.scopeId;
    const targetEpoch = operation.epoch;
    set({ loading: true, apiError: null });
    try {
      const client = makeClient(get, set, operation);
      const res = await client.deleteAccount({ password });
      if (!isAuthOperationContextCurrent(operation, get())) return false;
      if (!res.ok) {
        set({ apiError: res.error ?? "Failed to delete account" });
        return false;
      }
      // Capture the account scope BEFORE clearing state
      const deletedScope = get().user
        ? { serverUrl: get().serverUrl, userId: get().user?.id ?? "" }
        : null;
      const cleanupFailures: unknown[] = [];
      try {
        await clearTokens();
        await clearAuthUser();
      } catch (error) {
        cleanupFailures.push(error);
      }
      try {
        await useVaultKeyStore.getState().resetVaultState({
          scopeId: targetScope, // Explicit scope to prevent race
        });
      } catch (error) {
        cleanupFailures.push(error);
      }
      try {
        await resetAccountScopedStores();
      } catch (error) {
        cleanupFailures.push(error);
      }
      if (deletedScope) {
        try {
          await purgeLocalDbScope(deletedScope);
        } catch (error) {
          cleanupFailures.push(error);
        }
      }
      // Now verify the operation is still current
      if (!isAuthEpochCurrent(operation)) return false;
      configureLocalDbScope(null);
      useSyncStore.getState().resetSyncState();
      set({
        user: null,
        tokens: null,
        ownerExists: false,
        sessions: [],
        ...CLEARED_ACCOUNT_SECRETS,
        email: "",
        displayName: "",
        twoFactorEnabled: false,
        apiError:
          cleanupFailures.length > 0
            ? "The server account was deleted, but some local Vault data could not be removed. Reinstall Spine or contact support before reusing this device."
            : null,
        locked: false,
        onboardingStep: null,
      });
      return true;
    } catch {
      if (isAuthOperationContextCurrent(operation, get())) {
        set({ apiError: "Network error — check server connection" });
      }
      return false;
    } finally {
      if (isAuthEpochCurrent(operation)) set({ loading: false });
    }
  },

  signOut: async () => {
    const operation = beginAuthIdentityOperation(get);
    // Capture scope/epoch BEFORE any async operations
    const targetScope = operation.scopeId;
    const targetEpoch = operation.epoch;
    try {
      const client = makeClient(get, set, operation);
      await client.signOut();
    } catch {
      // Ignore network errors on sign out
    }
    if (!isAuthEpochCurrent(operation)) return;
    const cleanupFailures: unknown[] = [];
    try {
      await clearTokens();
      await clearAuthUser();
    } catch (error) {
      cleanupFailures.push(error);
    }
    try {
      await useVaultKeyStore.getState().resetVaultState({
        preserveBundleCache: true,
        preserveRecoveryDraft: true,
        preservePreferences: true,
        scopeId: targetScope, // Explicit scope to prevent race
      });
    } catch (error) {
      cleanupFailures.push(error);
    }
    try {
      await resetAccountScopedStores();
    } catch (error) {
      cleanupFailures.push(error);
    }
    // Verify the operation is still current
    if (!isAuthEpochCurrent(operation)) return;
    configureLocalDbScope(null);
    useSyncStore.getState().resetSyncState();
    set({
      user: null,
      tokens: null,
      sessions: [],
      ...CLEARED_ACCOUNT_SECRETS,
      email: "",
      displayName: "",
      twoFactorEnabled: false,
      apiError:
        cleanupFailures.length > 0
          ? "Signed out, but some local device security data could not be removed."
          : null,
      locked: false,
      onboardingStep: null,
    });
  },
}));
