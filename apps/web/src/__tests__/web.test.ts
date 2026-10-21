import { SPINE_VERSION } from "@spine/types";
import { describe, expect, it } from "vitest";

describe("@spine/web", () => {
  it("resolves workspace version", () => {
    expect(SPINE_VERSION).toBe("1.0.0");
  });
});
