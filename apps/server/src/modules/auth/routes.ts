import { uuidv7 } from "@spine/core";
import {
  type DualLayerEnvelope,
  type HashedBackupCode,
  buildOtpAuthUri,
  decryptDualLayerUtf8,
  encryptDualLayer,
  generateBackupCodes,
  generateRecoveryKey,
  generateTotpSecret,
  hashBackupCode,
  hashPasswordArgon2id,
  normalizeRecoveryKey,
  verifyAndConsumeBackupCode,
  verifyPasswordArgon2id,
  verifyTotpCodeWithStep,
} from "@spine/crypto";
import {
  type DbSessionRecord,
  type DbUserRecord,
  OwnerAlreadyExistsError,
  type ServerDbAdapter,
} from "@spine/db";
import {
  type AuthSession,
  type AuthTokens,
  type AuthUser,
  BackupCodeVerifyRequestSchema,
  ChangePasswordRequestSchema,
  ForgotPasswordVerifyRequestSchema,
  PasswordConfirmRequestSchema,
  RefreshTokenRequestSchema,
  ResetPasswordRequestSchema,
  SignInEmailRequestSchema,
  SignUpEmailRequestSchema,
  TotpConfirmRequestSchema,
  TotpVerifyRequestSchema,
} from "@spine/types";
import { type Context, Hono, type MiddlewareHandler } from "hono";
import type { ServerConfig } from "../../config.js";
import { createRateLimiter, resolveClientIp } from "./rate-limit.js";
import { generateOpaqueToken, hashToken, signAccessToken, verifyAccessToken } from "./tokens.js";

export interface AuthContextVariables {
  authUser: DbUserRecord;
  authSession: DbSessionRecord;
}

const DEFAULT_MODULES = ["today", "tasks", "calendar", "habits", "knowledge", "finance"];

export function toAuthUser(u: DbUserRecord): AuthUser {
  let modules: string[] = DEFAULT_MODULES;
  try {
    modules = JSON.parse(u.enabled_modules_json) as string[];
  } catch {
    modules = DEFAULT_MODULES;
  }
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    two_factor_enabled: u.two_factor_enabled,
    biometric_enabled: u.biometric_enabled,
    enabled_modules: modules,
    appearance_theme: u.appearance_theme,
    created_at_ms: u.created_at_ms,
    updated_at_ms: u.updated_at_ms,
  };
}

function toAuthSession(s: DbSessionRecord): AuthSession {
  return {
    id: s.id,
    user_id: s.user_id,
    family_id: s.family_id,
    expires_at_ms: s.expires_at_ms,
    created_at_ms: s.created_at_ms,
  };
}

async function issueSessionAndTokens(
  db: ServerDbAdapter,
  config: ServerConfig,
  user: DbUserRecord,
  c: Context,
): Promise<{ session: DbSessionRecord; tokens: AuthTokens }> {
  const now = Date.now();
  const sessionId = uuidv7(now);
  const familyId = uuidv7(now);
  const refreshToken = generateOpaqueToken(32);
  const accessToken = await signAccessToken(
    { sub: user.id, sid: sessionId },
    config.jwtSecret,
    config.accessTokenTtlSecs,
  );

  const session: DbSessionRecord = {
    id: sessionId,
    user_id: user.id,
    family_id: familyId,
    token_hash: hashToken(accessToken),
    refresh_token_hash: hashToken(refreshToken),
    previous_refresh_token_hash: null,
    expires_at_ms: now + config.refreshTokenTtlSecs * 1000,
    revoked_at_ms: null,
    ip_address: resolveClientIp(c, config.trustProxy),
    user_agent: c.req.header("user-agent") ?? null,
    created_at_ms: now,
    updated_at_ms: now,
  };

  await db.createSession(session);

  return {
    session,
    tokens: {
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: "Bearer",
      expires_in_secs: config.accessTokenTtlSecs,
    },
  };
}

