import { describe, expect, it } from "vitest";
import { formatMsToDateInput, parseDateInputToMs } from "./finance-metadata";

describe("finance-metadata date parsing", () => {
  it("parseDateInputToMs parses YYYY-MM-DD as local noon (round-trips with local formatter)", () => {
    const input = "2026-12-09";
    const ms = parseDateInputToMs(input);
    expect(ms).not.toBeNull();

    // Format back using local timezone - should yield the same date
    const formatted = formatMsToDateInput(ms!);
    expect(formatted).toBe(input);
  });

  it("parseDateInputToMs returns local noon epoch for YYYY-MM-DD input", () => {
    // For any timezone, local noon on 2026-12-09 should be 12:00 local time
    const ms = parseDateInputToMs("2026-12-09");
    expect(ms).not.toBeNull();
    const date = new Date(ms!);
    expect(date.getHours()).toBe(12);
    expect(date.getMinutes()).toBe(0);
    expect(date.getSeconds()).toBe(0);
    expect(date.getMilliseconds()).toBe(0);
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(11); // December (0-indexed)
    expect(date.getDate()).toBe(9);
  });

  it("parseDateInputToMs handles empty/whitespace input", () => {
    expect(parseDateInputToMs("")).toBeNull();
    expect(parseDateInputToMs("   ")).toBeNull();
  });

  it("parseDateInputToMs gracefully falls back for other valid date strings", () => {
    // ISO string with time should still parse (existing behavior)
    const isoInput = "2026-12-09T18:30:00";
    const ms = parseDateInputToMs(isoInput);
    expect(ms).not.toBeNull();
    expect(Number.isFinite(ms!)).toBe(true);
  });

  it("formatMsToDateInput formats local noon epoch back to YYYY-MM-DD", () => {
    // Local noon for 2026-12-09
    const localNoonMs = new Date(2026, 11, 9, 12, 0, 0, 0).getTime();
    const formatted = formatMsToDateInput(localNoonMs);
    expect(formatted).toBe("2026-12-09");
  });
});
