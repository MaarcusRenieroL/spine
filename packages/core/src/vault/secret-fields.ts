import type { VaultItemSecret, VaultItemType, VaultRecoveryCode } from "@spine/types";

/**
 * Fields that describe the vault item itself and are valid for every item
 * type. All remaining fields are owned by exactly one type-specific schema
 * group below.
 */
export const VAULT_SHARED_SECRET_FIELDS = [
  "title",
  "vault_name",
  "tags",
  "notes",
  "custom_fields",
  "rotation_interval_days",
  "password_updated_at_ms",
] as const satisfies readonly (keyof VaultItemSecret)[];

/**
 * Type-specific fields are derived from the field groups documented in
 * `packages/types/src/vault.ts`. Keeping this allow-list in core prevents a
 * type change from carrying credentials (or other type-owned metadata) into
 * an unrelated vault item.
 */
export const VAULT_ITEM_TYPE_SECRET_FIELDS = {
  LOGIN: ["username", "email", "password", "urls", "app_ids", "totp_secret"],
  CARD: [
    "cardholder_name",
    "card_number",
    "card_brand",
    "exp_month",
    "exp_year",
    "cvv",
    "pin",
    "billing_address",
  ],
  BANK_ACCOUNT: ["bank_name", "account_number", "ifsc", "upi_id", "customer_id", "account_type"],
  IDENTITY: ["full_name", "phone", "address", "date_of_birth"],
  SECURE_NOTE: [],
  DEV_SECRET: ["secret_kind", "secret_value", "public_key", "host"],
  WIFI: ["ssid", "wifi_password", "wifi_security", "wifi_hidden"],
  DOCUMENT: ["document_kind", "document_number", "issued_date", "expiry_date", "issuer"],
  RECOVERY_CODES: ["service_name", "recovery_codes"],
  PASSKEY: ["rp_id", "credential_id", "user_handle"],
} as const satisfies Record<VaultItemType, readonly (keyof VaultItemSecret)[]>;

/**
 * Return a copy of `secret` containing only shared fields and fields owned by
 * `itemType`. Unknown and cross-type fields are removed rather than being
 * retained as undefined so they are not serialized into the encrypted blob.
 */
export function sanitizeVaultSecretForType(
  secret: Partial<VaultItemSecret>,
  itemType: VaultItemType,
): Partial<VaultItemSecret> {
  const allowed = new Set<string>([
    ...VAULT_SHARED_SECRET_FIELDS,
    ...VAULT_ITEM_TYPE_SECRET_FIELDS[itemType],
  ]);
  const sanitized: Record<string, unknown> = { ...secret };

  for (const field of Object.keys(sanitized)) {
    if (!allowed.has(field)) {
      delete sanitized[field];
    }
  }

  return sanitized as Partial<VaultItemSecret>;
}

function normalizeRecoveryCode(code: string): string {
  return code.replace(/[\s-]+/g, "").toUpperCase();
}

/**
 * Merge used markers from the previous recovery-code list into an edited
 * list. A used marker is monotonic: once a code has been consumed, an editor
 * cannot accidentally make it available again by omitting or resetting the
 * flag. Codes are matched case-insensitively and ignoring common separators.
 */
export function preserveRecoveryCodeUsedFlags(
  previous: readonly VaultRecoveryCode[] | undefined,
  next: readonly VaultRecoveryCode[] | undefined,
): VaultRecoveryCode[] | undefined {
  if (!next) return next;

  const previouslyUsed = new Map<string, boolean>();
  for (const code of previous ?? []) {
    previouslyUsed.set(normalizeRecoveryCode(code.code), code.used === true);
  }

  return next.map((code) => ({
    ...code,
    used: code.used === true || previouslyUsed.get(normalizeRecoveryCode(code.code)) === true,
  }));
}
