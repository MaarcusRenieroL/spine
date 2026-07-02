import { describe, expect, it } from "vitest";
import { createApp } from "../index.js";
import { WorkerRegistry } from "../workers/index.js";

describe("@spine/server", () => {
  it("serves /health and registers in-process workers", async () => {
    const app = createApp();
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const json = (await res.json()) as { status: string };
    expect(json.status).toBe("ok");

    const registry = new WorkerRegistry();
    expect(registry.listNames()).toEqual([]);
  });
});
