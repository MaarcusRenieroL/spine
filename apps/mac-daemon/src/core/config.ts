/**
 * Daemon configuration.
 *
 * BIND HOST: defaults to the Tailscale interface only. The client sends no
 * credentials of any kind, so binding to 0.0.0.0 would expose command
 * execution on the host to the whole LAN. Set MAC_DAEMON_BIND=127.0.0.1 for
 * local-only development.
 */

import { hostname } from "node:os";

export interface DaemonConfig {
  port: number;
  bindHost: string;
  /** Directories offered as "projects". Falls back to cwd. */
  projectRoots: string[];
  /**
   * Roots the file browser may read. Everything else is refused.
   *
   * These are the ONLY directories exposed. Adding `~` here exposes .ssh,
   * .aws and every .env under the home directory — add narrow subdirectories
   * instead. See `src/__tests__/config-defaults.test.ts`.
   */
  fileReadRoots: string[];
  /** Paths whose basenames count as sensitive and need unlock. */
  sensitivePatterns: RegExp[];
  ollamaBaseUrl: string;
  agentTimeoutMs: number;
  unlockTtlSeconds: number;
  /** Optional SQLite path for persisting sessions, messages, tasks, and approvals. */
  dbPath?: string;
  /** Optional bearer token required on HTTP/WS calls when set via MAC_DAEMON_TOKEN. */
  authToken?: string;
}

function envInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? n : fallback;
}

function envList(name: string, fallback: string[]): string[] {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parts = raw
    .split(":")
    .map((p) => p.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : fallback;
}

export function loadDaemonConfig(overrides: Partial<DaemonConfig> = {}): DaemonConfig {
  const home = process.env.HOME ?? "/Users";
  return {
    port: envInt("MAC_DAEMON_PORT", 8787),
    // Default to loopback in dev; a real deployment passes the tailscale IP.
    bindHost: overrides.bindHost ?? process.env.MAC_DAEMON_BIND ?? "127.0.0.1",
    projectRoots: envList("MAC_DAEMON_PROJECT_ROOTS", [process.cwd()]),
    // Never default to `~`. Doing so puts .ssh, .aws, every .env and every
    // credential in scope, because the containment check correctly allows
    // anything inside a root. Roots are opt-in and explicit.
    fileReadRoots: envList("MAC_DAEMON_FILE_ROOTS", [`${home}/Desktop/projects`, `${home}/dev`]),
    sensitivePatterns: [
      /(^|\/)\.env($|\.)/i,
      /\.(pem|key|p12|pfx|keystore)$/i,
      /(^|\/)id_rsa/i,
      /(^|\/)\.ssh\//i,
      /(^|\/)\.aws\//i,
      /(^|\/)secrets?\.(json|ya?ml)$/i,
      /(^|\/)[Cc]redentials/i,
    ],
    ollamaBaseUrl: process.env.MAC_DAEMON_OLLAMA ?? "http://127.0.0.1:11434",
    agentTimeoutMs: envInt("MAC_DAEMON_AGENT_TIMEOUT_MS", 120_000),
    unlockTtlSeconds: envInt("MAC_DAEMON_UNLOCK_TTL_SECONDS", 300),
    dbPath: overrides.dbPath ?? process.env.MAC_DAEMON_DB_PATH ?? "",
    authToken: overrides.authToken ?? process.env.MAC_DAEMON_TOKEN ?? "",
    ...overrides,
  };
}

export const HOST_NAME = hostname();
