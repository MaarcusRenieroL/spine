/**
 * Classifies a command into a route and the response shape the client expects.
 *
 * Pure and synchronous so it is fast on every request and testable without a
 * daemon. The client's `CommandResponseSchema` is a union of `files | info |
 * task`, so the route decides which variant comes back.
 */

import type { AgentId, TaskRoute } from "@spine/types";

export type ResponseKind = "files" | "info" | "task";

export interface RouteDecision {
  route: TaskRoute;
  responseKind: ResponseKind;
  /** Agent to prefer, or null to let the registry choose. */
  preferredAgent: AgentId | null;
  /** Human-readable reason, used for logs and approval summaries. */
  reason: string;
}

const FILE_SEARCH =
  /\b(find|locate|search|where is|where's|which file|look for|list all files|grep for)\b/i;
const CODE_RE =
  /\b(fix|implement|refactor|write|edit|add|create|build|test|debug|commit|branch|pr|pull request|function|component|bug|error|stack trace|typescript|javascript|python)\b/i;
const SYSTEM_RE =
  /\b(status|health|uptime|battery|disk|memory|cpu|load|monitor|how are you|whoami|hostname|ip address)\b/i;
const PRIVATE_RE = /\b(env|secret|credential|password|token|ssh|aws|keychain|private key|\.env)\b/i;

export function routeCommand(input: string, preferredAgent: AgentId | null = null): RouteDecision {
  const text = input.trim();
  const lower = text.toLowerCase();

  if (FILE_SEARCH.test(lower)) {
    return { route: "search", responseKind: "files", preferredAgent: null, reason: "file lookup" };
  }
  // Sensitive material is checked before code, because "show me the .env file"
  // is a private read even though it is not a coding task.
  if (PRIVATE_RE.test(lower)) {
    return {
      route: "local_private",
      responseKind: "task",
      preferredAgent: null,
      reason: "touches sensitive material",
    };
  }
  if (SYSTEM_RE.test(lower)) {
    return { route: "system", responseKind: "info", preferredAgent, reason: "host question" };
  }
  if (CODE_RE.test(lower)) {
    return { route: "coding", responseKind: "task", preferredAgent, reason: "coding work" };
  }
  return { route: "general", responseKind: "task", preferredAgent, reason: "general" };
}

/** Extracts the search term from a file-lookup phrase. */
export function extractSearchTerm(input: string): string {
  const text = input.trim();
  const stripped = text
    .replace(
      /^(please\s+)?(can you\s+)?(find|locate|search for|search|look for|where is|where's|grep for)\s+/i,
      "",
    )
    .replace(/\b(files?|file|anything|string|pattern)\s*$/i, "")
    .replace(/\?+$/, "")
    .trim();
  return stripped.length > 0 ? stripped : text;
}

/**
 * Picks the first available agent from `available`, honouring `preferred` when
 * it is present and usable. Returns null when nothing can run.
 */
export function chooseAgent(
  preferred: AgentId | null,
  available: readonly AgentId[],
): AgentId | null {
  if (preferred && available.includes(preferred)) return preferred;
  return available[0] ?? null;
}
