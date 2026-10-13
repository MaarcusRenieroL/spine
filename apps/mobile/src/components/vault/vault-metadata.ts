import type { DecryptedVaultItem } from "@spine/core";
import type { VaultItemType } from "@spine/types";
import type { IoniconName } from "../../lib/modules";

export interface VaultItemTypeMeta {
  type: VaultItemType;
  label: string;
  icon: IoniconName;
}

export const VAULT_TYPE_META: Record<VaultItemType, VaultItemTypeMeta> = {
  LOGIN: { type: "LOGIN", label: "Login", icon: "key-outline" },
  CARD: { type: "CARD", label: "Payment Card", icon: "card-outline" },
  BANK_ACCOUNT: { type: "BANK_ACCOUNT", label: "Bank Account", icon: "business-outline" },
  IDENTITY: { type: "IDENTITY", label: "Identity", icon: "person-outline" },
  SECURE_NOTE: { type: "SECURE_NOTE", label: "Secure Note", icon: "document-text-outline" },
  DEV_SECRET: { type: "DEV_SECRET", label: "Dev Secret", icon: "code-slash-outline" },
  WIFI: { type: "WIFI", label: "Wi-Fi", icon: "wifi-outline" },
  DOCUMENT: { type: "DOCUMENT", label: "Document", icon: "folder-outline" },
  RECOVERY_CODES: { type: "RECOVERY_CODES", label: "Recovery Codes", icon: "shield-outline" },
  PASSKEY: { type: "PASSKEY", label: "Passkey", icon: "finger-print-outline" },
};

export const VAULT_TYPE_OPTIONS: readonly { value: VaultItemType; label: string }[] = Object.values(
  VAULT_TYPE_META,
).map((m) => ({ value: m.type, label: m.label }));

export function getVaultItemSubtitle(item: DecryptedVaultItem): string {
  const s = item.secret;
  switch (item.item_type) {
    case "LOGIN":
      return s.username || s.email || s.urls?.[0] || "Login";
    case "CARD": {
      const digits = (s.card_number ?? "").replace(/\s+/g, "");
      const last4 = digits.length >= 4 ? `•••• ${digits.slice(-4)}` : "Card";
      return s.card_brand ? `${s.card_brand} ${last4}` : last4;
    }
    case "BANK_ACCOUNT":
      return s.bank_name || s.upi_id || s.ifsc || "Bank Account";
    case "IDENTITY":
      return s.full_name || s.email || s.phone || "Identity";
    case "SECURE_NOTE":
      return s.notes ? s.notes.slice(0, 48) : "Secure Note";
    case "DEV_SECRET":
      return s.secret_kind || s.host || "Developer Secret";
    case "WIFI":
      return s.ssid ? `SSID: ${s.ssid}` : "Wi-Fi Network";
    case "DOCUMENT":
      return [s.document_kind, s.document_number].filter(Boolean).join(" · ") || "Document";
    case "RECOVERY_CODES":
      return s.service_name || `${s.recovery_codes?.length ?? 0} codes`;
    case "PASSKEY":
      return s.rp_id || s.username || "Passkey";
  }
}

export function getQuickCopyValue(
  item: DecryptedVaultItem,
): { label: string; value: string } | null {
  const s = item.secret;
  switch (item.item_type) {
    case "LOGIN":
      return s.password ? { label: "Password", value: s.password } : null;
    case "CARD":
      return s.card_number ? { label: "Card Number", value: s.card_number } : null;
    case "BANK_ACCOUNT":
      return s.account_number
        ? { label: "Account No.", value: s.account_number }
        : s.upi_id
          ? { label: "UPI ID", value: s.upi_id }
          : null;
    case "IDENTITY":
      return s.email
        ? { label: "Email", value: s.email }
        : s.phone
          ? { label: "Phone", value: s.phone }
          : null;
    case "SECURE_NOTE":
      return s.notes ? { label: "Note", value: s.notes } : null;
    case "DEV_SECRET":
      return s.secret_value ? { label: "Secret", value: s.secret_value } : null;
    case "WIFI":
      return s.wifi_password ? { label: "Wi-Fi Password", value: s.wifi_password } : null;
    case "DOCUMENT":
      return s.document_number ? { label: "Doc Number", value: s.document_number } : null;
    case "RECOVERY_CODES": {
      const unused = s.recovery_codes?.find((c) => !c.used);
      return unused ? { label: "Code", value: unused.code } : null;
    }
    case "PASSKEY":
      return s.credential_id ? { label: "Credential ID", value: s.credential_id } : null;
  }
}

export function parseExpiryDateToMs(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month, day, 23, 59, 59));
  return Number.isNaN(date.getTime()) ? null : date.getTime();
}

export function formatMsToDateInput(ms: number | null | undefined): string {
  if (!ms) return "";
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  const m = String(d.getUTCMonth() + 1).padStart(2, "0");
  const day = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
