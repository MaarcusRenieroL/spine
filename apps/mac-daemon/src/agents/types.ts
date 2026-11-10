/**
 * Internal agent interface for the Mac daemon.
 *
 * This defines the contract that all agent adapters must implement.
 * The wire protocol types (AgentId, AgentStatus, etc.) come from @spine/types.
 */

import type { AgentId, AgentStatus } from "@spine/types";

/** Re-export wire protocol types for convenience. */
export type { AgentId, AgentStatus } from "@spine/types";

/** Options passed to an agent run. */
export interface AgentRunOptions {
  /** Optional conversation ID for agents that support continuity (e.g., agy). */
  conversationId?: string;
  /** Optional project context for the agent. */
  projectPath?: string;
  /** Abort signal for cancellation. */
  signal?: AbortSignal;
}

/** Result of an agent run — streamed chunks and optional final metadata. */
export interface AgentRunResult {
  /** Async iterable yielding output chunks as plain strings. */
  stream: AsyncIterable<string>;
  /** Optional cleanup/cancel function. */
  cancel?: () => Promise<void>;
}

/**
 * Core agent adapter interface.
 *
 * All methods must be non-throwing for availability/status checks.
 * Run methods return async iterables for streaming.
 */
export interface AgentAdapter {
  /** The agent's unique identifier (matches AgentIdSchema). */
  readonly id: AgentId;

  /**
   * Cheap availability probe with short TTL caching.
   * Must never throw — return { available: false, lastError: "..." } on failure.
   */
  isAvailable(): Promise<boolean>;

  /**
   * Detailed status for the monitor/health endpoint.
   * Must validate against AgentStatusSchema from @spine/types.
   * Must never throw.
   */
  status(): Promise<AgentStatus>;

  /**
   * Run the agent with a prompt, streaming output chunks.
   * Respects the provided AbortSignal and the global agentTimeoutMs.
   * Must not buffer the entire response — yield chunks as they arrive.
   */
  run(prompt: string, options: AgentRunOptions): Promise<AgentRunResult>;
}

/** Factory type for creating agents with injected dependencies. */
export type AgentFactory<Deps = unknown> = (deps: Deps) => AgentAdapter;
