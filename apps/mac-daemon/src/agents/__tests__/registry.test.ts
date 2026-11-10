/**
 * Tests for the agent registry and adapters.
 *
 * Uses dependency injection to avoid touching real filesystem/network.
 */

import type { AgentId, AgentStatus } from "@spine/types";
import { AgentStatusSchema } from "@spine/types";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DaemonConfig } from "../../core/config";
import { createAgyAdapter } from "../agy";
import { createOllamaAdapter } from "../ollama";
import {
  ALL_AGENT_IDS,
  createAgentRegistry,
  getAllAgentStatuses,
  getAvailableAgent,
} from "../registry";
import { createUnavailableAdapter } from "../unavailable";

// Test utilities
const createMockConfig = (overrides: Partial<DaemonConfig> = {}): DaemonConfig => ({
  port: 8787,
  bindHost: "127.0.0.1",
  projectRoots: ["/tmp"],
  fileReadRoots: ["/tmp"],
  sensitivePatterns: [],
  ollamaBaseUrl: "http://127.0.0.1:11434",
  agentTimeoutMs: 5000,
  unlockTtlSeconds: 300,
  ...overrides,
});

// Helper to create a mock child process that emits events properly
function createMockChild(
  options: {
    exitCode?: number;
    stdoutChunks?: Uint8Array[];
    stderrChunks?: Uint8Array[];
    shouldHang?: boolean;
    autoClose?: boolean; // automatically emit close after a tick
  } = {},
): {
  child: {
    stdout: NodeJS.ReadableStream & { [Symbol.asyncIterator]: () => AsyncIterable<Uint8Array> };
    stderr: NodeJS.ReadableStream;
    on: ReturnType<typeof vi.fn>;
    killed: boolean;
    kill: ReturnType<typeof vi.fn>;
  };
  emitClose: (code: number) => void;
  emitError: (err: Error) => void;
} {
  const {
    exitCode = 0,
    stdoutChunks = [],
    stderrChunks = [],
    shouldHang = false,
    autoClose = true,
  } = options;

  let closeCallback: ((code: number) => void) | null = null;
  let errorCallback: ((err: Error) => void) | null = null;

  const killFn = vi.fn(function (this: { killed: boolean }) {
    this.killed = true;
    if (closeCallback) closeCallback(1); // killed processes exit with non-zero
  });

  const onFn = vi.fn((event: string, cb: ((code: number) => void) | ((err: Error) => void)) => {
    if (event === "close") closeCallback = cb as (code: number) => void;
    if (event === "error") errorCallback = cb as (err: Error) => void;
  });

  const stdout = {
    on: vi.fn(),
    [Symbol.asyncIterator]: async function* () {
      if (shouldHang) {
        await new Promise(() => {}); // never resolves
        return;
      }
      for (const chunk of stdoutChunks) {
        yield chunk;
      }
    },
  } as unknown as NodeJS.ReadableStream & {
    [Symbol.asyncIterator]: () => AsyncIterable<Uint8Array>;
  };

  const stderr = {
    on: vi.fn((event: string, cb: (chunk: Uint8Array) => void) => {
      if (event === "data" && stderrChunks.length > 0) {
        setTimeout(() => {
          for (const chunk of stderrChunks) cb(chunk);
        }, 0);
      }
    }),
  } as unknown as NodeJS.ReadableStream;

  const child = {
    stdout,
    stderr,
    on: onFn,
    killed: false,
    kill: killFn,
  };

  // Auto-emit close event on next tick if enabled
  if (autoClose) {
    setTimeout(() => {
      if (closeCallback) closeCallback(exitCode);
    }, 0);
  }

  return {
    child,
    emitClose: (code: number) => {
      if (closeCallback) closeCallback(code);
    },
    emitError: (err: Error) => {
      if (errorCallback) errorCallback(err);
    },
  };
}

describe("createUnavailableAdapter", () => {
  it("reports available: false without throwing", async () => {
    const adapter = createUnavailableAdapter("opencode", "not installed");
    const available = await adapter.isAvailable();
    expect(available).toBe(false);
  });

  it("status() returns valid AgentStatus with available: false", async () => {
    const adapter = createUnavailableAdapter("gemini", "gemini CLI not found");
    const status = await adapter.status();

    // Validate against the wire protocol schema
    const parsed = AgentStatusSchema.safeParse(status);
    expect(parsed.success).toBe(true);

    expect(status.id).toBe("gemini");
    expect(status.available).toBe(false);
    expect(status.lastError).toBe("gemini CLI not found");
    expect(status.activeModel).toBeNull();
  });

  it("run() throws with descriptive error", async () => {
    const adapter = createUnavailableAdapter("opencode", "not installed");
    await expect(adapter.run("test", {})).rejects.toThrow(
      "Agent opencode is not available: not installed",
    );
  });
});

