import { createHash } from "node:crypto";
import {
  type DbVaultKeyRecord,
  type ServerDbAdapter,
  VaultKeyBundleAlreadyExistsError,
  VaultKeyBundleRevisionConflictError,
} from "@spine/db";
import {
  CreateVaultKeyBundleRequestSchema,
  LEGACY_VAULT_KEY_DEK_ID,
  SaveVaultKeyBundleRequestSchema,
  type VaultKeyBundle,
  VaultKeyBundleSchema,
  getVaultKeyBundleDekId,
} from "@spine/types";
import { Hono } from "hono";
import type { ServerConfig } from "../../config.js";
import { type AuthContextVariables, createRequireAuth } from "../auth/routes.js";

function deriveDekId(bundle: VaultKeyBundle): string {
  // The server never receives the plaintext DEK. Hashing the recovery-wrapped
  // ciphertext still gives us a stable, non-secret identifier across a master
  // password rewrap without changing the bundle's encryption semantics.
  const digest = createHash("sha256")
    .update("spine:vault:dek-id:v1\0")
    .update(bundle.wrapped_dek_recovery.ciphertext_b64)
    .digest("base64url");
  return `dek_v1_${digest}`;
}

function canonicalDekId(bundle: VaultKeyBundle): string {
  // The identifier is server-owned. Never trust a client-supplied value.
  return deriveDekId(bundle);
}

function parseStoredBundle(bundleJson: string): VaultKeyBundle | null {
  try {
    const parsed = VaultKeyBundleSchema.safeParse(JSON.parse(bundleJson));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function withServerMetadata(
  bundle: VaultKeyBundle,
  revision: number,
  dekId: string,
): VaultKeyBundle {
  return {
    ...bundle,
    revision,
    dek_id: dekId,
  };
}

async function createBundle(
  db: ServerDbAdapter,
  userId: string,
  bundle: VaultKeyBundle,
): Promise<{ record: DbVaultKeyRecord; bundle: VaultKeyBundle }> {
  const canonicalBundle = withServerMetadata(bundle, 1, canonicalDekId(bundle));
  const record = await db.createVaultKeyBundle(userId, JSON.stringify(canonicalBundle), Date.now());
  return { record, bundle: canonicalBundle };
}

export function createVaultKeyRoutes(db: ServerDbAdapter, config: ServerConfig) {
  const app = new Hono<{ Variables: AuthContextVariables }>();
  const requireAuth = createRequireAuth(db, config);

  app.use("*", requireAuth);

  app.get("/", async (c) => {
    const user = c.get("authUser");
    const record = await db.getVaultKeyBundle(user.id);
    if (!record) {
      return c.json({
        configured: false,
        bundle: null,
        revision: null,
        dek_id: null,
        updated_at_ms: null,
      });
    }
    const storedBundle = parseStoredBundle(record.bundle_json);
    if (!storedBundle) {
      return c.json({ error: "Stored vault key bundle is invalid" }, 500);
    }
    const bundle = withServerMetadata(
      storedBundle,
      record.revision,
      getVaultKeyBundleDekId(storedBundle),
    );
    return c.json({
      configured: true,
      bundle,
      revision: record.revision,
      dek_id: getVaultKeyBundleDekId(bundle),
      updated_at_ms: record.updated_at_ms,
    });
  });

  app.post("/", async (c) => {
    const user = c.get("authUser");
    const body = await c.req.json().catch(() => null);
    const parsed = CreateVaultKeyBundleRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: "Invalid vault key bundle payload", details: parsed.error.flatten() },
        400,
      );
    }

    try {
      const created = await createBundle(db, user.id, parsed.data.bundle);
      return c.json({
        configured: true,
        bundle: created.bundle,
        revision: created.record.revision,
        dek_id: getVaultKeyBundleDekId(created.bundle),
        updated_at_ms: created.record.updated_at_ms,
      });
    } catch (error) {
      if (error instanceof VaultKeyBundleAlreadyExistsError) {
        const current = await db.getVaultKeyBundle(user.id);
        return c.json(
          {
            error: "Vault key bundle already exists; updates require expected_revision",
            code: "VAULT_KEY_BUNDLE_ALREADY_EXISTS",
            current_revision: current?.revision ?? null,
          },
          409,
        );
      }
      throw error;
    }
  });

  app.put("/", async (c) => {
    const user = c.get("authUser");
    const body = await c.req.json().catch(() => null);
    const parsed = SaveVaultKeyBundleRequestSchema.safeParse(body);
    if (!parsed.success) {
      return c.json(
        { error: "Invalid vault key bundle payload", details: parsed.error.flatten() },
        400,
      );
    }

    const expectedRevision = parsed.data.expected_revision;
    if (expectedRevision === undefined) {
      // Backwards-compatible setup path. It is deliberately create-only and can
      // never replace an existing bundle.
      try {
        const created = await createBundle(db, user.id, parsed.data.bundle);
        return c.json({
          configured: true,
          bundle: created.bundle,
          revision: created.record.revision,
          dek_id: getVaultKeyBundleDekId(created.bundle),
          updated_at_ms: created.record.updated_at_ms,
        });
      } catch (error) {
        if (error instanceof VaultKeyBundleAlreadyExistsError) {
          const current = await db.getVaultKeyBundle(user.id);
          return c.json(
            {
              error: "Vault key bundle already exists; updates require expected_revision",
              code: "VAULT_KEY_BUNDLE_ALREADY_EXISTS",
              current_revision: current?.revision ?? null,
            },
            409,
          );
        }
        throw error;
      }
    }

    const currentRecord = await db.getVaultKeyBundle(user.id);
    if (!currentRecord) {
      return c.json(
        {
          error: "Vault key bundle not found",
          code: "VAULT_KEY_BUNDLE_NOT_FOUND",
        },
        404,
      );
    }
    const currentBundle = parseStoredBundle(currentRecord.bundle_json);
    if (!currentBundle) {
      return c.json({ error: "Stored vault key bundle is invalid" }, 500);
    }

    if (deriveDekId(currentBundle) !== deriveDekId(parsed.data.bundle)) {
      return c.json(
        {
          error: "Vault key bundle update does not wrap the current DEK",
          code: "VAULT_KEY_DEK_MISMATCH",
          expected_revision: expectedRevision,
          current_revision: currentRecord.revision,
        },
        409,
      );
    }

    const currentDekId = getVaultKeyBundleDekId(currentBundle);
    const incomingDekId = getVaultKeyBundleDekId(parsed.data.bundle);
    const nextDekId =
      currentDekId !== LEGACY_VAULT_KEY_DEK_ID
        ? currentDekId
        : incomingDekId !== LEGACY_VAULT_KEY_DEK_ID
          ? incomingDekId
          : deriveDekId(parsed.data.bundle);
    const nextBundle = withServerMetadata(parsed.data.bundle, expectedRevision + 1, nextDekId);

    try {
      const saved = await db.compareAndSwapVaultKeyBundle(
        user.id,
        JSON.stringify(nextBundle),
        expectedRevision,
        Date.now(),
      );
      return c.json({
        configured: true,
        bundle: nextBundle,
        revision: saved.revision,
        dek_id: getVaultKeyBundleDekId(nextBundle),
        updated_at_ms: saved.updated_at_ms,
      });
    } catch (error) {
      if (error instanceof VaultKeyBundleRevisionConflictError) {
        return c.json(
          {
            error: "Vault key bundle revision conflict",
            code: "VAULT_KEY_REVISION_CONFLICT",
            expected_revision: expectedRevision,
            current_revision: error.currentRevision,
          },
          409,
        );
      }
      throw error;
    }
  });

  return app;
}
