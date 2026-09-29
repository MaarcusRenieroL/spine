import { ARGON2ID_TEST_PARAMS, generateTotpCode } from "@spine/crypto";
import { SqliteServerDbAdapter, openSqliteDb, runSqliteMigrations } from "@spine/db";
import { describe, expect, it } from "vitest";
import { loadServerConfig } from "../config.js";
import { createApp } from "../index.js";

function setupTestServer(rateLimitMax?: number) {
  const sqlite = openSqliteDb(":memory:");
  runSqliteMigrations(sqlite);
  const db = new SqliteServerDbAdapter(sqlite);
  const config = loadServerConfig({
    argon2Params: ARGON2ID_TEST_PARAMS,
    backupCodeParams: ARGON2ID_TEST_PARAMS,
    jwtSecret: "test_jwt_secret_at_least_32_characters_long",
    passwordPepper: "test-pepper",
    rateLimitMax,
  });
  const app = createApp({ db, config });
  return { app, sqlite };
}

describe("Auth, Forgot/Reset Password & Settings E2E", () => {
  it("supports sign-up, single-owner lock, 2FA, forgot/reset password, and settings updates", async () => {
    const { app } = setupTestServer();

    const preStatus = await app.request("/api/v1/auth/status");
    expect(preStatus.status).toBe(200);
    expect(await preStatus.json()).toEqual({ owner_exists: false });

    // 1. Owner sign-up
    const signUpRes = await app.request("/api/v1/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Maarcus",
        email: "owner@spine.local",
        password: "AccountPassword#1",
      }),
    });
    expect(signUpRes.status).toBe(201);
    const signUp = (await signUpRes.json()) as {
      user: { id: string; email: string };
      tokens: { access_token: string; refresh_token: string };
      recovery_key: string;
      backup_codes: string[];
      totp_setup: { secret: string };
    };
    expect(signUp.recovery_key.split(" ")).toHaveLength(24);
    expect(signUp.backup_codes).toHaveLength(8);

    // 2. Second sign-up rejected (single-owner lock)
    const secondRes = await app.request("/api/v1/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Other",
        email: "other@spine.local",
        password: "AccountPassword#2",
      }),
    });
    expect(secondRes.status).toBe(403);

    // 3. Confirm TOTP 2FA
    const confirm2fa = await app.request("/api/v1/auth/two-factor/confirm", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${signUp.tokens.access_token}`,
      },
      body: JSON.stringify({ code: generateTotpCode(signUp.totp_setup.secret) }),
    });
    expect(confirm2fa.status).toBe(200);

    // 4. Update Settings (PATCH /api/v1/settings)
    const settingsRes = await app.request("/api/v1/settings", {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${signUp.tokens.access_token}`,
      },
      body: JSON.stringify({
        name: "Maarcus R",
        biometric_enabled: false,
        enabled_modules: ["today", "tasks", "finance"],
        appearance_theme: "dark",
      }),
    });
    expect(settingsRes.status).toBe(200);
    const settingsJson = (await settingsRes.json()) as {
      user: { name: string; biometric_enabled: boolean; appearance_theme: string };
    };
    expect(settingsJson.user.name).toBe("Maarcus R");
    expect(settingsJson.user.biometric_enabled).toBe(false);
    expect(settingsJson.user.appearance_theme).toBe("dark");

    // 5. Forgot Password via 24-word recovery key -> Reset Password
    const forgotRes = await app.request("/api/v1/auth/forgot-password/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "owner@spine.local",
        method: "recovery",
        credential: signUp.recovery_key,
      }),
    });
    expect(forgotRes.status).toBe(200);
    const { reset_ticket } = (await forgotRes.json()) as { reset_ticket: string };

    const resetRes = await app.request("/api/v1/auth/reset-password", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        reset_ticket,
        new_password: "NewAccountPassword#9",
      }),
    });
    expect(resetRes.status).toBe(200);

    // 6. Sign in with new password -> triggers 2FA challenge -> complete via backup code
    const signInRes = await app.request("/api/v1/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "owner@spine.local",
        password: "NewAccountPassword#9",
      }),
    });
    expect(signInRes.status).toBe(200);
    const signInData = (await signInRes.json()) as {
      two_factor_required: boolean;
      two_factor_ticket: string;
    };
    expect(signInData.two_factor_required).toBe(true);

    const backupVerify = await app.request("/api/v1/auth/two-factor/verify-backup-code", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        two_factor_ticket: signInData.two_factor_ticket,
        code: signUp.backup_codes[0],
      }),
    });
    expect(backupVerify.status).toBe(200);
    const backupAuth = (await backupVerify.json()) as { tokens: { access_token: string } };

    // 6.5. Auth status, wrong password checks, disable/re-setup 2FA, change password, sessions
    const activeStatus = await app.request("/api/v1/auth/status");
    expect(activeStatus.status).toBe(200);
    expect(await activeStatus.json()).toEqual({ owner_exists: true });

    const wrongDisableRes = await app.request("/api/v1/auth/two-factor/disable", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${backupAuth.tokens.access_token}`,
      },
      body: JSON.stringify({ password: "WrongPassword#1" }),
    });
    expect(wrongDisableRes.status).toBe(401);

    const disableRes = await app.request("/api/v1/auth/two-factor/disable", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${backupAuth.tokens.access_token}`,
      },
      body: JSON.stringify({ password: "NewAccountPassword#9" }),
    });
    expect(disableRes.status).toBe(200);
    expect(await disableRes.json()).toEqual({ two_factor_enabled: false });

    const setupRes = await app.request("/api/v1/auth/two-factor/setup", {
      method: "POST",
      headers: { authorization: `Bearer ${backupAuth.tokens.access_token}` },
    });
    expect(setupRes.status).toBe(200);
    const reSetup = (await setupRes.json()) as {
      secret: string;
      otpauth_uri: string;
      backup_codes: string[];
    };
    expect(reSetup.secret.length).toBeGreaterThan(10);
    expect(reSetup.otpauth_uri).toContain("otpauth://totp/");
    expect(reSetup.backup_codes).toHaveLength(8);

    const reConfirmRes = await app.request("/api/v1/auth/two-factor/confirm", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${backupAuth.tokens.access_token}`,
      },
      body: JSON.stringify({ code: generateTotpCode(reSetup.secret) }),
    });
    expect(reConfirmRes.status).toBe(200);
    expect(await reConfirmRes.json()).toEqual({ two_factor_enabled: true });

    const wrongChangePw = await app.request("/api/v1/auth/change-password", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${backupAuth.tokens.access_token}`,
      },
      body: JSON.stringify({
        current_password: "WrongPassword#1",
        new_password: "ChangedPassword#2",
      }),
    });
    expect(wrongChangePw.status).toBe(401);

    const changePw = await app.request("/api/v1/auth/change-password", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${backupAuth.tokens.access_token}`,
      },
      body: JSON.stringify({
        current_password: "NewAccountPassword#9",
        new_password: "ChangedPassword#2",
      }),
    });
    expect(changePw.status).toBe(200);

    const sessionsRes = await app.request("/api/v1/auth/sessions", {
      headers: { authorization: `Bearer ${backupAuth.tokens.access_token}` },
    });
    expect(sessionsRes.status).toBe(200);
    const sessionsData = (await sessionsRes.json()) as {
      sessions: Array<{ id: string; is_current: boolean }>;
    };
    expect(sessionsData.sessions).toHaveLength(1);
    expect(sessionsData.sessions[0]?.is_current).toBe(true);

    const revokeOthersRes = await app.request("/api/v1/auth/sessions/revoke-others", {
      method: "POST",
      headers: { authorization: `Bearer ${backupAuth.tokens.access_token}` },
    });
    expect(revokeOthersRes.status).toBe(200);

    // 7. Delete account -> requires password and allows fresh owner registration
    const wrongDelRes = await app.request("/api/v1/auth/account", {
      method: "DELETE",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${backupAuth.tokens.access_token}`,
      },
      body: JSON.stringify({ password: "WrongPassword#1" }),
    });
    expect(wrongDelRes.status).toBe(401);

    const delRes = await app.request("/api/v1/auth/account", {
      method: "DELETE",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${backupAuth.tokens.access_token}`,
      },
      body: JSON.stringify({ password: "ChangedPassword#2" }),
    });
    expect(delRes.status).toBe(200);

    const postDelStatus = await app.request("/api/v1/auth/status");
    expect(postDelStatus.status).toBe(200);
    expect(await postDelStatus.json()).toEqual({ owner_exists: false });

    const reSignUp = await app.request("/api/v1/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Maarcus",
        email: "owner2@spine.local",
        password: "AccountPassword#1",
      }),
    });
    expect(reSignUp.status).toBe(201);
  });

  it("rate limits repeated failed sign-in attempts", async () => {
    const { app } = setupTestServer(2);
    for (let i = 0; i < 2; i += 1) {
      const res = await app.request("/api/v1/auth/sign-in/email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "owner@spine.local", password: "WrongPassword#1" }),
      });
      expect(res.status).toBe(401);
    }

    const blocked = await app.request("/api/v1/auth/sign-in/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "owner@spine.local", password: "WrongPassword#1" }),
    });
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
  });
});
