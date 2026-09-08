import { z } from "zod";

export const VAULT_ITEM_TYPES = [
  "LOGIN",
  "CARD",
  "BANK_ACCOUNT",
  "IDENTITY",
  "SECURE_NOTE",
  "DEV_SECRET",
  "WIFI",
  "DOCUMENT",
  "RECOVERY_CODES",
  "PASSKEY",
] as const;

export const VaultItemTypeSchema = z.enum(VAULT_ITEM_TYPES);
export type VaultItemType = z.infer<typeof VaultItemTypeSchema>;

/**
 * Syncable database payload for `vault_item`.
 * Strictly contains zero plaintext secrets or titles; all sensitive fields
 * live inside `encrypted_blob_json` (a JSON-encoded DualLayerEnvelope).
 */
export const VaultItemPayloadSchema = z.object({
  item_type: VaultItemTypeSchema,
  is_favorite: z.boolean().default(false),
  travel_hidden: z.boolean().default(false),
  expires_at_ms: z.number().int().nullable().optional().default(null),
  rotation_due_at_ms: z.number().int().nullable().optional().default(null),
  encrypted_blob_json: z.string().min(1),
});
export type VaultItemPayload = z.infer<typeof VaultItemPayloadSchema>;

/**
 * Syncable database payload for `vault_item_history`.
 * Stores encrypted previous password/secret snapshots for rotation & auditing.
 */
export const VaultItemHistoryPayloadSchema = z.object({
  vault_item_id: z.string().min(1),
  changed_at_ms: z.number().int(),
  encrypted_blob_json: z.string().min(1),
});
export type VaultItemHistoryPayload = z.infer<typeof VaultItemHistoryPayloadSchema>;

export const VaultCustomFieldSchema = z.object({
  label: z.string(),
  value: z.string(),
  hidden: z.boolean().default(false),
});
export type VaultCustomField = z.infer<typeof VaultCustomFieldSchema>;

export const VaultRecoveryCodeSchema = z.object({
  code: z.string(),
  used: z.boolean().default(false),
});
export type VaultRecoveryCode = z.infer<typeof VaultRecoveryCodeSchema>;

/**
 * Decrypted client-side Vault item secret structure.
 * Encrypted/decrypted strictly on-device with the 256-bit Vault DEK.
 */
export const VaultItemSecretSchema = z.object({
  title: z.string().min(1),
  vault_name: z.string().default("Personal"),
  tags: z.array(z.string()).default([]),
  notes: z.string().default(""),
  custom_fields: z.array(VaultCustomFieldSchema).default([]),
  rotation_interval_days: z.number().int().positive().nullable().default(null),
  password_updated_at_ms: z.number().int().nullable().default(null),

  // LOGIN
  username: z.string().optional(),
  email: z.string().optional(),
  password: z.string().optional(),
  urls: z.array(z.string()).optional(),
  app_ids: z.array(z.string()).optional(),
  totp_secret: z.string().optional(),

  // CARD
  cardholder_name: z.string().optional(),
  card_number: z.string().optional(),
  card_brand: z.string().optional(),
  exp_month: z.string().optional(),
  exp_year: z.string().optional(),
  cvv: z.string().optional(),
  pin: z.string().optional(),
  billing_address: z.string().optional(),

  // BANK_ACCOUNT
  bank_name: z.string().optional(),
  account_number: z.string().optional(),
  ifsc: z.string().optional(),
  upi_id: z.string().optional(),
  customer_id: z.string().optional(),
  account_type: z.string().optional(),

  // IDENTITY
  full_name: z.string().optional(),
  phone: z.string().optional(),
  address: z.string().optional(),
  date_of_birth: z.string().optional(),

  // DEV_SECRET
  secret_kind: z.string().optional(),
  secret_value: z.string().optional(),
  public_key: z.string().optional(),
  host: z.string().optional(),

  // WIFI
  ssid: z.string().optional(),
  wifi_password: z.string().optional(),
  wifi_security: z.enum(["WPA", "WEP", "nopass"]).optional(),
  wifi_hidden: z.boolean().optional(),

  // DOCUMENT
  document_kind: z.string().optional(),
  document_number: z.string().optional(),
  issued_date: z.string().optional(),
  expiry_date: z.string().optional(),
  issuer: z.string().optional(),

  // RECOVERY_CODES
  service_name: z.string().optional(),
  recovery_codes: z.array(VaultRecoveryCodeSchema).optional(),

  // PASSKEY
  rp_id: z.string().optional(),
  credential_id: z.string().optional(),
  user_handle: z.string().optional(),
});
export type VaultItemSecret = z.infer<typeof VaultItemSecretSchema>;

export const VaultItemHistorySecretSchema = z.object({
  previous_password: z.string().optional(),
  previous_secret_value: z.string().optional(),
  reason: z.string().default("updated"),
});
export type VaultItemHistorySecret = z.infer<typeof VaultItemHistorySecretSchema>;
