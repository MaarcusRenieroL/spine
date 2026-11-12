import type { VaultItemType } from "@spine/types";
import type { DecryptedVaultItem } from "./vault-service.js";

export type AutofillMatchStrength = "exact_package" | "exact_domain" | "subdomain" | "generic";

export interface AutofillQuery {
  domain?: string | null;
  androidPackage?: string | null;
  iosBundleId?: string | null;
  kinds?: readonly VaultItemType[];
}

export interface AutofillCandidate {
  id: string;
  type: VaultItemType;
  title: string;
  username: string | null;
  password: string | null;
  totpSecret: string | null;
  cardNumber: string | null;
  cardExpiry: string | null;
  cardCvv: string | null;
  identityName: string | null;
  identityEmail: string | null;
  identityPhone: string | null;
  domains: string[];
  appIds: string[];
  matchStrength: AutofillMatchStrength;
}

const PUBLIC_SUFFIX_2_LABELS = new Set([
  "co.in",
  "co.uk",
  "org.uk",
  "gov.in",
  "ac.in",
  "com.au",
  "net.au",
  "org.au",
  "co.jp",
]);

const STRENGTH_RANK: Record<AutofillMatchStrength, number> = {
  exact_package: 0,
  exact_domain: 1,
  subdomain: 2,
  generic: 3,
};

/**
 * Normalizes a URL or bare hostname into a lowercase host without `www.`, port,
 * path, or trailing dot. Rejects strings containing whitespace or userinfo `@`.
 */
export function normalizeAutofillDomain(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || /\s/.test(trimmed) || trimmed.includes("@")) {
    return null;
  }

  let host: string;
  try {
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const parsed = new URL(withScheme);
    if (parsed.username || parsed.password) return null;
    host = parsed.hostname;
  } catch {
    return null;
  }

  host = host
    .toLowerCase()
    .replace(/\.+$/, "")
    .replace(/^www\./, "");
  if (!host || !host.includes(".")) {
    return null;
  }
  if (PUBLIC_SUFFIX_2_LABELS.has(host)) {
    return null;
  }
  return host;
}

/**
 * Returns the match strength between a saved item URL/domain and a target domain,
 * or `null` if they do not match under strict anti-phishing boundary rules.
 */
export function classifyDomainMatch(
  itemUrl: string,
  targetDomain: string,
): "exact_domain" | "subdomain" | null {
  const savedHost = normalizeAutofillDomain(itemUrl);
  const targetHost = normalizeAutofillDomain(targetDomain);
  if (!savedHost || !targetHost) return null;

  if (savedHost === targetHost) return "exact_domain";
  if (targetHost.endsWith(`.${savedHost}`)) return "subdomain";
  return null;
}

export function isStrictDomainMatch(itemUrl: string, targetDomain: string): boolean {
  return classifyDomainMatch(itemUrl, targetDomain) !== null;
}

function formatCardExpiry(month?: string, year?: string): string | null {
  const m = month?.trim();
  const y = year?.trim();
  if (!m || !y) return null;
  const paddedMonth = m.length === 1 ? `0${m}` : m;
  const shortYear = y.length === 4 ? y.slice(2) : y;
  return `${paddedMonth}/${shortYear}`;
}

function toCandidate(
  item: DecryptedVaultItem,
  matchStrength: AutofillMatchStrength,
): AutofillCandidate {
  const s = item.secret;
  const domains = (s.urls ?? [])
    .map((u) => normalizeAutofillDomain(u))
    .filter((d): d is string => d !== null);
  const appIds = (s.app_ids ?? []).map((id) => id.trim()).filter(Boolean);

  return {
    id: item.id,
    type: item.item_type,
    title: s.title,
    username: s.username?.trim() || s.email?.trim() || null,
    password: s.password ?? null,
    totpSecret: s.totp_secret?.trim() || null,
    cardNumber: s.card_number?.trim() || null,
    cardExpiry: formatCardExpiry(s.exp_month, s.exp_year),
    cardCvv: s.cvv?.trim() || null,
    identityName: s.full_name?.trim() || null,
    identityEmail: s.email?.trim() || null,
    identityPhone: s.phone?.trim() || null,
    domains,
    appIds,
    matchStrength,
  };
}

/**
 * Matches unlocked Vault items against an OS autofill request with strict
 * anti-phishing domain and app-ID verification.
 */
export function matchVaultItemsForAutofill(
  items: readonly DecryptedVaultItem[],
  query: AutofillQuery,
): AutofillCandidate[] {
  const allowedKinds = query.kinds ? new Set(query.kinds) : null;
  const targetDomain = query.domain ? normalizeAutofillDomain(query.domain) : null;
  const targetPkg = query.androidPackage?.trim().toLowerCase() || null;
  const targetBundle = query.iosBundleId?.trim().toLowerCase() || null;

  const candidates: AutofillCandidate[] = [];

  for (const item of items) {
    if (allowedKinds && !allowedKinds.has(item.item_type)) continue;

    if (item.item_type === "LOGIN") {
      const appIds = (item.secret.app_ids ?? []).map((id) => id.trim().toLowerCase());
      const packageMatch =
        (targetPkg !== null && appIds.includes(targetPkg)) ||
        (targetBundle !== null && appIds.includes(targetBundle));

      if (packageMatch) {
        candidates.push(toCandidate(item, "exact_package"));
        continue;
      }

      if (targetDomain) {
        let bestDomainMatch: "exact_domain" | "subdomain" | null = null;
        for (const url of item.secret.urls ?? []) {
          const strength = classifyDomainMatch(url, targetDomain);
          if (strength === "exact_domain") {
            bestDomainMatch = "exact_domain";
            break;
          }
          if (strength === "subdomain") {
            bestDomainMatch = "subdomain";
          }
        }
        if (bestDomainMatch) {
          candidates.push(toCandidate(item, bestDomainMatch));
        }
      }
      continue;
    }

    if (item.item_type === "CARD" || item.item_type === "IDENTITY") {
      candidates.push(toCandidate(item, "generic"));
    }
  }

  candidates.sort((a, b) => {
    const rankDiff = STRENGTH_RANK[a.matchStrength] - STRENGTH_RANK[b.matchStrength];
    if (rankDiff !== 0) return rankDiff;
    return a.title.localeCompare(b.title);
  });

  return candidates;
}