describe("createAgyAdapter", () => {
  let mockSpawn: ReturnType<typeof vi.fn>;
  let deps: { agyPath: string; agentTimeoutMs: number; spawnFn: typeof mockSpawn };

  beforeEach(() => {
    mockSpawn = vi.fn();
    deps = {
      agyPath: "/fake/agy",
      agentTimeoutMs: 5000,
      spawnFn: mockSpawn,
    };
  });

  it("isAvailable returns true when agy --version succeeds", async () => {
    const { child, emitClose } = createMockChild({ exitCode: 0 });
    mockSpawn.mockReturnValue(child);

    const adapter = createAgyAdapter(deps);
    const available = await adapter.isAvailable();

    expect(available).toBe(true);
    emitClose(0); // cleanup
  });

  it("isAvailable returns false when agy --version fails", async () => {
    const { child, emitClose } = createMockChild({ exitCode: 1 });
    mockSpawn.mockReturnValue(child);

    const adapter = createAgyAdapter(deps);
    const available = await adapter.isAvailable();

    expect(available).toBe(false);
    emitClose(1);
  });

  it("isAvailable returns false when spawn throws (missing binary)", async () => {
    mockSpawn.mockImplementation(() => {
      throw new Error("ENOENT: no such file or directory");
    });

    const adapter = createAgyAdapter(deps);
    const available = await adapter.isAvailable();
    expect(available).toBe(false);
  });

  it("status() validates against AgentStatusSchema", async () => {
    const { child, emitClose } = createMockChild({ exitCode: 0 });
    mockSpawn.mockReturnValue(child);

    const adapter = createAgyAdapter(deps);
    const status = await adapter.status();

    const parsed = AgentStatusSchema.safeParse(status);
    expect(parsed.success).toBe(true);
    expect(status.id).toBe("agy");
    emitClose(0);
  });

  it("run() passes args as array, not shell string", async () => {
    let capturedArgs: string[] | null = null;

    const { child, emitClose } = createMockChild({
      stdoutChunks: [new TextEncoder().encode("hello"), new TextEncoder().encode(" world")],
      exitCode: 0,
    });
    mockSpawn.mockImplementation((cmd, args) => {
      capturedArgs = args;
      return child;
    });

    const adapter = createAgyAdapter(deps);
    const { stream } = await adapter.run("test prompt", { conversationId: "conv-123" });

    // Consume the stream
    for await (const _chunk of stream) {
    }

    expect(capturedArgs).toEqual(["chat", "--conversation", "conv-123", "test prompt"]);
    expect(mockSpawn).toHaveBeenCalledWith(
      "/fake/agy",
      ["chat", "--conversation", "conv-123", "test prompt"],
      expect.any(Object),
    );
    emitClose(0);
  });

  it("run() respects timeout and kills child", async () => {
    let childKillSpy: ReturnType<typeof vi.fn> | null = null;

    // Create a child that yields chunks slowly, allowing timeout to fire between chunks
    const { child, emitClose } = createMockChild({
      stdoutChunks: [new TextEncoder().encode("chunk1"), new TextEncoder().encode("chunk2")],
      exitCode: 0,
      autoClose: false, // We'll manually control close
    });
    childKillSpy = child.kill;
    mockSpawn.mockReturnValue(child);

    const shortTimeoutDeps = { ...deps, agentTimeoutMs: 100 };
    const adapter = createAgyAdapter(shortTimeoutDeps);

    const { stream } = await adapter.run("test", {});

    // Consume first chunk quickly
    const iterator = stream[Symbol.asyncIterator]();
    await iterator.next(); // Get first chunk

    // Wait for timeout to fire and kill the child
    await new Promise((r) => setTimeout(r, 300));

    expect(childKillSpy).toHaveBeenCalled();
    expect(child.killed).toBe(true);

    // Clean up
    emitClose(1);
  });

  it("run() respects abort signal", async () => {
    let childKillSpy: ReturnType<typeof vi.fn> | null = null;

    const { child, emitClose } = createMockChild({
      stdoutChunks: [new TextEncoder().encode("chunk1"), new TextEncoder().encode("chunk2")],
      exitCode: 0,
      autoClose: false,
    });
    childKillSpy = child.kill;
    mockSpawn.mockReturnValue(child);

    const adapter = createAgyAdapter(deps);
    const controller = new AbortController();
    const { stream } = await adapter.run("test", { signal: controller.signal });

    // Consume first chunk
    const iterator = stream[Symbol.asyncIterator]();
    await iterator.next();

    // Abort
    controller.abort();

    // Give time for abort to propagate
    await new Promise((r) => setTimeout(r, 100));

    expect(childKillSpy).toHaveBeenCalled();
    expect(child.killed).toBe(true);

    // Clean up
    emitClose(1);
  });
});

