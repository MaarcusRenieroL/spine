/**
 * Tailscale state, read from the `tailscale` CLI.
 *
 * Everything here degrades to "not connected" — a daemon on a machine without
 * Tailscale must still boot and serve the rest of the API.
 */

import { execFile } from "node:child_process";
import { hostname } from "node:os";

export interface TailscaleRunner {
  run(args: string[]): Promise<{ stdout: string; code: number }>;
}

export function createTailscaleRunner(timeoutMs = 5_000): TailscaleRunner {
  return {
    run(args) {
      return new Promise((resolve) => {
        execFile("tailscale", args, { timeout: timeoutMs }, (error, stdout) => {
          const code =
            error && typeof (error as { code?: unknown }).code === "number"
              ? ((error as { code: number }).code as number)
              : error
                ? 1
                : 0;
          resolve({ stdout, code });
        });
      });
    },
  };
}

export interface TailscaleState {
  connected: boolean;
  ip: string | null;
}

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;

export async function readTailscaleState(
  runner: TailscaleRunner = createTailscaleRunner(),
): Promise<TailscaleState> {
  const ip = await runner.run(["ip", "-4"]);
  if (ip.code !== 0) return { connected: false, ip: null };
  const candidate = ip.stdout.trim().split("\n")[0]?.trim() ?? "";
  if (!IPV4.test(candidate)) return { connected: false, ip: null };
  return { connected: true, ip: candidate };
}

export function readHostname(): string {
  return hostname();
}