export function createRequireAuth(
  db: ServerDbAdapter,
  config: ServerConfig,
): MiddlewareHandler<{ Variables: AuthContextVariables }> {
  return async (c, next) => {
    const authHeader = c.req.header("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return c.json(
        { error: "Missing or invalid authorization header", code: "UNAUTHORIZED" },
        401,
      );
    }

    const token = authHeader.slice("Bearer ".length).trim();
    const payload = await verifyAccessToken(token, config.jwtSecret);
    if (!payload) {
      return c.json({ error: "Invalid or expired access token", code: "UNAUTHORIZED" }, 401);
    }

    const session = await db.getSessionById(payload.sid);
    const now = Date.now();
    if (!session || session.revoked_at_ms !== null || session.expires_at_ms <= now) {
      return c.json({ error: "Session revoked or expired", code: "SESSION_REVOKED" }, 401);
    }

    const user = await db.getUserById(payload.sub);
    if (!user) {
      return c.json({ error: "User not found", code: "UNAUTHORIZED" }, 401);
    }

    c.set("authUser", user);
    c.set("authSession", session);
    await next();
  };
}

export function createAuthRoutes(db: ServerDbAdapter, config: ServerConfig) {
  const app = new Hono<{ Variables: AuthContextVariables }>();
  const requireAuth = createRequireAuth(db, config);
  const authRateLimit = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: config.rateLimitMax ?? 10,
    enabled: config.rateLimitEnabled,
    trustProxy: config.trustProxy,
  });
  const recoveryRateLimit = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: config.rateLimitMax ?? 5,
    enabled: config.rateLimitEnabled,
    trustProxy: config.trustProxy,
  });

  app.get("/status", async (c) => {
    const count = await db.countUsers();
    return c.json({ owner_exists: count > 0 });
  });

  app.post("/sign-up/email", async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = SignUpEmailRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid sign-up payload", details: parsed.error.flatten() }, 400);
    }

    const now = Date.now();
    const email = parsed.data.email.trim().toLowerCase();
    const userId = uuidv7(now);
    const accountId = uuidv7(now);
    const twoFactorId = uuidv7(now);

    const passwordHash = hashPasswordArgon2id(
      parsed.data.password,
      config.passwordPepper,
      config.argon2Params,
    );

    const recoveryKey = generateRecoveryKey();
    const recoveryKeyHash = hashPasswordArgon2id(
      normalizeRecoveryKey(recoveryKey),
      config.passwordPepper,
      config.argon2Params,
    );

    const totpSecret = generateTotpSecret();
    const encryptedTotpSecret = encryptDualLayer(
      config.serverMasterKey,
      totpSecret,
      `two_factor:${userId}`,
    );
    const backupCodes = generateBackupCodes(8);
    const hashedBackupCodes = backupCodes.map((code) =>
      hashBackupCode(code, config.backupCodeParams),
    );

    try {
      const user = await db.createOwnerUser({
        user: {
          id: userId,
          email,
          name: parsed.data.name ?? null,
          two_factor_enabled: false,
          biometric_enabled: true,
          enabled_modules_json: JSON.stringify(DEFAULT_MODULES),
          appearance_theme: "light",
          recovery_key_hash: recoveryKeyHash,
          created_at_ms: now,
          updated_at_ms: now,
        },
        account: {
          id: accountId,
          user_id: userId,
          provider_id: "credential",
          account_id: email,
          password_hash: passwordHash,
          created_at_ms: now,
          updated_at_ms: now,
        },
        twoFactor: {
          id: twoFactorId,
          user_id: userId,
          secret_enc_json: JSON.stringify(encryptedTotpSecret),
          backup_codes_json: JSON.stringify(hashedBackupCodes),
          verified: false,
          created_at_ms: now,
          updated_at_ms: now,
        },
      });

      const { session, tokens } = await issueSessionAndTokens(db, config, user, c);
      return c.json(
        {
          user: toAuthUser(user),
          session: toAuthSession(session),
          tokens,
          recovery_key: recoveryKey,
          backup_codes: backupCodes,
          totp_setup: {
            secret: totpSecret,
            otpauth_uri: buildOtpAuthUri({
              issuer: "Spine",
              accountName: email,
              secret: totpSecret,
            }),
          },
        },
        201,
      );
    } catch (err) {
      if (err instanceof OwnerAlreadyExistsError) {
        return c.json(
          {
            error: "Single-owner lock: owner already registered",
            code: "OWNER_ALREADY_REGISTERED",
          },
          403,
        );
      }
      throw err;
    }
  });

  app.post("/sign-in/email", authRateLimit, async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = SignInEmailRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid sign-in payload" }, 400);
    }

    const email = parsed.data.email.trim().toLowerCase();
    const account = await db.getCredentialAccount(email);
    const user = await db.getUserByEmail(email);

    if (
      !account?.password_hash ||
      !user ||
      !verifyPasswordArgon2id(parsed.data.password, account.password_hash, config.passwordPepper)
    ) {
      return c.json({ error: "Invalid email or password", code: "INVALID_CREDENTIALS" }, 401);
    }

    if (user.two_factor_enabled) {
      const now = Date.now();
      const ticketSecret = generateOpaqueToken(24);
      await db.createVerification({
        id: uuidv7(now),
        identifier: `2fa:${user.id}`,
        value_hash: hashToken(ticketSecret),
        expires_at_ms: now + 5 * 60 * 1000,
        created_at_ms: now,
      });

      return c.json({
        two_factor_required: true,
        two_factor_ticket: `${user.id}.${ticketSecret}`,
      });
    }

    const { session, tokens } = await issueSessionAndTokens(db, config, user, c);
    return c.json({
      two_factor_required: false,
      user: toAuthUser(user),
      session: toAuthSession(session),
      tokens,
    });
  });

  app.post("/refresh", authRateLimit, async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = RefreshTokenRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid refresh payload" }, 400);
    }

    const now = Date.now();
    const incomingHash = hashToken(parsed.data.refresh_token);
    const found = await db.getSessionByRefreshHash(incomingHash);

    if (!found) {
      return c.json({ error: "Invalid refresh token", code: "INVALID_REFRESH_TOKEN" }, 401);
    }

    if (found.matchedPrevious) {
      await db.revokeSessionFamily(found.session.family_id, now);
      return c.json(
        {
          error: "Refresh token reuse detected; session family revoked",
          code: "TOKEN_REUSE_DETECTED",
        },
        401,
      );
    }

    if (found.session.revoked_at_ms !== null || found.session.expires_at_ms <= now) {
      return c.json({ error: "Session revoked or expired", code: "SESSION_REVOKED" }, 401);
    }

    const newRefreshToken = generateOpaqueToken(32);
    const newAccessToken = await signAccessToken(
      { sub: found.session.user_id, sid: found.session.id },
      config.jwtSecret,
      config.accessTokenTtlSecs,
    );

    await db.rotateSessionRefreshToken({
      session_id: found.session.id,
      new_token_hash: hashToken(newAccessToken),
      new_refresh_token_hash: hashToken(newRefreshToken),
      previous_refresh_token_hash: found.session.refresh_token_hash,
      new_expires_at_ms: now + config.refreshTokenTtlSecs * 1000,
      updated_at_ms: now,
    });

    return c.json({
      access_token: newAccessToken,
      refresh_token: newRefreshToken,
      token_type: "Bearer",
      expires_in_secs: config.accessTokenTtlSecs,
    });
  });

  app.post("/sign-out", requireAuth, async (c) => {
    const session = c.get("authSession");
    await db.revokeSession(session.id, Date.now());
    return c.json({ ok: true });
  });

  app.delete("/account", authRateLimit, requireAuth, async (c) => {
    const user = c.get("authUser");
    const body = await c.req.json().catch(() => null);
    const parsed = PasswordConfirmRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Current password is required" }, 400);
    }

    const account = await db.getCredentialAccount(user.email);
    if (
      !account?.password_hash ||
      !verifyPasswordArgon2id(parsed.data.password, account.password_hash, config.passwordPepper)
    ) {
      return c.json({ error: "Incorrect password", code: "INVALID_PASSWORD" }, 401);
    }

    await db.deleteUser(user.id);
    return c.json({ ok: true });
  });

  app.post("/change-password", authRateLimit, requireAuth, async (c) => {
    const user = c.get("authUser");
    const session = c.get("authSession");
    const body = await c.req.json().catch(() => null);
    const parsed = ChangePasswordRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid change-password payload" }, 400);
    }

    const account = await db.getCredentialAccount(user.email);
    if (
      !account?.password_hash ||
      !verifyPasswordArgon2id(
        parsed.data.current_password,
        account.password_hash,
        config.passwordPepper,
      )
    ) {
      return c.json({ error: "Current password is incorrect", code: "INVALID_PASSWORD" }, 401);
    }

    const now = Date.now();
    const newHash = hashPasswordArgon2id(
      parsed.data.new_password,
      config.passwordPepper,
      config.argon2Params,
    );
    await db.updateAccountPassword(user.id, newHash, now);
    await db.revokeOtherUserSessions(user.id, session.id, now);
    return c.json({ ok: true });
  });

  app.get("/sessions", requireAuth, async (c) => {
    const user = c.get("authUser");
    const currentSession = c.get("authSession");
    const list = await db.listActiveSessionsByUserId(user.id, Date.now());
    return c.json({
      sessions: list.map((s) => ({
        ...toAuthSession(s),
        is_current: s.id === currentSession.id,
      })),
    });
  });

  app.post("/sessions/revoke-others", requireAuth, async (c) => {
    const user = c.get("authUser");
    const currentSession = c.get("authSession");
    await db.revokeOtherUserSessions(user.id, currentSession.id, Date.now());
    return c.json({ ok: true });
  });

  app.delete("/sessions/:id", requireAuth, async (c) => {
    const user = c.get("authUser");
    const revoked = await db.revokeSessionByIdForUser(user.id, c.req.param("id"), Date.now());
    if (!revoked) {
      return c.json({ error: "Session not found" }, 404);
    }
    return c.json({ ok: true });
  });

  app.get("/session", requireAuth, async (c) => {
    const user = c.get("authUser");
    const session = c.get("authSession");
    return c.json({
      user: toAuthUser(user),
      session: toAuthSession(session),
    });
  });

  app.post("/two-factor/setup", requireAuth, async (c) => {
    const user = c.get("authUser");
    const now = Date.now();
    const secret = generateTotpSecret();
    const backupCodes = generateBackupCodes(8);
    const backupHashes = backupCodes.map((code) => hashBackupCode(code, config.backupCodeParams));
    const secretEnc = encryptDualLayer(config.serverMasterKey, secret, `two_factor:${user.id}`);

    await db.upsertTwoFactor({
      id: crypto.randomUUID(),
      user_id: user.id,
      secret_enc_json: JSON.stringify(secretEnc),
      backup_codes_json: JSON.stringify(backupHashes),
      verified: false,
      created_at_ms: now,
      updated_at_ms: now,
    });

    return c.json({
      secret,
      otpauth_uri: buildOtpAuthUri({
        secret,
        accountName: user.email,
        issuer: "Spine",
      }),
      backup_codes: backupCodes,
    });
  });

  app.post("/two-factor/disable", authRateLimit, requireAuth, async (c) => {
    const user = c.get("authUser");
    const body = await c.req.json().catch(() => null);
    const parsed = PasswordConfirmRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Current password is required" }, 400);
    }

    const account = await db.getCredentialAccount(user.email);
    if (
      !account?.password_hash ||
      !verifyPasswordArgon2id(parsed.data.password, account.password_hash, config.passwordPepper)
    ) {
      return c.json({ error: "Incorrect password", code: "INVALID_PASSWORD" }, 401);
    }

    await db.setUserTwoFactorEnabled(user.id, false, Date.now());
    return c.json({ two_factor_enabled: false });
  });

  app.post("/two-factor/confirm", requireAuth, async (c) => {
    const user = c.get("authUser");
    const body = await c.req.json().catch(() => null);
    const parsed = TotpConfirmRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid TOTP confirmation payload" }, 400);
    }

    const twoFactor = await db.getTwoFactorByUserId(user.id);
    if (!twoFactor) {
      return c.json({ error: "2FA setup not found" }, 400);
    }

    const envelope = JSON.parse(twoFactor.secret_enc_json) as DualLayerEnvelope;
    const secret = decryptDualLayerUtf8(config.serverMasterKey, envelope, `two_factor:${user.id}`);
    const matchedStep = verifyTotpCodeWithStep(secret, parsed.data.code);
    if (matchedStep === null) {
      return c.json({ error: "Invalid 6-digit authenticator code", code: "INVALID_TOTP" }, 401);
    }

    const now = Date.now();
    await db.updateTwoFactorLastUsedStep(user.id, matchedStep, now);
    await db.markTwoFactorVerified(user.id, now);
    await db.setUserTwoFactorEnabled(user.id, true, now);
    return c.json({ two_factor_enabled: true });
  });

  app.post("/two-factor/verify-totp", authRateLimit, async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = TotpVerifyRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid TOTP verification payload" }, 400);
    }

    const [userId, ticketSecret] = parsed.data.two_factor_ticket.split(".");
    if (!userId || !ticketSecret) {
      return c.json({ error: "Invalid 2FA ticket" }, 401);
    }

    const verification = await db.consumeVerification(
      `2fa:${userId}`,
      hashToken(ticketSecret),
      Date.now(),
    );
    if (!verification) {
      return c.json({ error: "Expired or invalid 2FA ticket", code: "INVALID_2FA_TICKET" }, 401);
    }

    const user = await db.getUserById(userId);
    const twoFactor = await db.getTwoFactorByUserId(userId);
    if (!user || !twoFactor || !twoFactor.verified) {
      return c.json({ error: "2FA not configured" }, 401);
    }

    const envelope = JSON.parse(twoFactor.secret_enc_json) as DualLayerEnvelope;
    const secret = decryptDualLayerUtf8(config.serverMasterKey, envelope, `two_factor:${user.id}`);
    const matchedStep = verifyTotpCodeWithStep(secret, parsed.data.code);
    if (matchedStep === null) {
      return c.json({ error: "Invalid TOTP code", code: "INVALID_TOTP" }, 401);
    }
    if (
      twoFactor.last_used_totp_step !== null &&
      twoFactor.last_used_totp_step !== undefined &&
      matchedStep <= twoFactor.last_used_totp_step
    ) {
      return c.json({ error: "TOTP code already used", code: "TOTP_REPLAY" }, 401);
    }
    await db.updateTwoFactorLastUsedStep(user.id, matchedStep, Date.now());

    const { session, tokens } = await issueSessionAndTokens(db, config, user, c);
    return c.json({
      user: toAuthUser(user),
      session: toAuthSession(session),
      tokens,
    });
  });

  app.post("/two-factor/verify-backup-code", authRateLimit, async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = BackupCodeVerifyRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid backup code payload" }, 400);
    }

    const [userId, ticketSecret] = parsed.data.two_factor_ticket.split(".");
    if (!userId || !ticketSecret) {
      return c.json({ error: "Invalid 2FA ticket" }, 401);
    }

    const now = Date.now();
    const verification = await db.consumeVerification(
      `2fa:${userId}`,
      hashToken(ticketSecret),
      now,
    );
    if (!verification) {
      return c.json({ error: "Expired or invalid 2FA ticket", code: "INVALID_2FA_TICKET" }, 401);
    }

    const user = await db.getUserById(userId);
    const twoFactor = await db.getTwoFactorByUserId(userId);
    if (!user || !twoFactor || !twoFactor.verified) {
      return c.json({ error: "2FA not configured" }, 401);
    }

    const storedCodes = JSON.parse(twoFactor.backup_codes_json) as HashedBackupCode[];
    const result = verifyAndConsumeBackupCode(parsed.data.code, storedCodes, now);
    if (!result.valid) {
      return c.json(
        { error: "Invalid or already used backup code", code: "INVALID_BACKUP_CODE" },
        401,
      );
    }

    await db.updateTwoFactorBackupCodes(user.id, JSON.stringify(result.updatedCodes), now);
    const { session, tokens } = await issueSessionAndTokens(db, config, user, c);
    return c.json({
      user: toAuthUser(user),
      session: toAuthSession(session),
      tokens,
    });
  });

  app.post("/forgot-password/verify", recoveryRateLimit, async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = ForgotPasswordVerifyRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid recovery request" }, 400);
    }

    const email = parsed.data.email.trim().toLowerCase();
    const user = await db.getUserByEmail(email);
    if (!user) {
      return c.json({ error: "Verification failed", code: "INVALID_RECOVERY_CREDENTIAL" }, 401);
    }

    const now = Date.now();
    if (parsed.data.method === "recovery") {
      const normalized = normalizeRecoveryKey(parsed.data.credential);
      if (!verifyPasswordArgon2id(normalized, user.recovery_key_hash, config.passwordPepper)) {
        return c.json(
          { error: "Invalid 24-word recovery key", code: "INVALID_RECOVERY_CREDENTIAL" },
          401,
        );
      }
    } else {
      const twoFactor = await db.getTwoFactorByUserId(user.id);
      if (!twoFactor) {
        return c.json({ error: "Invalid backup code", code: "INVALID_RECOVERY_CREDENTIAL" }, 401);
      }
      const storedCodes = JSON.parse(twoFactor.backup_codes_json) as HashedBackupCode[];
      const result = verifyAndConsumeBackupCode(parsed.data.credential, storedCodes, now);
      if (!result.valid) {
        return c.json(
          { error: "Invalid or already used backup code", code: "INVALID_RECOVERY_CREDENTIAL" },
          401,
        );
      }
      await db.updateTwoFactorBackupCodes(user.id, JSON.stringify(result.updatedCodes), now);
    }

    const resetSecret = generateOpaqueToken(24);
    await db.createVerification({
      id: uuidv7(now),
      identifier: `pw_reset:${user.id}`,
      value_hash: hashToken(resetSecret),
      expires_at_ms: now + 10 * 60 * 1000,
      created_at_ms: now,
    });

    return c.json({ reset_ticket: `${user.id}.${resetSecret}` });
  });

  app.post("/reset-password", recoveryRateLimit, async (c) => {
    const body = await c.req.json().catch(() => null);
    const parsed = ResetPasswordRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid password reset payload" }, 400);
    }

    const [userId, ticketSecret] = parsed.data.reset_ticket.split(".");
    if (!userId || !ticketSecret) {
      return c.json({ error: "Invalid reset ticket" }, 401);
    }

    const now = Date.now();
    const verification = await db.consumeVerification(
      `pw_reset:${userId}`,
      hashToken(ticketSecret),
      now,
    );
    if (!verification) {
      return c.json(
        { error: "Expired or invalid reset ticket", code: "INVALID_RESET_TICKET" },
        401,
      );
    }

    const newHash = hashPasswordArgon2id(
      parsed.data.new_password,
      config.passwordPepper,
      config.argon2Params,
    );
    await db.updateAccountPassword(userId, newHash, now);
    await db.revokeAllUserSessions(userId, now);

    return c.json({ ok: true });
  });

  return app;
}
