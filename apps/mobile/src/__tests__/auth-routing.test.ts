import { describe, expect, it } from "vitest";
import { type AuthRoutingState, resolveRedirect } from "../lib/auth-routing";

const base: AuthRoutingState = {
  hydrating: false,
  hasSession: false,
  locked: false,
  twoFactorPending: false,
  resetPending: false,
  onboardingStep: null,
};

describe("auth routing", () => {
  it("waits for hydration", () => {
    expect(resolveRedirect("/anything", { ...base, hydrating: true })).toBeNull();
  });

  it("keeps signed-out users on welcome and public auth screens", () => {
    expect(resolveRedirect("/welcome", base)).toBeNull();
    expect(resolveRedirect("/sign-in", base)).toBeNull();
    expect(resolveRedirect("/forgot-password", base)).toBeNull();
    expect(resolveRedirect("/settings", base)).toBe("/welcome");
    expect(resolveRedirect("/vault", base)).toBe("/welcome");
    expect(resolveRedirect("/modules/finance", base)).toBe("/welcome");
    expect(resolveRedirect("/", base)).toBe("/welcome");
  });

  it("forces pending two-factor and password-reset tickets to their screens", () => {
    expect(resolveRedirect("/welcome", { ...base, twoFactorPending: true })).toBe("/two-factor");
    expect(resolveRedirect("/two-factor", { ...base, twoFactorPending: true })).toBeNull();
    expect(resolveRedirect("/welcome", { ...base, resetPending: true })).toBe("/reset-password");
    expect(resolveRedirect("/reset-password", { ...base, resetPending: true })).toBeNull();
  });

  it("locks a stored session behind biometrics", () => {
    const session = { ...base, hasSession: true, locked: true };
    expect(resolveRedirect("/", session)).toBe("/lock");
    expect(resolveRedirect("/lock", session)).toBeNull();
    expect(resolveRedirect("/lock", { ...session, locked: false })).toBe("/");
  });

  it("walks the first-run flow in order and ignores detours", () => {
    const session = { ...base, hasSession: true };
    expect(resolveRedirect("/welcome", { ...session, onboardingStep: "two_factor" })).toBe(
      "/setup/two-factor",
    );
    expect(
      resolveRedirect("/setup/two-factor", { ...session, onboardingStep: "two_factor" }),
    ).toBeNull();
    expect(resolveRedirect("/", { ...session, onboardingStep: "recovery_key" })).toBe(
      "/setup/recovery-key",
    );
    expect(resolveRedirect("/", { ...session, onboardingStep: "biometrics" })).toBe(
      "/setup/biometrics",
    );
    expect(resolveRedirect("/", { ...session, onboardingStep: "rhythm" })).toBe("/setup/rhythm");
    expect(resolveRedirect("/settings", { ...session, onboardingStep: "modules" })).toBe(
      "/setup/modules",
    );
  });

  it("allows authenticated destinations and sends everything else home", () => {
    const session = { ...base, hasSession: true };
    for (const path of [
      "/",
      "/automations",
      "/inbox",
      "/vault",
      "/modules/finance",
      "/settings",
      "/settings/password",
      "/setup/rhythm",
      "/setup/modules",
      "/sync-conflicts",
      "/emergency-kit",
    ]) {
      expect(resolveRedirect(path, session)).toBeNull();
    }
    expect(resolveRedirect("/welcome", session)).toBe("/");
    expect(resolveRedirect("/sign-in", session)).toBe("/");
    expect(resolveRedirect("/unknown", session)).toBe("/");
  });
});
