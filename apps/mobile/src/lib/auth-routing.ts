import type { OnboardingStep } from "../state/auth-store";

/** Where the first-run flow sends the user for each step. */
export const ONBOARDING_PATHS: Record<OnboardingStep, string> = {
  two_factor: "/setup/two-factor",
  recovery_key: "/setup/recovery-key",
  biometrics: "/setup/biometrics",
  rhythm: "/setup/rhythm",
  modules: "/setup/modules",
};

const PUBLIC_PATHS = new Set([
  "/welcome",
  "/sign-in",
  "/two-factor",
  "/forgot-password",
  "/reset-password",
  "/lock",
  "/setup/owner",
]);

/** Routes a fully signed-in user may open. Anything else redirects home. */
const AUTHENTICATED_PREFIXES = [
  "/settings",
  "/automations",
  "/inbox",
  "/vault",
  "/modules",
  "/setup/rhythm",
  "/setup/modules",
  "/sync-conflicts",
  "/emergency-kit",
];

export interface AuthRoutingState {
  hydrating: boolean;
  hasSession: boolean;
  locked: boolean;
  twoFactorPending: boolean;
  resetPending: boolean;
  onboardingStep: OnboardingStep | null;
}

/**
 * Single source of truth for navigation. Returns the path the router should
 * replace the current route with, or `null` when the current route is valid.
 *
 * Keeping this pure makes the whole auth/onboarding flow testable without a
 * device, and stops screens from having to know about each other.
 */
export function resolveRedirect(pathname: string, state: AuthRoutingState): string | null {
  if (state.hydrating) return null;

  if (!state.hasSession) {
    if (state.twoFactorPending) {
      return pathname === "/two-factor" ? null : "/two-factor";
    }
    if (state.resetPending) {
      return pathname === "/reset-password" ? null : "/reset-password";
    }
    if (PUBLIC_PATHS.has(pathname)) return null;
    return "/welcome";
  }

  if (state.locked) {
    return pathname === "/lock" ? null : "/lock";
  }

  if (state.onboardingStep) {
    const target = ONBOARDING_PATHS[state.onboardingStep];
    return pathname === target ? null : target;
  }

  if (pathname === "/" || AUTHENTICATED_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return null;
  }
  return "/";
}
