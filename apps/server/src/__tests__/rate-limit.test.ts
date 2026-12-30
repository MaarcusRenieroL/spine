import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { createRateLimiter, resolveClientIp } from "../modules/auth/rate-limit.js";

describe("rate-limit security", () => {
  it("uses right-most X-Forwarded-For IP when trustProxy is enabled", async () => {
    const app = new Hono();
    app.use("*", createRateLimiter({ windowMs: 60_000, max: 2, trustProxy: true }));
    app.get("/test", (c) => c.json({ ip: resolveClientIp(c, true) }));

    // Attacker spoofs leftmost IP across requests while proxy appends real IP 203.0.113.9
    const r1 = await app.request("/test", {
      headers: { "x-forwarded-for": "1.1.1.1, 203.0.113.9" },
    });
    expect(r1.status).toBe(200);
    expect(await r1.json()).toEqual({ ip: "203.0.113.9" });

    const r2 = await app.request("/test", {
      headers: { "x-forwarded-for": "8.8.8.8, 203.0.113.9" },
    });
    expect(r2.status).toBe(200);

    // Third attempt from same real IP must be rate-limited despite different spoofed prefix
    const r3 = await app.request("/test", {
      headers: { "x-forwarded-for": "9.9.9.9, 203.0.113.9" },
    });
    expect(r3.status).toBe(429);
  });
});
