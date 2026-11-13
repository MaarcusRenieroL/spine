import {
  type BlockerSummary,
  type LocalEntityRecord,
  SAFETY_WHITELIST_PACKAGES,
  getBlockerRulePayload,
  getFocusSessionPayload,
  isSafetyWhitelisted,
} from "@spine/core";
import type { BlockingAlertRecord } from "@spine/types";
import { type NativeBlockerPolicy, syncBlockerPolicy } from "../../modules/spine-blocker";

const INR_PATTERN = /(₹|rs\.?|inr)\s*[\d,]+(\.\d+)?/gi;

function sanitizeTitle(rawText: string, fallback: string): string {
  const cleaned = rawText.replace(INR_PATTERN, "[redacted]").replace(/\s+/g, " ").trim();
  if (!cleaned) return fallback;
  return cleaned.length > 80 ? `${cleaned.slice(0, 77)}...` : cleaned;
}

const DEFAULT_ADULT_DOMAINS = [
  "pornhub.com",
  "xvideos.com",
  "xnxx.com",
  "xhamster.com",
  "redtube.com",
  "youporn.com",
];

export interface BlockerSyncInput {
  blocker: BlockerSummary | null;
  activeHardBlock: BlockingAlertRecord | null;
  activeFocusSession: LocalEntityRecord | null;
  nowMs?: number;
}

/**
 * Projects Spine's Blocking Alert, Focus Session, and App Blocker rules into
 * the native OS enforcement policy. Always preserves the Safety Whitelist.
 */
export function buildNativeBlockerPolicy(input: BlockerSyncInput): NativeBlockerPolicy {
  const nowMs = input.nowMs ?? Date.now();
  const blocker = input.blocker;
  const allowRule = blocker?.allowlistRule ? getBlockerRulePayload(blocker.allowlistRule) : null;
  const reelsRule = blocker?.reelsRule ? getBlockerRulePayload(blocker.reelsRule) : null;
  const nsfwRule = blocker?.nsfwRule ? getBlockerRulePayload(blocker.nsfwRule) : null;

  const focusPayload = input.activeFocusSession
    ? getFocusSessionPayload(input.activeFocusSession)
    : null;
  const strictFocusActive =
    focusPayload !== null &&
    (focusPayload.status === "RUNNING" || focusPayload.status === "PAUSED") &&
    focusPayload.strict_lock;

  const hardBlockActive =
    input.activeHardBlock !== null && input.activeHardBlock.status === "ACTIVE";

  const customAllowed = (allowRule?.allowed_apps ?? [])
    .map((pkg) => pkg.trim().toLowerCase())
    .filter(Boolean);
  const safetyPackages = Array.isArray(SAFETY_WHITELIST_PACKAGES) ? SAFETY_WHITELIST_PACKAGES : [];
  const allowedPackages = Array.from(
    new Set([...safetyPackages.map((p) => p.toLowerCase()), "com.spine.app", ...customAllowed]),
  );

  const safeCheck = typeof isSafetyWhitelisted === "function" ? isSafetyWhitelisted : () => false;
  const appLimits = (blocker?.appLimits ?? [])
    .map((record) => getBlockerRulePayload(record))
    .filter((p) => p.is_enabled && p.package_or_domain && (p.daily_cap_mins ?? 0) > 0)
    .filter((p) => !safeCheck(p.package_or_domain ?? ""))
    .map((p) => ({
      packageOrDomain: (p.package_or_domain ?? "").trim().toLowerCase(),
      dailyCapMins: p.daily_cap_mins ?? 0,
    }));

  const nsfwEnabled = nsfwRule?.is_enabled ?? false;
  const nsfwKeywords = nsfwEnabled
    ? (nsfwRule?.nsfw_keywords ?? []).map((k) => k.trim().toLowerCase()).filter(Boolean)
    : [];

  return {
    hardBlockActive,
    hardBlockTitle: hardBlockActive
      ? sanitizeTitle(input.activeHardBlock?.title ?? "Action Gate", "Action Gate")
      : null,
    strictFocusActive,
    allowlistEnabled: allowRule?.is_enabled ?? false,
    allowedPackages,
    graceExhausted: (blocker?.remainingGraceMins ?? 1) <= 0,
    earnToUnlockBlocked: Boolean(blocker?.earnToUnlockEnabled) && !blocker?.earnToUnlockSatisfied,
    appLimits,
    reelsBlockerEnabled: reelsRule?.is_enabled ?? false,
    nsfwBlockerEnabled: nsfwEnabled,
    nsfwKeywords,
    blockedDomains: nsfwEnabled ? DEFAULT_ADULT_DOMAINS : [],
    antiTamperLockUntilMs: blocker?.antiTamperLockUntilMs ?? null,
    updatedAtMs: nowMs,
  };
}

export async function syncBlockerToNative(): Promise<void> {
  const [{ useFocusStore }, { useAlertStore }] = await Promise.all([
    import("../state/focus-store"),
    import("../state/alert-store"),
  ]);

  const policy = buildNativeBlockerPolicy({
    blocker: useFocusStore.getState().blocker,
    activeHardBlock: useAlertStore.getState().activeHardBlock,
    activeFocusSession: useFocusStore.getState().activeSession,
  });

  await syncBlockerPolicy(policy);
}
