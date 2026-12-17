import { describe, expect, it, vi } from "vitest";
import {
  callJarvisLlm,
  fetchNvidiaModels,
  fetchOllamaModels,
  parseJarvisLlmResponse,
  resolveOllamaChatEndpoint,
} from "./llm-client";

describe("jarvis llm-client", () => {
  it("parses fenced JSON responses with valid toolCall", () => {
    const parsed = parseJarvisLlmResponse(
      '```json\n{"reply":"Opening Xcode","toolCall":{"tool":"mac_desktop_action","action":{"kind":"open_app","appName":"Xcode"}}}\n```',
    );
    expect(parsed.reply).toBe("Opening Xcode");
    expect(parsed.toolCall).toEqual({
      tool: "mac_desktop_action",
      action: { kind: "open_app", appName: "Xcode" },
    });
  });

  it("falls back cleanly when response is plain text", () => {
    expect(parseJarvisLlmResponse("All caught up.")).toEqual({
      reply: "All caught up.",
    });
  });

  it("routes localhost or same-host Tailscale Ollama through Mac Daemon proxy when daemon URL is set", () => {
    expect(resolveOllamaChatEndpoint("http://127.0.0.1:11434", "http://100.64.0.12:8787")).toBe(
      "http://100.64.0.12:8787/api/v1/ollama/chat",
    );
    expect(resolveOllamaChatEndpoint("http://100.64.0.12:11434", "http://100.64.0.12:8787")).toBe(
      "http://100.64.0.12:8787/api/v1/ollama/chat",
    );
    expect(
      resolveOllamaChatEndpoint("http://my-mac.tailad174c.ts.net:11434", "http://100.64.0.12:8787"),
    ).toBe("http://100.64.0.12:8787/api/v1/ollama/chat");
    expect(resolveOllamaChatEndpoint("http://192.168.1.50:11434", "http://100.64.0.12:8787")).toBe(
      "http://192.168.1.50:11434/api/chat",
    );
  });

  it("routes offline provider without network calls", async () => {
    const fetchMock = vi.fn();
    const res = await callJarvisLlm(
      {
        provider: "offline",
        nvidiaApiKey: "",
        nvidiaModel: "meta/llama-3.3-70b-instruct",
        ollamaUrl: "http://127.0.0.1:11434",
        ollamaModel: "llama3.2",
      },
      [],
      "start focus 25m",
      fetchMock as unknown as typeof fetch,
    );
    expect(fetchMock).not.toHaveBeenCalled();
    expect(res.toolCall).toEqual({ tool: "spine_start_focus", durationMinutes: 25 });
  });

  it("surfaces helpful hint on NVIDIA 410 Gone", async () => {
    const fetchMock = vi.fn(async () => new Response('{"detail":"Gone"}', { status: 410 }));
    await expect(
      callJarvisLlm(
        {
          provider: "nvidia",
          nvidiaApiKey: "nvapi-test",
          nvidiaModel: "meta/llama-3.3-70b-instruct",
          ollamaUrl: "",
          ollamaModel: "",
        },
        [],
        "briefing",
        fetchMock as unknown as typeof fetch,
      ),
    ).rejects.toThrow(/NVIDIA NIM 410/);
  });

  it("fetches live NVIDIA and Ollama models", async () => {
    const nvidiaFetch = vi.fn(
      async () =>
        new Response(JSON.stringify({ data: [{ id: "meta/llama-3.3-70b-instruct" }] }), {
          status: 200,
        }),
    );
    expect(await fetchNvidiaModels("nvapi-test", nvidiaFetch as unknown as typeof fetch)).toEqual([
      "meta/llama-3.3-70b-instruct",
    ]);

    const ollamaFetch = vi.fn(
      async () => new Response(JSON.stringify({ models: ["llama3.2:latest"] }), { status: 200 }),
    );
    expect(
      await fetchOllamaModels(
        "http://127.0.0.1:11434",
        "http://100.64.0.12:8787",
        ollamaFetch as unknown as typeof fetch,
      ),
    ).toEqual(["llama3.2:latest"]);
  });

  it("includes live non-Vault spineContext in the system prompt when provided", async () => {
    let capturedBody = "";
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      capturedBody = String(init?.body ?? "");
      return new Response(
        JSON.stringify({ message: { content: '{"reply":"You have Ship Build 17 today."}' } }),
        { status: 200 },
      );
    });

    await callJarvisLlm(
      {
        provider: "ollama",
        nvidiaApiKey: "",
        nvidiaModel: "",
        ollamaUrl: "http://127.0.0.1:11434",
        ollamaModel: "qwen2.5:0.5b",
        spineContext: "Today: 2026-12-18\nOpen tasks (1): Ship Build 17 (due 2026-12-18)",
      },
      [],
      "what tasks do I have today?",
      fetchMock as unknown as typeof fetch,
    );

    const parsed = JSON.parse(capturedBody) as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(parsed.messages[0]?.role).toBe("system");
    expect(parsed.messages[0]?.content).toContain("Ship Build 17 (due 2026-12-18)");
  });
});
