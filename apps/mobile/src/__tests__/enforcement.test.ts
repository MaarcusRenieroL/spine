import { afterEach, describe, expect, it, vi } from "vitest";
import { getEnforcementBridge } from "../lib/enforcement";

vi.mock("../../modules/spine-blocker", () => ({
  getBlockerPermissionsStatus: vi.fn(() => ({
    supported: false,
    accessibilityEnabled: false,
    overlayEnabled: false,
    usageStatsEnabled: false,
    deviceAdminEnabled: false,
    dnsVpnActive: false,
  })),
  syncBlockerPolicy: vi.fn(async () => false),
}));

vi.mock("../lib/blocker-sync", () => ({
  syncBlockerToNative: vi.fn(async () => {}),
}));

describe("enforcement bridge", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("reports in-app-only capability when native accessibility is not enabled", async () => {
    const bridge = getEnforcementBridge();
    const status = await bridge.status();
    expect(status.mode).toBe("in_app");
    expect(status.osAvailable).toBe(false);
    expect(status.notice).toContain("Spine");
    expect(await bridge.apply("alert_1")).toBe(false);
    await expect(bridge.clear("alert_1")).resolves.toBeUndefined();
  });

  it("reports os mode when native accessibility is enabled", async () => {
    const blockerMod = await import("../../modules/spine-blocker");
    vi.mocked(blockerMod.getBlockerPermissionsStatus).mockReturnValueOnce({
      supported: true,
      accessibilityEnabled: true,
      overlayEnabled: true,
      usageStatsEnabled: false,
      deviceAdminEnabled: false,
      dnsVpnActive: false,
    });
    vi.mocked(blockerMod.getBlockerPermissionsStatus).mockReturnValueOnce({
      supported: true,
      accessibilityEnabled: true,
      overlayEnabled: true,
      usageStatsEnabled: false,
      deviceAdminEnabled: false,
      dnsVpnActive: false,
    });

    const bridge = getEnforcementBridge();
    const status = await bridge.status();
    expect(status.mode).toBe("os");
    expect(status.osAvailable).toBe(true);
    expect(status.notice).toContain("Safety Whitelist");
    expect(await bridge.apply("alert_1")).toBe(true);
  });
});
