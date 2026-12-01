/**
 * Agent registry — builds and manages all agent adapters.
 *
 * Probes availability on demand, caches results with short TTL.
 * Returns only adapters that are currently available for routing.
 */

import type { DaemonConfig } from "../core/config.js";
import { type AgyAdapterDeps, createAgyAdapter } from "./agy.js";
import { type OllamaAdapterDeps, createOllamaAdapter } from "./ollama.js";
import type { AgentAdapter, AgentId, AgentStatus } from "./types.js";
import { createUnavailableAdapter } from "./unavailable.js";

/** Registry dependencies for testability. */
export interface RegistryDeps {
  /** Daemon configuration. */
  config: DaemonConfig;
  /** Override agy adapter deps (for testing). */
  agyDeps?: Partial<AgyAdapterDeps>;
  /** Override ollama adapter deps (for testing). */
  ollamaDeps?: Partial<OllamaAdapterDeps>;
}

/** All known agent IDs in priority order (first = preferred). */
export const ALL_AGENT_IDS: readonly AgentId[] = ["agy", "opencode", "gemini", "ollama"] as const;

/**
 * Creates the agent registry with all adapters.
 *
 * @param deps - Registry dependencies (config, optional adapter overrides)
 * @returns Map of agentId -> AgentAdapter
 */
export function createAgentRegistry(deps: RegistryDeps): Map<AgentId, AgentAdapter> {
  const { config, agyDeps, ollamaDeps } = deps;

  const registry = new Map<AgentId, AgentAdapter>();

  // agy - Antigravity CLI
  registry.set(
    "agy",
    createAgyAdapter({
      agentTimeoutMs: config.agentTimeoutMs,
      ...agyDeps,
    }),
  );

  // opencode - not installed on this machine
  registry.set("opencode", createUnavailableAdapter("opencode", "opencode CLI not found"));

  // gemini - not installed on this machine
  registry.set("gemini", createUnavailableAdapter("gemini", "gemini CLI not found"));

  // ollama - HTTP API
  registry.set(
    "ollama",
    createOllamaAdapter({
      baseUrl: config.ollamaBaseUrl,
      agentTimeoutMs: config.agentTimeoutMs,
      ...ollamaDeps,
    }),
  );

  return registry;
}

/**
 * Gets all agent statuses for the monitor health endpoint.
 *
 * @param registry - The agent registry
 * @returns Array of AgentStatus for all known agents
 */
export async function getAllAgentStatuses(
  registry: Map<AgentId, AgentAdapter>,
): Promise<AgentStatus[]> {
  const statuses: AgentStatus[] = [];

  for (const agentId of ALL_AGENT_IDS) {
    const adapter = registry.get(agentId);
    if (adapter) {
      try {
        const status = await adapter.status();
        statuses.push(status);
      } catch {
        // status() must never throw, but guard anyway
        statuses.push({
          id: agentId,
          available: false,
          rateLimited: false,
          rateLimitedUntil: null,
          lastError: "status() threw unexpectedly",
          activeModel: null,
        });
      }
    }
  }

  return statuses;
}

/**
 * Gets the first available agent, or a specific one if requested.
 *
 * @param registry - The agent registry
 * @param preferredAgent - Optional preferred agent ID
 * @returns The available adapter, or null if none available
 */
export async function getAvailableAgent(
  registry: Map<AgentId, AgentAdapter>,
  preferredAgent?: AgentId | null,
): Promise<AgentAdapter | null> {
  const candidates = preferredAgent ? [preferredAgent] : ALL_AGENT_IDS;

  for (const agentId of candidates) {
    const adapter = registry.get(agentId);
    if (adapter && (await adapter.isAvailable())) {
      return adapter;
    }
  }

  return null;
}

/**
 * Gets an adapter by ID (for direct routing).
 *
 * @param registry - The agent registry
 * @param agentId - The agent ID to retrieve
 * @returns The adapter, or undefined if not registered
 */
export function getAgentById(
  registry: Map<AgentId, AgentAdapter>,
  agentId: AgentId,
): AgentAdapter | undefined {
  return registry.get(agentId);
}
