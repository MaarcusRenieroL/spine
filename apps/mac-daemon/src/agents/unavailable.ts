/**
 * Null adapter for agents that are not installed on this machine.
 *
 * Reports available: false without throwing, never attempts to run.
 */

import type { AgentAdapter, AgentId, AgentStatus } from "./types.js";

/** Creates an unavailable adapter for the given agent ID. */
export function createUnavailableAdapter(id: AgentId, reason = "not installed"): AgentAdapter {
  const statusCache: AgentStatus = {
    id,
    available: false,
    rateLimited: false,
    rateLimitedUntil: null,
    lastError: reason,
    activeModel: null,
  };

  return {
    id,
    isAvailable: async () => false,
    status: async () => statusCache,
    run: async () => {
      throw new Error(`Agent ${id} is not available: ${reason}`);
    },
  };
}
