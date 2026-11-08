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

  // Regression: a bare Tailscale MagicDNS hostname has dots, so the old
  // `isIpOrLocal` check skipped it and the daemon port was never applied —
  // the URL silently pointed at port 80 instead of the daemon's 8787.
  it("applies the default daemon port to bare hostnames, not just bare IPs", () => {
    expect(normalizeDaemonUrl("macbook.tailnet-1.ts.net")).toBe(
      "http://macbook.tailnet-1.ts.net:8787",
    );
    expect(normalizeDaemonUrl("mac.tailnet.ts.net/")).toBe("http://mac.tailnet.ts.net:8787");
  });

  // Regression: the old scheme guard matched `host:port` and returned "" for it,
  // so the only manual workaround for the missing default port was un-typeable.
  it("accepts a bare hostname carrying an explicit port", () => {
    expect(normalizeDaemonUrl("macbook.tailnet-1.ts.net:8787")).toBe(
      "http://macbook.tailnet-1.ts.net:8787",
    );
    expect(normalizeDaemonUrl("192.168.0.100:9000")).toBe("http://192.168.0.100:9000");
  });

  it("still lets an explicit scheme decide its own port", () => {
    expect(normalizeDaemonUrl("https://mac.tailnet.ts.net")).toBe("https://mac.tailnet.ts.net");
    expect(normalizeDaemonUrl("http://100.64.1.5:8787")).toBe("http://100.64.1.5:8787");
  });
});
