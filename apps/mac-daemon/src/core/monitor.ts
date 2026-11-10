/**
 * `/api/v1/monitor` health assembly.
 *
 * Split out from the route so the snapshot can be built and asserted without an
 * HTTP server, and so the WebSocket heartbeat can reuse the exact same code path.
 */

import type { AgentStatus, MonitorHealth } from "@spine/types";
import { MonitorHealthSchema } from "@spine/types";
import type { DaemonConfig } from "./config.js";
import { HOST_NAME } from "./config.js";
import type { DaemonStore } from "./store.js";
import type { TailscaleRunner } from "./tailscale.js";
import { readTailscaleState } from "./tailscale.js";

/** Set once at module load; the daemon's own uptime is measured from here. */
const DAEMON_STARTED_AT_MS = Date.now();

/** Battery on macOS requires ioreg; absent or non-macOS means null, not a guess. */
export async function readBattery(): Promise<{ charging: boolean | null; percent: number | null }> {
  if (process.platform !== "darwin") return { charging: null, percent: null };
  try {
    const { execFile } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const exec = promisify(execFile);
    const { stdout } = await exec("ioreg", ["-rc", "AppleSmartBattery"], { maxBuffer: 1 << 20 });
    const percent = /"CurrentCapacity" = (\d+)/.exec(stdout);
    const charging = /"IsCharging" = (Yes|No)/.exec(stdout);
    return {
      charging: charging ? charging[1] === "Yes" : null,
      percent: percent ? Number(percent[1]) : null,
    };
  } catch {
    return { charging: null, percent: null };
  }
}

export async function caffeinateActive(): Promise<boolean> {
  if (process.platform !== "darwin") return false;
  try {
    const { exec } = await import("node:child_process");
    const { promisify } = await import("node:util");
    const run = promisify(exec);
    // `-x` matches the process *name* exactly. `-f` would match any command
    // line containing the string and report a false positive.
    const { stdout } = await run("pgrep -x caffeinate", { maxBuffer: 1 << 16 });
    return stdout.trim().length > 0;
  } catch {
    return false;
  }
}

export async function buildMonitorHealth(input: {
  config: DaemonConfig;
  store: DaemonStore;
  agents: AgentStatus[];
  tailscale?: TailscaleRunner;
  /** Injected so tests need not wait on a real clock. */
  now?: () => number;
}): Promise<MonitorHealth> {
  const ts = await readTailscaleState(input.tailscale);
  const battery = await readBattery();
  const now = input.now?.() ?? Date.now();

  const health: MonitorHealth = {
    online: true,
    hostname: HOST_NAME,
    uptimeSeconds: Math.max(0, Math.round((now - DAEMON_STARTED_AT_MS) / 1000)),
    charging: battery.charging,
    batteryPercent: battery.percent,
    caffeinateActive: await caffeinateActive(),
    tailscaleConnected: ts.connected,
    tailscaleIp: ts.ip,
    agents: input.agents,
    activeTasks: input.store.countActiveTasks(),
  };

  // Validate against the shared schema so a drift fails here, not on the phone.
  const parsed = MonitorHealthSchema.safeParse(health);
  if (!parsed.success) {
    throw new Error(`monitor payload failed the shared schema: ${parsed.error.message}`);
  }
  return parsed.data;
}

/** No-op helper used by the heartbeat loop; kept for symmetry with readBattery. */
export function isLaptop(): boolean {
  return process.platform === "darwin";
}
