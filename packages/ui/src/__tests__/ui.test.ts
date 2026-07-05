import { describe, expect, it } from "vitest";
import { SPINE_TOKENS, cn } from "../index.js";

describe("@spine/ui", () => {
  it("merges Tailwind classes and exports design tokens", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
    expect(SPINE_TOKENS.radius.md).toBe(8);
  });
});
