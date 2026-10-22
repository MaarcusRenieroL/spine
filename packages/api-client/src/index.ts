import type {
  ApiResponse,
  AuthSessionResponse,
  AuthStatusResponse,
  AuthTokens,
  AuthUser,
  BackupCodeVerifyRequest,
  ChangePasswordRequest,
  CreateVaultKeyBundleRequest,
  ForgotPasswordVerifyRequest,
  ForgotPasswordVerifyResponse,
  ListSessionsResponse,
  PasswordConfirmRequest,
  RefreshTokenRequest,
  ResetPasswordRequest,
  SaveVaultKeyBundleRequest,
  SignInEmailRequest,
  SignInResponse,
  SignUpEmailRequest,
  SignUpEmailResponse,
  SyncPullResponse,
  SyncPushRequest,
  SyncPushResponse,
  TotpConfirmRequest,
  TotpVerifyRequest,
  UpdateSettingsRequest,
  UpdateVaultKeyBundleRequest,
  VaultKeyBundleResponse,
} from "@spine/types";

export interface SpineApiClientOptions {
  baseUrl: string;
  getAccessToken?: () => string | null;
  getRefreshToken?: () => string | null;
  onTokensUpdated?: (tokens: AuthTokens | null) => void;
  fetchImpl?: typeof fetch;
}

export class SpineApiClient {
  private readonly baseUrl: string;
  private readonly getAccessToken?: () => string | null;
  private readonly getRefreshToken?: () => string | null;
  private readonly onTokensUpdated?: (tokens: AuthTokens | null) => void;
  private readonly fetchImpl: typeof fetch;
  private refreshPromise: Promise<AuthTokens | null> | null = null;

  constructor(baseUrlOrOptions: string | SpineApiClientOptions, getToken?: () => string | null) {
    if (typeof baseUrlOrOptions === "string") {
      this.baseUrl = baseUrlOrOptions;
      this.getAccessToken = getToken;
      this.fetchImpl = fetch;
    } else {
      this.baseUrl = baseUrlOrOptions.baseUrl;
      this.getAccessToken = baseUrlOrOptions.getAccessToken;
      this.getRefreshToken = baseUrlOrOptions.getRefreshToken;
      this.onTokensUpdated = baseUrlOrOptions.onTokensUpdated;
      this.fetchImpl = baseUrlOrOptions.fetchImpl ?? fetch;
    }
  }

  async request<T>(
    path: string,
    init: RequestInit = {},
    allowRefresh = true,
  ): Promise<ApiResponse<T>> {
    const headers = new Headers(init.headers);
    if (!headers.has("content-type")) {
      headers.set("content-type", "application/json");
    }
    const token = this.getAccessToken?.();
    if (token) headers.set("authorization", `Bearer ${token}`);

    const res = await this.fetchImpl(`${this.baseUrl}${path}`, { ...init, headers });

    if (res.status === 401 && allowRefresh && this.getRefreshToken?.()) {
      const refreshed = await this.tryRefreshSingleFlight();
      if (refreshed) {
        const retryHeaders = new Headers(init.headers);
        if (!retryHeaders.has("content-type")) {
          retryHeaders.set("content-type", "application/json");
        }
        retryHeaders.set("authorization", `Bearer ${refreshed.access_token}`);
        const retryRes = await this.fetchImpl(`${this.baseUrl}${path}`, {
          ...init,
          headers: retryHeaders,
        });
        const retryBody = (await retryRes.json().catch(() => null)) as
          | (T & { error?: string; code?: string })
          | null;
        return retryRes.ok
          ? { ok: true, data: retryBody as T, status: retryRes.status }
          : {
              ok: false,
              error: retryBody?.error ?? `HTTP ${retryRes.status}`,
              code: retryBody?.code,
              status: retryRes.status,
            };
      }
    }

    const body = (await res.json().catch(() => null)) as
      | (T & { error?: string; code?: string })
      | null;
    return res.ok
      ? { ok: true, data: body as T, status: res.status }
      : {
          ok: false,
          error: body?.error ?? `HTTP ${res.status}`,
          code: body?.code,
          status: res.status,
        };
  }

  private async tryRefreshSingleFlight(): Promise<AuthTokens | null> {
    if (!this.refreshPromise) {
      this.refreshPromise = (async () => {
        const refreshToken = this.getRefreshToken?.();
        if (!refreshToken) return null;
        const res = await this.refreshTokens({ refresh_token: refreshToken });
        if (res.ok && res.data) {
          this.onTokensUpdated?.(res.data);
          return res.data;
        }
        this.onTokensUpdated?.(null);
        return null;
      })().finally(() => {
        this.refreshPromise = null;
      });
    }
    return this.refreshPromise;
  }

  health() {
    return this.request<{ status: string; version: string; db_mode?: string; rss_mb?: number }>(
      "/health",
      { method: "GET" },
      false,
    );
  }