describe("createOllamaAdapter", () => {
  let mockFetch: ReturnType<typeof vi.fn>;
  let deps: { baseUrl: string; agentTimeoutMs: number; fetchFn: typeof mockFetch };

  beforeEach(() => {
    mockFetch = vi.fn();
    deps = {
      baseUrl: "http://localhost:11434",
      agentTimeoutMs: 5000,
      fetchFn: mockFetch,
    };
  });

  it("isAvailable returns true when /api/tags succeeds", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ models: [{ name: "llama3.2" }] }),
    });

    const adapter = createOllamaAdapter(deps);
    const available = await adapter.isAvailable();
    expect(available).toBe(true);
  });

  it("isAvailable returns false when /api/tags fails", async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      status: 500,
    });

    const adapter = createOllamaAdapter(deps);
    const available = await adapter.isAvailable();
    expect(available).toBe(false);
  });

  it("isAvailable returns false when fetch throws (network error)", async () => {
    mockFetch.mockRejectedValue(new Error("ECONNREFUSED"));

    const adapter = createOllamaAdapter(deps);
    const available = await adapter.isAvailable();
    expect(available).toBe(false);
  });

  it("status() validates against AgentStatusSchema", async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ models: [{ name: "llama3.2" }] }),
    });

    const adapter = createOllamaAdapter(deps);
    const status = await adapter.status();

    const parsed = AgentStatusSchema.safeParse(status);
    expect(parsed.success).toBe(true);
    expect(status.id).toBe("ollama");
    expect(status.activeModel).toBe("llama3.2");
  });

  it("run() streams response chunks from NDJSON", async () => {
    const chunks = [
      '{"response":"Hello"}\n',
      '{"response":" world"}\n',
      '{"response":"!","done":true}\n',
    ];
    let chunkIndex = 0;

    mockFetch.mockResolvedValue({
      ok: true,
      body: {
        getReader: () => ({
          read: async () => {
            if (chunkIndex >= chunks.length) return { done: true, value: undefined };
            const value = new TextEncoder().encode(chunks[chunkIndex++]);
            return { done: false, value };
          },
          releaseLock: vi.fn(),
        }),
      },
    });

    const adapter = createOllamaAdapter(deps);
    const { stream } = await adapter.run("test prompt", {});

    const results: string[] = [];
    for await (const chunk of stream) {
      results.push(chunk);
    }

    expect(results).toEqual(["Hello", " world", "!"]);
  });

  it("run() respects timeout and aborts fetch", async () => {
    const abortSignalRef = { current: null as AbortSignal | null };
    let resolveFetch: (value: Response) => void;

    const fetchPromise = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });

    mockFetch.mockImplementation(async (_url, options) => {
      abortSignalRef.current = options?.signal ?? null;
      return fetchPromise;
    });

    const shortTimeoutDeps = { ...deps, agentTimeoutMs: 100 };
    const adapter = createOllamaAdapter(shortTimeoutDeps);

    const { stream } = await adapter.run("test", {});

    // Start consuming - this will hang until fetch resolves or aborts
    const consumePromise = (async () => {
      try {
        for await (const _chunk of stream) {
        }
      } catch {
        // Expected
      }
    })();

    // Wait for timeout to fire
    await new Promise((r) => setTimeout(r, 200));

    // The fetch should have been aborted
    expect(abortSignalRef.current?.aborted).toBe(true);

    // Resolve the fetch to clean up
    resolveFetch!(new Response(null, { status: 200 }));
    await consumePromise;
  });

  it("run() respects external abort signal", async () => {
    const abortSignalRef = { current: null as AbortSignal | null };
    let resolveFetch: (value: Response) => void;

    const fetchPromise = new Promise<Response>((resolve) => {
      resolveFetch = resolve;
    });

    mockFetch.mockImplementation(async (_url, options) => {
      abortSignalRef.current = options?.signal ?? null;
      return fetchPromise;
    });

    const adapter = createOllamaAdapter(deps);
    const controller = new AbortController();
    const { stream } = await adapter.run("test", { signal: controller.signal });

    const consumePromise = (async () => {
      try {
        for await (const _chunk of stream) {
        }
      } catch {
        // Expected
      }
    })();

    // Abort externally
    controller.abort();

    // Give time for abort to propagate
    await new Promise((r) => setTimeout(r, 50));

    expect(abortSignalRef.current?.aborted).toBe(true);

    // Resolve the fetch to clean up
    resolveFetch!(new Response(null, { status: 200 }));
    await consumePromise;
  });
});

