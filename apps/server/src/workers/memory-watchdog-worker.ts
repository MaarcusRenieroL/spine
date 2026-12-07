import type { InProcessWorker } from "./index.js";

export interface MemoryTelemetry {
  rss_mb: number;
  heap_used_mb: number;
  heap_total_mb: number;
  uptime_sec: number;
  memory_status: "ok" | "high";
}

export function getMemoryTelemetry(thresholdMb = 220): MemoryTelemetry {
  const mem = process.memoryUsage();
  const rssMb = Math.round(mem.rss / (1024 * 1024));
  return {
    rss_mb: rssMb,
    heap_used_mb: Math.round(mem.heapUsed / (1024 * 1024)),
    heap_total_mb: Math.round(mem.heapTotal / (1024 * 1024)),
    uptime_sec: Math.round(process.uptime()),
    memory_status: rssMb > thresholdMb ? "high" : "ok",
  };
}

export class MemoryWatchdogWorker implements InProcessWorker {
  readonly name = "memory-watchdog";
  readonly intervalMs: number;
  private timer: ReturnType<typeof setInterval> | null = null;
  private peakRssMb = 0;

  constructor(
    private readonly thresholdMb = 220,
    intervalMs = 60_000,
  ) {
    this.intervalMs = intervalMs;
  }

  sample(): MemoryTelemetry {
    const telemetry = getMemoryTelemetry(this.thresholdMb);
    if (telemetry.rss_mb > this.peakRssMb) {
      this.peakRssMb = telemetry.rss_mb;
    }
    if (telemetry.memory_status === "high") {
      console.warn(
        `[memory-watchdog] High RSS ${telemetry.rss_mb} MB (threshold=${this.thresholdMb} MB, peak=${this.peakRssMb} MB, heap=${telemetry.heap_used_mb}/${telemetry.heap_total_mb} MB)`,
      );
    }
    return telemetry;
  }

  start(): void {
    if (this.timer) return;
    this.sample();
    this.timer = setInterval(() => {
      this.sample();
    }, this.intervalMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }
}
