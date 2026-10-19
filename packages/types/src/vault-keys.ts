import { z } from "zod";

export const Argon2idParamsSchema = z.object({
  m: z.number().int().positive(),
  t: z.number().int().positive(),
  p: z.number().int().positive(),
  dkLen: z.number().int().min(32),
});

export type Argon2idParamsConfig = z.infer<typeof Argon2idParamsSchema>;

export const DualLayerEnvelopeSchema = z.object({
  v: z.literal(1),
  alg: z.literal("AES-256-GCM+XChaCha20-Poly1305"),
  aad_context: z.string().min(1),
  salt_b64: z.string().min(1),
  iv_aes_b64: z.string().min(1),
  nonce_xchacha_b64: z.string().min(1),
  ciphertext_b64: z.string().min(1),
});

export type DualLayerEnvelopeDto = z.infer<typeof DualLayerEnvelopeSchema>;

export const LEGACY_VAULT_KEY_REVISION = 0;
export const LEGACY_VAULT_KEY_DEK_ID = "legacy";

export const VaultKeyBundleSchema = z.object({
  v: z.literal(1),
  /** Server-owned optimistic concurrency revision. Missing means a legacy revision 0 bundle. */
  revision: z.number().int().nonnegative().optional(),
  /** Opaque, non-secret identifier for the wrapped DEK. Missing means a legacy bundle. */
  dek_id: z.string().min(1).optional(),
  kdf_alg: z.literal("argon2id"),
  kdf_params: Argon2idParamsSchema,
  master_salt_b64: z.string().min(1),
  recovery_salt_b64: z.string().min(1),
  wrapped_dek_master: DualLayerEnvelopeSchema,
  wrapped_dek_recovery: DualLayerEnvelopeSchema,
});

export type VaultKeyBundle = z.infer<typeof VaultKeyBundleSchema>;

export function getVaultKeyBundleRevision(bundle: Pick<VaultKeyBundle, "revision">): number {
  return bundle.revision ?? LEGACY_VAULT_KEY_REVISION;
}

export function getVaultKeyBundleDekId(bundle: Pick<VaultKeyBundle, "dek_id">): string {
  return bundle.dek_id ?? LEGACY_VAULT_KEY_DEK_ID;
}

export const CreateVaultKeyBundleRequestSchema = z.object({
  bundle: VaultKeyBundleSchema,
});

export type CreateVaultKeyBundleRequest = z.infer<typeof CreateVaultKeyBundleRequestSchema>;

export const UpdateVaultKeyBundleRequestSchema = z.object({
  bundle: VaultKeyBundleSchema,
  expected_revision: z.number().int().nonnegative(),
});

export type UpdateVaultKeyBundleRequest = z.infer<typeof UpdateVaultKeyBundleRequestSchema>;

/**
 * Backwards-compatible request contract. A request without expected_revision can
 * only create a bundle; it can never replace an existing bundle.
 */
export const SaveVaultKeyBundleRequestSchema = z.object({
  bundle: VaultKeyBundleSchema,
  expected_revision: z.number().int().nonnegative().optional(),
});

export type SaveVaultKeyBundleRequest = z.infer<typeof SaveVaultKeyBundleRequestSchema>;

export const VaultKeyBundleResponseSchema = z.object({
  configured: z.boolean(),
  bundle: VaultKeyBundleSchema.nullable(),
  revision: z.number().int().nonnegative().nullable(),
  dek_id: z.string().min(1).nullable(),
  updated_at_ms: z.number().int().nullable(),
});

export type VaultKeyBundleResponse = z.infer<typeof VaultKeyBundleResponseSchema>;

export const VaultKeyBundleErrorResponseSchema = z.object({
  error: z.string(),
  code: z.string(),
  expected_revision: z.number().int().nonnegative().optional(),
  current_revision: z.number().int().nonnegative().nullable().optional(),
});

export type VaultKeyBundleErrorResponse = z.infer<typeof VaultKeyBundleErrorResponseSchema>;