describe("createAgentRegistry", () => {
  it("registers all four agent IDs", () => {
    const config = createMockConfig();
    const registry = createAgentRegistry({ config });

    expect(registry.size).toBe(4);
    expect(registry.has("agy")).toBe(true);
    expect(registry.has("opencode")).toBe(true);
    expect(registry.has("gemini")).toBe(true);
    expect(registry.has("ollama")).toBe(true);
  });

  it("opencode and gemini are unavailable adapters", () => {
    const config = createMockConfig();
    const registry = createAgentRegistry({ config });

    const opencode = registry.get("opencode");
    const gemini = registry.get("gemini");

    expect(opencode).toBeDefined();
    expect(gemini).toBeDefined();

    // Both should report unavailable without throwing
    return Promise.all([
      expect(opencode!.isAvailable()).resolves.toBe(false),
      expect(gemini!.isAvailable()).resolves.toBe(false),
    ]);
  });
});

describe("getAllAgentStatuses", () => {
  it("returns status for all agents, validating each against AgentStatusSchema", async () => {
    const config = createMockConfig();

    // Mock agy as available
    const { child: agyChild, emitClose: emitAgyClose } = createMockChild({ exitCode: 0 });
    const mockSpawn = vi.fn().mockReturnValue(agyChild);

    // Mock ollama as available
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ models: [{ name: "llama3.2" }] }),
    });

    const registry = createAgentRegistry({
      config,
      agyDeps: { spawnFn: mockSpawn },
      ollamaDeps: { fetchFn: mockFetch },
    });

    const statuses = await getAllAgentStatuses(registry);

    expect(statuses.length).toBe(4);

    for (const status of statuses) {
      const parsed = AgentStatusSchema.safeParse(status);
      expect(
        parsed.success,
        `Agent ${status.id} status failed validation: ${JSON.stringify(parsed.error)}`,
      ).toBe(true);
    }

    // Check specific expectations
    const agyStatus = statuses.find((s) => s.id === "agy");
    const ollamaStatus = statuses.find((s) => s.id === "ollama");
    const opencodeStatus = statuses.find((s) => s.id === "opencode");
    const geminiStatus = statuses.find((s) => s.id === "gemini");

    expect(agyStatus?.available).toBe(true);
    expect(ollamaStatus?.available).toBe(true);
    expect(opencodeStatus?.available).toBe(false);
    expect(geminiStatus?.available).toBe(false);

    emitAgyClose(0);
  });
});

describe("getAvailableAgent", () => {
  it("returns first available agent when no preference", async () => {
    const config = createMockConfig();

    const { child: agyChild, emitClose: emitAgyClose } = createMockChild({ exitCode: 0 });
    const mockSpawn = vi.fn().mockReturnValue(agyChild);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ models: [{ name: "llama3.2" }] }),
    });

    const registry = createAgentRegistry({
      config,
      agyDeps: { spawnFn: mockSpawn },
      ollamaDeps: { fetchFn: mockFetch },
    });

    const agent = await getAvailableAgent(registry);
    expect(agent).toBeDefined();
    expect(agent?.id).toBe("agy"); // First in priority order

    emitAgyClose(0);
  });

  it("returns preferred agent if available", async () => {
    const config = createMockConfig();

    const { child: agyChild, emitClose: emitAgyClose } = createMockChild({ exitCode: 0 });
    const mockSpawn = vi.fn().mockReturnValue(agyChild);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ models: [{ name: "llama3.2" }] }),
    });

    const registry = createAgentRegistry({
      config,
      agyDeps: { spawnFn: mockSpawn },
      ollamaDeps: { fetchFn: mockFetch },
    });

    const agent = await getAvailableAgent(registry, "ollama");
    expect(agent).toBeDefined();
    expect(agent?.id).toBe("ollama");

    emitAgyClose(0);
  });

  it("returns null when no agents available", async () => {
    const config = createMockConfig();

    // Both agy and ollama unavailable
    const { child: agyChild, emitClose: emitAgyClose } = createMockChild({ exitCode: 1 });
    const mockSpawn = vi.fn().mockReturnValue(agyChild);

    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
    });

    const registry = createAgentRegistry({
      config,
      agyDeps: { spawnFn: mockSpawn },
      ollamaDeps: { fetchFn: mockFetch },
    });

    const agent = await getAvailableAgent(registry);
    expect(agent).toBeNull();

    emitAgyClose(1);
  });
});

describe("ALL_AGENT_IDS", () => {
  it("matches AgentIdSchema enum order", () => {
    expect(ALL_AGENT_IDS).toEqual(["agy", "opencode", "gemini", "ollama"]);
  });
});
