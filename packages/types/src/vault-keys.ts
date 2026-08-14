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

export const VaultKeyBundleSchema = z.object({
  v: z.literal(1),
  kdf_alg: z.literal("argon2id"),
  kdf_params: Argon2idParamsSchema,
  master_salt_b64: z.string().min(1),
  recovery_salt_b64: z.string().min(1),
  wrapped_dek_master: DualLayerEnvelopeSchema,
  wrapped_dek_recovery: DualLayerEnvelopeSchema,
});

export type VaultKeyBundle = z.infer<typeof VaultKeyBundleSchema>;

export const SaveVaultKeyBundleRequestSchema = z.object({
  bundle: VaultKeyBundleSchema,
});

export type SaveVaultKeyBundleRequest = z.infer<typeof SaveVaultKeyBundleRequestSchema>;

export const VaultKeyBundleResponseSchema = z.object({
  configured: z.boolean(),
  bundle: VaultKeyBundleSchema.nullable(),
  updated_at_ms: z.number().int().nullable(),
});

export type VaultKeyBundleResponse = z.infer<typeof VaultKeyBundleResponseSchema>;
