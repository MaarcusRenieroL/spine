import { describe, expect, it, vi } from "vitest";

vi.mock("expo-constants", () => ({
  default: {
    expoConfig: null,
    expoGoConfig: null,
  },
}));

import { isLoopbackUrl, resolveDefaultServerUrl } from "../lib/server-url";

describe("server-url", () => {
  it("resolves LAN hostUri to port 3000", () => {
    expect(resolveDefaultServerUrl("192.168.1.25:8081")).toBe("http://192.168.1.25:3000");
    expect(resolveDefaultServerUrl("10.0.0.42:19000")).toBe("http://10.0.0.42:3000");
  });

  it("falls back to 127.0.0.1:3000 for loopback or missing hostUri", () => {
    expect(resolveDefaultServerUrl("localhost:8081")).toBe("http://127.0.0.1:3000");
    expect(resolveDefaultServerUrl("127.0.0.1:8081")).toBe("http://127.0.0.1:3000");
    expect(resolveDefaultServerUrl(undefined)).toBe("http://127.0.0.1:3000");
    expect(resolveDefaultServerUrl(null)).toBe("http://127.0.0.1:3000");
  });

  it("detects loopback URLs", () => {
    expect(isLoopbackUrl("http://127.0.0.1:3000")).toBe(true);
    expect(isLoopbackUrl("http://localhost:3000")).toBe(true);
    expect(isLoopbackUrl("http://192.168.1.25:3000")).toBe(false);
  });
});
