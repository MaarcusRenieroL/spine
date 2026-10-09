import { describe, expect, it, vi } from "vitest";

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn().mockResolvedValue(null),
  setItemAsync: vi.fn().mockResolvedValue(undefined),
  deleteItemAsync: vi.fn().mockResolvedValue(undefined),
}));

import { normalizeDaemonUrl } from "../api";

describe("normalizeDaemonUrl", () => {
  it("returns empty string for blank inputs", () => {
    expect(normalizeDaemonUrl("")).toBe("");
    expect(normalizeDaemonUrl("   ")).toBe("");
  });

  it("prepends http:// and :8787 for bare IPv4 addresses and localhost", () => {
    expect(normalizeDaemonUrl("100.115.157.19")).toBe("http://100.115.157.19:8787");
    expect(normalizeDaemonUrl("localhost")).toBe("http://localhost:8787");
    expect(normalizeDaemonUrl("my-mac")).toBe("http://my-mac:8787");
  });

  it("preserves explicit ports, schemes, and strips trailing slashes", () => {
    expect(normalizeDaemonUrl("http://192.168.0.100:9000/")).toBe("http://192.168.0.100:9000");
    expect(normalizeDaemonUrl("https://mac.tailnet.ts.net///")).toBe("https://mac.tailnet.ts.net");
  });

  it("rejects non-HTTP schemes and malformed URLs", () => {
    expect(normalizeDaemonUrl("ftp://192.168.0.100:21")).toBe("");
    expect(normalizeDaemonUrl("javascript:alert(1)")).toBe("");
    expect(normalizeDaemonUrl("http://")).toBe("");
  });
});
