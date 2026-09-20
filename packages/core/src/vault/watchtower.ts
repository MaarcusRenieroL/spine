import type { VaultItemSecret, VaultItemType } from "@spine/types";
import { estimatePasswordEntropyBits } from "./generator.js";

export type WatchtowerSeverity = "critical" | "warning" | "info";

export type WatchtowerFindingKind =
  | "weak_password"
  | "reused_password"
  | "breached_password"
  | "stale_password"
  | "missing_2fa"
  | "insecure_http"
  | "expired_item"
  | "expiring_soon";

export interface WatchtowerFinding {
  id: string;
  item_id: string;
  item_title: string;
  item_type: VaultItemType;
  kind: WatchtowerFindingKind;
  severity: WatchtowerSeverity;
  message: string;
}

export interface WatchtowerReport {
  score: number;
  totalItems: number;
  findings: WatchtowerFinding[];
  counts: {
    critical: number;
    warning: number;
    info: number;
  };
}

export interface WatchtowerInputItem {
  id: string;
  item_type: VaultItemType;
  expires_at_ms: number | null;
  rotation_due_at_ms: number | null;
  updated_at_ms: number;
  secret: VaultItemSecret;
}

const STALE_PASSWORD_MS = 180 * 24 * 60 * 60 * 1000;
const EXPIRING_SOON_MS = 30 * 24 * 60 * 60 * 1000;

export function analyzeVaultHealth(
  items: readonly WatchtowerInputItem[],
  nowMs = Date.now(),
  breachCounts?: ReadonlyMap<string, number>,
): WatchtowerReport {
  const findings: WatchtowerFinding[] = [];
  const passwordOccurrences = new Map<string, WatchtowerInputItem[]>();

  for (const item of items) {
    const pw = item.secret.password;
    if (item.item_type === "LOGIN" && pw && pw.length > 0) {
      const existing = passwordOccurrences.get(pw) ?? [];
      existing.push(item);
      passwordOccurrences.set(pw, existing);

      const entropy = estimatePasswordEntropyBits(pw);
      if (entropy < 45) {
        findings.push({
          id: `${item.id}:weak_password`,
          item_id: item.id,
          item_title: item.secret.title,
          item_type: item.item_type,
          kind: "weak_password",
          severity: "critical",
          message: `Weak password (${entropy} bits entropy). Rotate to a stronger password.`,
        });
      }

      const breachCount = breachCounts?.get(pw) ?? 0;
      if (breachCount > 0) {
        findings.push({
          id: `${item.id}:breached_password`,
          item_id: item.id,
          item_title: item.secret.title,
          item_type: item.item_type,
          kind: "breached_password",
          severity: "critical",
          message: `Password appears in ${breachCount.toLocaleString()} known breach${
            breachCount === 1 ? "" : "es"
          }. Rotate it now.`,
        });
      }

      const lastChanged = item.secret.password_updated_at_ms ?? item.updated_at_ms;
      const rotationOverdue = item.rotation_due_at_ms !== null && item.rotation_due_at_ms <= nowMs;
      if (rotationOverdue || nowMs - lastChanged > STALE_PASSWORD_MS) {
        findings.push({
          id: `${item.id}:stale_password`,
          item_id: item.id,
          item_title: item.secret.title,
          item_type: item.item_type,
          kind: "stale_password",
          severity: "warning",
          message: rotationOverdue
            ? "Scheduled password rotation is overdue."
            : "Password has not been rotated in over 180 days.",
        });
      }

      if (!item.secret.totp_secret?.trim()) {
        findings.push({
          id: `${item.id}:missing_2fa`,
          item_id: item.id,
          item_title: item.secret.title,
          item_type: item.item_type,
          kind: "missing_2fa",
          severity: "info",
          message: "No TOTP 2FA secret configured for this login.",
        });
      }
    }

    if (item.item_type === "LOGIN" && item.secret.urls) {
      const hasInsecureHttp = item.secret.urls.some((u) =>
        u.trim().toLowerCase().startsWith("http://"),
      );
      if (hasInsecureHttp) {
        findings.push({
          id: `${item.id}:insecure_http`,
          item_id: item.id,
          item_title: item.secret.title,
          item_type: item.item_type,
          kind: "insecure_http",
          severity: "warning",
          message: "Uses an unencrypted http:// URL instead of https://.",
        });
      }
    }

    if (item.expires_at_ms !== null) {
      if (item.expires_at_ms <= nowMs) {
        findings.push({
          id: `${item.id}:expired_item`,
          item_id: item.id,
          item_title: item.secret.title,
          item_type: item.item_type,
          kind: "expired_item",
          severity: "critical",
          message: "Card or document is expired.",
        });
      } else if (item.expires_at_ms - nowMs <= EXPIRING_SOON_MS) {
        const days = Math.max(1, Math.ceil((item.expires_at_ms - nowMs) / (24 * 60 * 60 * 1000)));
        findings.push({
          id: `${item.id}:expiring_soon`,
          item_id: item.id,
          item_title: item.secret.title,
          item_type: item.item_type,
          kind: "expiring_soon",
          severity: "warning",
          message: `Expires in ${days} day${days === 1 ? "" : "s"}.`,
        });
      }
    }
  }

  for (const [, group] of passwordOccurrences) {
    if (group.length > 1) {
      for (const item of group) {
        findings.push({
          id: `${item.id}:reused_password`,
          item_id: item.id,
          item_title: item.secret.title,
          item_type: item.item_type,
          kind: "reused_password",
          severity: "critical",
          message: `Password is reused across ${group.length} logins.`,
        });
      }
    }
  }

  const counts = { critical: 0, warning: 0, info: 0 };
  for (const f of findings) {
    counts[f.severity] += 1;
  }

  const penalty = counts.critical * 15 + counts.warning * 7 + counts.info * 2;
  const score = items.length === 0 ? 100 : Math.max(0, Math.min(100, 100 - penalty));

  return {
    score,
    totalItems: items.length,
    findings,
    counts,
  };
}
