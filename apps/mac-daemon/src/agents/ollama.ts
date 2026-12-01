/**
 * Ollama HTTP API adapter.
 *
 * Uses the Ollama /api/generate endpoint with streaming,
 * respects timeout and abort signals.
 */

import type {
  AgentAdapter,
  AgentId,
  AgentRunOptions,
  AgentRunResult,
  AgentStatus,
} from "./types.js";

/** Default Ollama base URL; can be overridden for testing. */
const DEFAULT_OLLAMA_BASE_URL = "http://127.0.0.1:11434";

/** Internal state for availability caching. */
interface AvailabilityCache {
  available: boolean;
  lastError: string | null;
  checkedAt: number;
  activeModel: string | null;
}

/** Dependencies injected for testability. */
export interface OllamaAdapterDeps {
  /** Base URL for Ollama API (e.g., http://127.0.0.1:11434). */
  baseUrl?: string;
  /** Global agent timeout in milliseconds. */
  agentTimeoutMs: number;
  /** Custom fetch function for testing (defaults to global fetch). */
  fetchFn?: typeof fetch;
}

/**
 * Creates an Ollama adapter with injected dependencies.
 *
 * @param deps - Injected dependencies (baseUrl, agentTimeoutMs, fetchFn)
 * @returns AgentAdapter for ollama
 */
export function createOllamaAdapter(deps: OllamaAdapterDeps): AgentAdapter {
  const baseUrl = deps.baseUrl ?? DEFAULT_OLLAMA_BASE_URL;
  const agentTimeoutMs = deps.agentTimeoutMs;
  const fetchFn = deps.fetchFn ?? fetch;

  let availabilityCache: AvailabilityCache | null = null;
  const CACHE_TTL_MS = 5_000; // 5 second TTL for availability checks

  async function probeAvailability(): Promise<{
    available: boolean;
    lastError: string | null;
    activeModel: string | null;
  }> {
    const now = Date.now();
    if (availabilityCache && now - availabilityCache.checkedAt < CACHE_TTL_MS) {
      return {
        available: availabilityCache.available,
        lastError: availabilityCache.lastError,
        activeModel: availabilityCache.activeModel,
      };
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2_000);

      const response = await fetchFn(`${baseUrl}/api/tags`, {
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (!response.ok) {
        const lastError = `Ollama /api/tags returned ${response.status}`;
        availabilityCache = { available: false, lastError, activeModel: null, checkedAt: now };
        return { available: false, lastError, activeModel: null };
      }

      const data = (await response.json()) as { models?: Array<{ name: string }> };
      const activeModel = data.models?.[0]?.name ?? null;
      availabilityCache = { available: true, lastError: null, activeModel, checkedAt: now };
      return { available: true, lastError: null, activeModel };
    } catch (error) {
      const lastError = error instanceof Error ? error.message : String(error);
      availabilityCache = { available: false, lastError, activeModel: null, checkedAt: now };
      return { available: false, lastError, activeModel: null };
    }
  }

  return {
    id: "ollama" as AgentId,

    isAvailable: async () => {
      const { available } = await probeAvailability();
      return available;
    },

    status: async () => {
      const { available, lastError, activeModel } = await probeAvailability();
      const status: AgentStatus = {
        id: "ollama" as AgentId,
        available,
        rateLimited: false,
        rateLimitedUntil: null,
        lastError,
        activeModel,
      };
      return status;
    },

    run: async (prompt: string, options: AgentRunOptions): Promise<AgentRunResult> => {
      const { signal } = options;
      let cancelled = false;
      let controller: AbortController | null = null;

      // Define abortHandler outside try/finally so it's accessible in both
      const abortHandler = () => {
        cancelled = true;
        controller?.abort();
      };

      const stream = (async function* () {
        let timeoutId: ReturnType<typeof setTimeout> | null = null;
        try {
          controller = new AbortController();

          signal?.addEventListener("abort", abortHandler);

          // Set up timeout
          timeoutId = setTimeout(() => {
            controller?.abort();
          }, agentTimeoutMs);

          const response = await fetchFn(`${baseUrl}/api/generate`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              model: availabilityCache?.activeModel || "llama3.2",
              prompt,
              stream: true,
            }),
            signal: controller.signal,
          });

          if (timeoutId) clearTimeout(timeoutId);
          signal?.removeEventListener("abort", abortHandler);

          if (!response.ok) {
            const errorText = await response.text().catch(() => "");
            throw new Error(`Ollama API error ${response.status}: ${errorText}`);
          }

          if (!response.body) {
            throw new Error("Ollama response has no body");
          }

          // Stream the response - Ollama sends NDJSON lines
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              if (cancelled) break;

              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() ?? "";

              for (const line of lines) {
                if (!line.trim()) continue;
                try {
                  const parsed = JSON.parse(line);
                  if (parsed.response) {
                    yield parsed.response;
                  }
                  if (parsed.done) {
                    return;
                  }
                } catch {
                  // Ignore parse errors for partial lines
                }
              }
            }

            // Handle any remaining buffer
            if (buffer.trim() && !cancelled) {
              try {
                const parsed = JSON.parse(buffer);
                if (parsed.response) {
                  yield parsed.response;
                }
              } catch {
                // Ignore
              }
            }
          } finally {
            reader.releaseLock();
          }
        } finally {
          if (timeoutId) clearTimeout(timeoutId);
          signal?.removeEventListener("abort", abortHandler);
        }
      })();

      return {
        stream,
        cancel: async () => {
          cancelled = true;
          controller?.abort();
        },
      };
    },
  };
}
