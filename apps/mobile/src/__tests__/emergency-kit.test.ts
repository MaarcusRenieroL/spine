import { describe, expect, it } from "vitest";
import {
  buildEmergencyKitHtml,
  buildEmergencyKitText,
  isValidRecoveryWordList,
  normalizeRecoveryWords,
} from "../lib/emergency-kit";

const base = {
  accountEmail: "owner@example.com",
  serverUrl: "https://spine.example.com",
  generatedAtMs: 1_700_000_000_000,
};

const words = Array.from({ length: 24 }, (_, i) => `word${i}`).map((w) => w.replace(/\d/g, "x"));

describe("emergency kit", () => {
  it("normalizes and validates a 24-word recovery key", () => {
    const parsed = normalizeRecoveryWords("  Alpha\nBravo   charlie ");
    expect(parsed).toEqual(["alpha", "bravo", "charlie"]);
    expect(isValidRecoveryWordList(parsed)).toBe(false);

    const valid = Array.from({ length: 24 }, () => "alpha");
    expect(isValidRecoveryWordList(valid)).toBe(true);
    expect(isValidRecoveryWordList(["Alpha", ...valid.slice(1)])).toBe(false);
  });

  it("omits the key from text and HTML when none is provided", () => {
    const input = { ...base, recoveryWords: [] };
    const text = buildEmergencyKitText(input);
    const html = buildEmergencyKitHtml(input);

    expect(text).toContain("VAULT RECOVERY KEY: not included");
    expect(text).not.toContain("word0");
    expect(html).toContain("Recovery Key not included");
    expect(html).toContain("owner@example.com");
    expect(html).toContain("https://spine.example.com");
  });

  it("prints the recovery words when provided", () => {
    const input = { ...base, recoveryWords: words };
    const text = buildEmergencyKitText(input);
    const html = buildEmergencyKitHtml(input);

    expect(text).toContain(words.join(" "));
    expect(html).toContain('class="words"');
    for (const word of words) {
      expect(html).toContain(word);
    }
  });

  it("escapes untrusted account values in the HTML", () => {
    const html = buildEmergencyKitHtml({
      ...base,
      accountEmail: "<script>alert(1)</script>",
      recoveryWords: [],
    });
    expect(html).not.toContain("<script>alert(1)</script>");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });
});
