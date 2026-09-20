import { describe, expect, it } from "vitest";
import {
  checkPasswordBreaches,
  createHibpRangeFetcher,
  lookupPasswordBreachCount,
  parseHibpRange,
  passwordHashParts,
} from "../vault/breach.js";
import { type WatchtowerInputItem, analyzeVaultHealth } from "../vault/watchtower.js";

describe("HIBP k-anonymity", () => {
  it("parses range responses and ignores zero/invalid counts", () => {
    const parsed = parseHibpRange(
      "0018A45C4D1DEF81644B54AB7F969B88D65:3\n00D4F6E8FA6EECAD2A3AA415EEC418D38EC:0\n\nBADLINE",
    );
    expect(parsed.get("0018A45C4D1DEF81644B54AB7F969B88D65")).toBe(3);
    expect(parsed.has("00D4F6E8FA6EECAD2A3AA415EEC418D38EC")).toBe(false);
  });

  it("only sends the five-character prefix and matches the suffix locally", async () => {
    const { prefix, suffix } = passwordHashParts("password");
    let requested = "";
    const count = await lookupPasswordBreachCount("password", async (rangePrefix) => {
      requested = rangePrefix;
      return `${suffix}:42\nAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA:1`;
    });
    expect(requested).toBe(prefix);
    expect(prefix).toHaveLength(5);
    expect(count).toBe(42);
  });

  it("deduplicates passwords and returns only breached entries", async () => {
    const seen: string[] = [];
    const result = await checkPasswordBreaches(["a", "a", "b", ""], async (rangePrefix) => {
      seen.push(rangePrefix);
      return "";
    });
    expect(seen).toHaveLength(2);
    expect(result.size).toBe(0);
  });

  it("builds a range fetcher that sends Add-Padding and checks status", async () => {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    const fetchImpl = (async (url: string, init?: { headers?: Record<string, string> }) => {
      calls.push({ url, headers: init?.headers ?? {} });
      return { ok: true, status: 200, text: async () => "SUFFIX:1" };
    }) as unknown as typeof fetch;

    const fetcher = createHibpRangeFetcher(fetchImpl, "https://example.test/range/");
    await expect(fetcher("ABCDE")).resolves.toBe("SUFFIX:1");
    expect(calls[0]?.url).toBe("https://example.test/range/ABCDE");
    expect(calls[0]?.headers["Add-Padding"]).toBe("true");
  });
});

describe("watchtower breach findings", () => {
  const item: WatchtowerInputItem = {
    id: "item-1",
    item_type: "LOGIN",
    expires_at_ms: null,
    rotation_due_at_ms: null,
    updated_at_ms: Date.now(),
    secret: {
      title: "GitHub",
      vault_name: "Personal",
      tags: [],
      notes: "",
      custom_fields: [],
      rotation_interval_days: null,
      password_updated_at_ms: Date.now(),
      username: "me",
      password: "correct horse battery staple",
      urls: ["https://github.com"],
      totp_secret: "JBSWY3DPEHPK3PXP",
    },
  };

  it("adds a critical finding when a password is breached", () => {
    const report = analyzeVaultHealth(
      [item],
      Date.now(),
      new Map([["correct horse battery staple", 12]]),
    );
    const finding = report.findings.find((f) => f.kind === "breached_password");
    expect(finding?.severity).toBe("critical");
    expect(finding?.message).toContain("12");
    expect(report.counts.critical).toBe(1);
  });

  it("does not add a breach finding when the map is empty", () => {
    const report = analyzeVaultHealth([item], Date.now(), new Map());
    expect(report.findings.some((f) => f.kind === "breached_password")).toBe(false);
  });
});
