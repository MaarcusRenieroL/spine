import { describe, expect, it } from "vitest";
import { createTestTimestamp } from "../testing/index.js";
import { formatInr, parseInrToPaise, toDateKey, uuidv7 } from "../utils/index.js";

describe("@spine/core", () => {
  it("generates UUIDv7 and formats INR paise", () => {
    const ts = createTestTimestamp();
    expect(uuidv7(ts)).toMatch(/^[0-9a-f-]{36}$/);
    expect(parseInrToPaise(149.5)).toBe(14950);
    expect(formatInr(14950)).toContain("149.50");
    expect(toDateKey(ts)).toBe("2026-07-10");
  });
});