  signUpEmail(payload: SignUpEmailRequest) {
    return this.request<SignUpEmailResponse>(
      "/api/v1/auth/sign-up/email",
      { method: "POST", body: JSON.stringify(payload) },
      false,
    );
  }

  signInEmail(payload: SignInEmailRequest) {
    return this.request<SignInResponse>(
      "/api/v1/auth/sign-in/email",
      { method: "POST", body: JSON.stringify(payload) },
      false,
    );
  }

  refreshTokens(payload: RefreshTokenRequest) {
    return this.request<AuthTokens>(
      "/api/v1/auth/refresh",
      { method: "POST", body: JSON.stringify(payload) },
      false,
    );
  }

  signOut() {
    return this.request<{ ok: boolean }>("/api/v1/auth/sign-out", { method: "POST" });
  }

  getAuthStatus() {
    return this.request<AuthStatusResponse>("/api/v1/auth/status", { method: "GET" }, false);
  }

  deleteAccount(payload: PasswordConfirmRequest) {
    return this.request<{ ok: boolean }>("/api/v1/auth/account", {
      method: "DELETE",
      body: JSON.stringify(payload),
    });
  }

  changePassword(payload: ChangePasswordRequest) {
    return this.request<{ ok: boolean }>("/api/v1/auth/change-password", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  listSessions() {
    return this.request<ListSessionsResponse>("/api/v1/auth/sessions", { method: "GET" });
  }

  revokeSession(sessionId: string) {
    return this.request<{ ok: boolean }>(`/api/v1/auth/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    });
  }

  revokeOtherSessions() {
    return this.request<{ ok: boolean }>("/api/v1/auth/sessions/revoke-others", {
      method: "POST",
    });
  }

  getSession() {
    return this.request<AuthSessionResponse>("/api/v1/auth/session", { method: "GET" });
  }

  setupTwoFactor() {
    return this.request<{
      secret: string;
      otpauth_uri: string;
      backup_codes: string[];
    }>("/api/v1/auth/two-factor/setup", {
      method: "POST",
    });
  }

  disableTwoFactor(payload: PasswordConfirmRequest) {
    return this.request<{ two_factor_enabled: boolean }>("/api/v1/auth/two-factor/disable", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  confirmTwoFactor(payload: TotpConfirmRequest) {
    return this.request<{ two_factor_enabled: boolean }>("/api/v1/auth/two-factor/confirm", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  verifyTotp(payload: TotpVerifyRequest) {
    return this.request<AuthSessionResponse & { tokens: AuthTokens }>(
      "/api/v1/auth/two-factor/verify-totp",
      { method: "POST", body: JSON.stringify(payload) },
      false,
    );
  }

  verifyBackupCode(payload: BackupCodeVerifyRequest) {
    return this.request<AuthSessionResponse & { tokens: AuthTokens }>(
      "/api/v1/auth/two-factor/verify-backup-code",
      { method: "POST", body: JSON.stringify(payload) },
      false,
    );
  }

  forgotPasswordVerify(payload: ForgotPasswordVerifyRequest) {
    return this.request<ForgotPasswordVerifyResponse>(
      "/api/v1/auth/forgot-password/verify",
      { method: "POST", body: JSON.stringify(payload) },
      false,
    );
  }

  resetPassword(payload: ResetPasswordRequest) {
    return this.request<{ ok: boolean }>(
      "/api/v1/auth/reset-password",
      { method: "POST", body: JSON.stringify(payload) },
      false,
    );
  }

  updateSettings(payload: UpdateSettingsRequest) {
    return this.request<{ user: AuthUser }>("/api/v1/settings", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  }

  syncPush(payload: SyncPushRequest) {
    return this.request<SyncPushResponse>("/api/v1/sync/push", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  syncPull(params: { after_seq?: number; limit?: number } = {}) {
    const query = new URLSearchParams();
    if (params.after_seq !== undefined) query.set("after_seq", String(params.after_seq));
    if (params.limit !== undefined) query.set("limit", String(params.limit));
    const suffix = query.toString();
    return this.request<SyncPullResponse>(`/api/v1/sync/pull${suffix ? `?${suffix}` : ""}`, {
      method: "GET",
    });
  }

  getVaultKeys() {
    return this.request<VaultKeyBundleResponse>("/api/v1/auth/vault-keys", { method: "GET" });
  }

  createVaultKeys(payload: CreateVaultKeyBundleRequest) {
    return this.request<VaultKeyBundleResponse>("/api/v1/auth/vault-keys", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  }

  updateVaultKeys(payload: UpdateVaultKeyBundleRequest) {
    return this.request<VaultKeyBundleResponse>("/api/v1/auth/vault-keys", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  }

  /** @deprecated Prefer createVaultKeys or updateVaultKeys for explicit intent. */
  saveVaultKeys(payload: SaveVaultKeyBundleRequest) {
    return this.request<VaultKeyBundleResponse>("/api/v1/auth/vault-keys", {
      method: "PUT",
      body: JSON.stringify(payload),
    });
  }
}
