import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { loadServerConfig } from "../config.js";
import { createApp } from "../index.js";
import { requestLog } from "../request-log.js";

describe("request logging", () => {
  it("writes one line per request and never the query string", async () => {
    const lines: string[] = [];
    const app = new Hono();
    app.use("*", requestLog({ trustProxy: false, write: (line) => lines.push(line) }));
    app.get("/health", (c) => c.json({ status: "ok" }));

    const res = await app.request("/health?token=super-secret&state=abc");

    expect(res.status).toBe(200);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("GET");
    expect(lines[0]).toContain("/health");
    expect(lines[0]).toContain("200");
    expect(lines[0]).toContain('ua="');
    expect(lines[0]).not.toContain("super-secret");
    expect(lines[0]).not.toContain("state=");
  });

  it("records the handler status for non-2xx responses", async () => {
    const lines: string[] = [];
    const app = new Hono();
    app.use("*", requestLog({ trustProxy: false, write: (line) => lines.push(line) }));
    app.get("/missing", (c) => c.json({ error: "gone" }, 410));

    await app.request("/missing");

    expect(lines[0]).toContain("410");
  });

  it("answers unknown routes with JSON naming the path", async () => {
    const app = createApp({ config: loadServerConfig({ requestLog: false }) });

    const res = await app.request("/api/v1/does-not-exist");

    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toEqual({
      error: "No route for GET /api/v1/does-not-exist",
      code: "NOT_FOUND",
    });
  });
});
