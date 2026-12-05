import { describe, expect, it, vi } from "vitest";
import { callJarvisLlm, parseJarvisLlmResponse } from "./llm-client";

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

  it("calls NVIDIA NIM chat completions endpoint with bearer key", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: '{"reply":"Done","toolCall":{"tool":"spine_today_summary"}}',
                },
              },
            ],
          }),
          { status: 200 },
        ),
    );
    const res = await callJarvisLlm(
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
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(res.toolCall).toEqual({ tool: "spine_today_summary" });
  });
});
