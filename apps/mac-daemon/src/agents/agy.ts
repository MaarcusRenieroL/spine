/**
 * Antigravity (agy) CLI adapter.
 *
 * Spawns the `agy` binary as a subprocess, streams stdout chunks,
 * respects timeout and abort signals.
 */

import { type ChildProcess, spawn } from "node:child_process";
import type {
  AgentAdapter,
  AgentId,
  AgentRunOptions,
  AgentRunResult,
  AgentStatus,
} from "./types.js";

/** Default path to the agy binary; can be overridden for testing. */
const DEFAULT_AGY_PATH = "/Users/maarcusrenierol/.local/bin/agy";

/** Internal state for availability caching. */
interface AvailabilityCache {
  available: boolean;
  lastError: string | null;
  checkedAt: number;
}

/** Dependencies injected for testability. */
export interface AgyAdapterDeps {
  /** Path to the agy binary. */
  agyPath?: string;
  /** Global agent timeout in milliseconds. */
  agentTimeoutMs: number;
  /** Custom spawn function for testing (defaults to node:child_process.spawn). */
  spawnFn?: typeof spawn;
}

/**
 * Creates an agy adapter with injected dependencies.
 *
 * @param deps - Injected dependencies (agyPath, agentTimeoutMs, spawnFn)
 * @returns AgentAdapter for agy
 */
export function createAgyAdapter(deps: AgyAdapterDeps): AgentAdapter {
  const agyPath = deps.agyPath ?? DEFAULT_AGY_PATH;
  const agentTimeoutMs = deps.agentTimeoutMs;
  const spawnFn = deps.spawnFn ?? spawn;

  let availabilityCache: AvailabilityCache | null = null;
  const CACHE_TTL_MS = 5_000; // 5 second TTL for availability checks

  async function probeAvailability(): Promise<{ available: boolean; lastError: string | null }> {
    const now = Date.now();
    if (availabilityCache && now - availabilityCache.checkedAt < CACHE_TTL_MS) {
      return { available: availabilityCache.available, lastError: availabilityCache.lastError };
    }

    try {
      // Use `agy --version` as a cheap availability probe
      const result = await spawnAsync(agyPath, ["--version"], { timeout: 2_000, spawnFn });
      const available = result.code === 0;
      const lastError = available ? null : `agy exited with code ${result.code}: ${result.stderr}`;
      availabilityCache = { available, lastError, checkedAt: now };
      return { available, lastError };
    } catch (error) {
      const lastError = error instanceof Error ? error.message : String(error);
      availabilityCache = { available: false, lastError, checkedAt: now };
      return { available: false, lastError };
    }
  }

  return {
    id: "agy" as AgentId,

    isAvailable: async () => {
      const { available } = await probeAvailability();
      return available;
    },

    status: async () => {
      const { available, lastError } = await probeAvailability();
      const status: AgentStatus = {
        id: "agy" as AgentId,
        available,
        rateLimited: false,
        rateLimitedUntil: null,
        lastError,
        activeModel: available ? "antigravity" : null,
      };
      return status;
    },

    run: async (prompt: string, options: AgentRunOptions): Promise<AgentRunResult> => {
      const { signal, conversationId } = options;

      const args = ["chat"];
      if (conversationId) {
        args.push("--conversation", conversationId);
      }
      args.push(prompt);

      let child: ChildProcess | null = null;
      let cancelled = false;

      // Define abortHandler outside try/finally so it's accessible in both
      const abortHandler = () => {
        cancelled = true;
        if (child && !child.killed) {
          child.kill("SIGTERM");
          // Force kill after 1 second if still alive
          setTimeout(() => {
            if (child && !child.killed) {
              child.kill("SIGKILL");
            }
          }, 1_000);
        }
      };

      const stream = (async function* () {
        let timeoutId: ReturnType<typeof setTimeout> | null = null;
        try {
          child = spawnFn(agyPath, args, {
            stdio: ["ignore", "pipe", "pipe"],
            env: { ...process.env, TERM: "dumb" },
          });

          if (!child.stdout || !child.stderr) {
            throw new Error("Failed to spawn agy: stdio not configured");
          }

          signal?.addEventListener("abort", abortHandler);

          // Set up timeout
          timeoutId = setTimeout(() => {
            if (child && !child.killed) {
              child.kill("SIGTERM");
              setTimeout(() => {
                if (child && !child.killed) {
                  child.kill("SIGKILL");
                }
              }, 1_000);
            }
          }, agentTimeoutMs);

          // Stream stdout chunks
          for await (const chunk of readStreamChunks(child.stdout)) {
            if (cancelled) break;
            yield chunk;
          }

          // Wait for process to exit
          const exitCode = await waitForExit(child);
          if (timeoutId) clearTimeout(timeoutId);
          signal?.removeEventListener("abort", abortHandler);

          if (exitCode !== 0 && !cancelled) {
            const stderr = await collectStderr(child);
            throw new Error(`agy exited with code ${exitCode}: ${stderr}`);
          }
        } finally {
          if (timeoutId) clearTimeout(timeoutId);
          if (child && !child.killed) {
            child.kill("SIGKILL");
          }
          signal?.removeEventListener("abort", abortHandler);
        }
      })();

      return {
        stream,
        cancel: async () => {
          cancelled = true;
          if (child && !child.killed) {
            child.kill("SIGTERM");
            await waitForExit(child);
          }
        },
      };
    },
  };
}

/** Spawns a process and returns { code, stdout, stderr } with timeout. */
async function spawnAsync(
  command: string,
  args: string[],
  options: { timeout: number; spawnFn: typeof spawn },
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = options.spawnFn(command, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";

    const timeoutId = setTimeout(() => {
      child.kill("SIGTERM");
      setTimeout(() => child.kill("SIGKILL"), 500);
      reject(new Error(`Command timed out after ${options.timeout}ms`));
    }, options.timeout);

    child.stdout?.on("data", (data) => {
      stdout += data.toString();
    });
    child.stderr?.on("data", (data) => {
      stderr += data.toString();
    });

    child.on("error", (err) => {
      clearTimeout(timeoutId);
      reject(err);
    });

    child.on("close", (code) => {
      clearTimeout(timeoutId);
      resolve({ code, stdout, stderr });
    });
  });
}

/** Reads a readable stream and yields string chunks. */
async function* readStreamChunks(stream: NodeJS.ReadableStream): AsyncIterable<string> {
  for await (const chunk of stream) {
    yield chunk.toString();
  }
}

/** Waits for a child process to exit and returns the exit code. */
function waitForExit(child: ChildProcess): Promise<number | null> {
  return new Promise((resolve) => {
    child.on("close", (code) => resolve(code));
    child.on("error", () => resolve(null));
  });
}

/** Collects all stderr from a child process. */
async function collectStderr(child: ChildProcess): Promise<string> {
  return new Promise((resolve) => {
    let stderr = "";
    child.stderr?.on("data", (data) => {
      stderr += data.toString();
    });
    child.on("close", () => resolve(stderr));
    child.on("error", () => resolve(stderr));
  });
}
