import { describe, expect, it } from "vitest";
import { getEnforcementBridge } from "../lib/enforcement";

describe("enforcement bridge", () => {
  it("reports the truthful in-app-only capability until a native module exists", async () => {
    const bridge = getEnforcementBridge();
    const status = await bridge.status();
    expect(status.mode).toBe("in_app");
    expect(status.osAvailable).toBe(false);
    expect(status.notice).toContain("SPINE-1.3.x");
    expect(await bridge.apply("alert_1")).toBe(false);
    await expect(bridge.clear("alert_1")).resolves.toBeUndefined();
  });
});
