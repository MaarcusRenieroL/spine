import { beforeEach, describe, expect, it, vi } from "vitest";

const localAuthMocks = vi.hoisted(() => ({
  hasHardwareAsync: vi.fn(),
  isEnrolledAsync: vi.fn(),
  authenticateAsync: vi.fn(),
}));

vi.mock("expo-local-authentication", () => localAuthMocks);

import { authenticateBiometric } from "../biometrics";

describe("biometrics", () => {
  beforeEach(() => {
    localAuthMocks.hasHardwareAsync.mockReset();
    localAuthMocks.isEnrolledAsync.mockReset();
    localAuthMocks.authenticateAsync.mockReset();
  });

  it("deduplicates concurrent biometric prompts so Android does not throw app_cancel", async () => {
    let resolvePrompt!: (v: { success: boolean }) => void;
    localAuthMocks.authenticateAsync.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePrompt = resolve;
        }),
    );

    const first = authenticateBiometric("Unlock Spine");
    const second = authenticateBiometric("Unlock Spine");

    resolvePrompt({ success: true });

    await expect(first).resolves.toEqual({ ok: true });
    await expect(second).resolves.toEqual({ ok: true });
    expect(localAuthMocks.authenticateAsync).toHaveBeenCalledTimes(1);
  });

  it("marks app_cancel, user_cancel, and system_cancel as cancelled with a human message", async () => {
    for (const code of ["app_cancel", "user_cancel", "system_cancel"]) {
      localAuthMocks.authenticateAsync.mockResolvedValueOnce({ success: false, error: code });
      const res = await authenticateBiometric("Unlock Spine");
      expect(res.ok).toBe(false);
      expect(res.cancelled).toBe(true);
      expect(res.error).not.toContain("app_cancel");
    }
  });

  it("returns non-cancelled error on lockout", async () => {
    localAuthMocks.authenticateAsync.mockResolvedValueOnce({ success: false, error: "lockout" });
    const res = await authenticateBiometric("Unlock Spine");
    expect(res).toEqual({
      ok: false,
      cancelled: false,
      error: "Too many failed attempts. Unlock with your device passcode.",
    });
  });
});
