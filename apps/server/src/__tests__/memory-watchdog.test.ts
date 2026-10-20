import { describe, expect, it } from "vitest";
import { createApp } from "../index.js";
import { MemoryWatchdogWorker, getMemoryTelemetry } from "../workers/memory-watchdog-worker.js";

describe("MemoryWatchdogWorker & /health telemetry", () => {
  it("reports rss_mb, heap_used_mb, heap_total_mb, and memory_status", async () => {
    const ok = getMemoryTelemetry(10_000);
    expect(ok.memory_status).toBe("ok");
    expect(ok.rss_mb).toBeGreaterThan(0);

    const high = getMemoryTelemetry(1);
    expect(high.memory_status).toBe("high");

    const watchdog = new MemoryWatchdogWorker(10_000, 60_000);
    expect(watchdog.sample().memory_status).toBe("ok");
    watchdog.start();
    watchdog.stop();

    const app = createApp();
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const json = (await res.json()) as Record<string, unknown>;
    expect(json.status).toBe("ok");
    expect(typeof json.rss_mb).toBe("number");
    expect(typeof json.heap_used_mb).toBe("number");
    expect(typeof json.heap_total_mb).toBe("number");
    expect(typeof json.uptime_sec).toBe("number");
    expect(json.memory_status).toBe("ok");
  });
});
