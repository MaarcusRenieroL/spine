import { describe, expect, it } from "vitest";
import { createRuntime } from "../runtime.js";
import { createDaemonApp, isDaemonTokenValid } from "../server.js";

describe("mac-daemon bearer token auth", () => {
  it("allows requests when authToken is unset and enforces Bearer token when set", async () => {
    const openApp = createDaemonApp(createRuntime({ authToken: "" }).deps);
    const openRes = await openApp.request("/api/v1/tasks");
    expect(openRes.status).toBe(200);

    const lockedApp = createDaemonApp(
      createRuntime({ authToken: "super-secret-daemon-token" }).deps,
    );

    const healthRes = await lockedApp.request("/healthz");
    expect(healthRes.status).toBe(200);

    const unauthRes = await lockedApp.request("/api/v1/tasks");
    expect(unauthRes.status).toBe(401);

    const wrongRes = await lockedApp.request("/api/v1/tasks", {
      headers: { authorization: "Bearer wrong-token" },
    });
    expect(wrongRes.status).toBe(401);

    const okRes = await lockedApp.request("/api/v1/tasks", {
      headers: { authorization: "Bearer super-secret-daemon-token" },
    });
    expect(okRes.status).toBe(200);
    expect(isDaemonTokenValid("abc", "abc")).toBe(true);
    expect(isDaemonTokenValid("abc", "ab")).toBe(false);
  });
});
