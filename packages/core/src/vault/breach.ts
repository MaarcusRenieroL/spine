import { sha1HexUpper } from "@spine/crypto";

/**
 * HaveIBeenPwned k-anonymity breach lookup.
 *
 * Only the first five characters of the SHA-1 digest leave the device. The
 * full hash is compared locally against the returned suffix list, so the
 * server never learns which password was checked.
 */

export type HibpRangeFetcher = (prefix: string) => Promise<string>;

export function parseHibpRange(text: string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const [suffix, countRaw] = line.split(":");
    if (!suffix || !countRaw) continue;
    const count = Number.parseInt(countRaw, 10);
    if (Number.isFinite(count) && count > 0) {
      counts.set(suffix.trim().toUpperCase(), count);
    }
  }
  return counts;
}

export function passwordHashParts(password: string): { prefix: string; suffix: string } {
  const hash = sha1HexUpper(password);
  return { prefix: hash.slice(0, 5), suffix: hash.slice(5) };
}

export async function lookupPasswordBreachCount(
  password: string,
  fetchRange: HibpRangeFetcher,
): Promise<number> {
  if (!password) return 0;
  const { prefix, suffix } = passwordHashParts(password);
  const body = await fetchRange(prefix);
  return parseHibpRange(body).get(suffix) ?? 0;
}

/** Fetches a range from the public HIBP API. */
export function createHibpRangeFetcher(
  fetchImpl: typeof fetch = fetch,
  endpoint = "https://api.pwnedpasswords.com/range/",
): HibpRangeFetcher {
  return async (prefix: string) => {
    const response = await fetchImpl(`${endpoint}${prefix}`, {
      headers: {
        "Add-Padding": "true",
        "User-Agent": "Spine-Vault",
      },
    });
    if (!response.ok) {
      throw new Error(`HIBP range request failed with ${response.status}`);
    }
    return response.text();
  };
}

/**
 * Checks unique non-empty passwords and returns breach counts keyed by the
 * original plaintext. Network failures reject; callers decide whether to
 * retry or surface an offline state.
 */
export async function checkPasswordBreaches(
  passwords: readonly string[],
  fetchRange: HibpRangeFetcher,
): Promise<Map<string, number>> {
  const unique = Array.from(new Set(passwords.filter((password) => password.length > 0)));
  const results = new Map<string, number>();

  for (const password of unique) {
    const count = await lookupPasswordBreachCount(password, fetchRange);
    if (count > 0) results.set(password, count);
  }

  return results;
}
