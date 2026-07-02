import { describe, expect, it } from "vitest";
import { MOBILE_APP_CONFIG } from "../config.js";

describe("@spine/mobile", () => {
  it("exports mobile app configuration", () => {
    expect(MOBILE_APP_CONFIG.name).toBe("Spine");
    expect(MOBILE_APP_CONFIG.offlineWalEnabled).toBe(true);
  });
});
