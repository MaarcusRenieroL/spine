/**
 * Sensitivity classification for file paths.
 *
 * Classifies a path against configured `sensitivePatterns` (RegExp list)
 * and returns a boolean plus the matched reason. Sensitive files still
 * appear in directory listings (so the UI can show a lock icon) but
 * must refuse to stream content without a valid unlock token.
 */

import type { DaemonConfig } from "../core/config.js";

export interface SensitivityResult {
  isSensitive: boolean;
  matchedPattern?: string;
  matchedReason?: string;
}

/**
 * Classify a path as sensitive or not based on the configured patterns.
 * The check is performed against the basename and the full path.
 */
export function classifySensitivity(
  path: string,
  config: Pick<DaemonConfig, "sensitivePatterns">,
): SensitivityResult {
  for (const pattern of config.sensitivePatterns) {
    if (pattern.test(path)) {
      return {
        isSensitive: true,
        matchedPattern: pattern.source,
        matchedReason: getReasonForPattern(pattern),
      };
    }
  }
  return { isSensitive: false };
}

/**
 * Human-readable reason for a matched sensitivity pattern.
 */
function getReasonForPattern(pattern: RegExp): string {
  const source = pattern.source;
  const lowerSource = source.toLowerCase();

  if (source.includes("\\.env")) return "Environment file";
  if (source.includes("id_rsa")) return "SSH private key";
  if (source.includes("\\.ssh")) return "SSH directory";
  if (source.includes("\\.aws")) return "AWS credentials directory";
  if (source.includes("secrets")) return "Secrets file";
  if (lowerSource.includes("credential") || lowerSource.includes("redentials"))
    return "Credentials file";
  if (lowerSource.includes("keystore")) return "Certificate/key file";
  if (source.includes("\\.(pem|key|p12|pfx)")) return "Certificate/key file";

  return "Matched sensitive pattern";
}
