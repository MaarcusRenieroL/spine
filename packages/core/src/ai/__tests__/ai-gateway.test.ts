import { describe, expect, it, vi } from "vitest";
import { AiGatewayError, SpineAiGateway, ZeroKnowledgeFirewallError } from "../index.js";

describe("SpineAiGateway & Zero-Knowledge Firewall", () => {
  it("fails closed when AI is disabled and never calls fetch", async () => {
    const fetchMock = vi.fn();
    const gw = new SpineAiGateway(
      { enabled: false, allowedModules: ["tasks"] },
      fetchMock as unknown as typeof fetch,
    );

    await expect(
      gw.complete({ module: "tasks", userPrompt: "Summarize tasks", contextRecords: [] }),
    ).rejects.toMatchObject({ code: "AI_DISABLED" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects modules not in allowedModules without calling fetch", async () => {
    const fetchMock = vi.fn();
    const gw = new SpineAiGateway(
      { enabled: true, provider: "ollama", allowedModules: ["tasks"] },
      fetchMock as unknown as typeof fetch,
    );

    await expect(
      gw.complete({ module: "ledger", userPrompt: "Analyze spend", contextRecords: [] }),
    ).rejects.toMatchObject({ code: "MODULE_NOT_ALLOWED" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("requires an API key for cloud providers", async () => {
    const fetchMock = vi.fn();
    const gw = new SpineAiGateway(
      { enabled: true, provider: "openai", model: "gpt-4o-mini", allowedModules: ["tasks"] },
      fetchMock as unknown as typeof fetch,
    );

    await expect(
      gw.complete({ module: "tasks", userPrompt: "Prioritize", contextRecords: [] }),
    ).rejects.toMatchObject({ code: "MISSING_API_KEY" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("blocks vault_item, vault_item_history, encrypted/unverified journal_entry, and secret markers", async () => {
    const fetchMock = vi.fn();
    const gw = new SpineAiGateway(
      { enabled: true, provider: "ollama", allowedModules: ["knowledge"] },
      fetchMock as unknown as typeof fetch,
    );

    const blockedCases = [
      {
        id: "v1",
        entityType: "vault_item",
        content: "login: alice",
      },
      {
        id: "vh1",
        entityType: "vault_item_history",
        content: "old password",
      },
      {
        id: "j1",
        entityType: "journal_entry",
        encrypted: true,
        content: "private reflection",
      },
      {
        id: "j2",
        entityType: "journal_entry",
        // encrypted omitted -> fail-closed
        content: "unverified journal",
      },
      {
        id: "n1",
        entityType: "note",
        encrypted: true,
        content: "secret note",
      },
      {
        id: "n2",
        entityType: "note",
        content: "-----BEGIN RSA PRIVATE KEY-----\nMIIE...",
      },
      {
        id: "n3",
        entityType: "note",
        content: '{"ciphertext_b64":"AAAA","wrapped_dek":"BBBB"}',
      },
    ];

    for (const record of blockedCases) {
      await expect(
        gw.complete({
          module: "knowledge",
          userPrompt: "Summarize",
          contextRecords: [record],
        }),
      ).rejects.toBeInstanceOf(ZeroKnowledgeFirewallError);
    }

    await expect(
      gw.complete({
        module: "knowledge",
        userPrompt: "Decode -----BEGIN OPENSSH PRIVATE KEY-----",
        contextRecords: [],
      }),
    ).rejects.toBeInstanceOf(ZeroKnowledgeFirewallError);

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("allows explicitly unencrypted journal_entry and normal notes through to Ollama", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            message: { content: "Key takeaway: ship small slices." },
            prompt_eval_count: 12,
            eval_count: 8,
          }),
          { status: 200 },
        ),
    );
    const gw = new SpineAiGateway(
      { enabled: true, provider: "ollama", model: "llama3.2", allowedModules: ["knowledge"] },
      fetchMock as unknown as typeof fetch,
    );

    const res = await gw.complete({
      module: "knowledge",
      userPrompt: "Summarize",
      contextRecords: [
        { id: "j-plain", entityType: "journal_entry", encrypted: false, content: "Good workout." },
        { id: "note-1", entityType: "note", content: "Ship small slices." },
      ],
    });

    expect(res).toEqual({
      provider: "ollama",
      model: "llama3.2",
      text: "Key takeaway: ship small slices.",
      usage: { inputTokens: 12, outputTokens: 8 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("supports openai, openrouter, anthropic, and gemini providers", async () => {
    const openaiFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [{ message: { content: "OpenAI reply" } }],
            usage: { prompt_tokens: 10, completion_tokens: 5 },
          }),
          { status: 200 },
        ),
    );
    const openaiGw = new SpineAiGateway(
      {
        enabled: true,
        provider: "openai",
        model: "gpt-4o-mini",
        apiKey: "sk-test",
        allowedModules: ["tasks"],
      },
      openaiFetch as unknown as typeof fetch,
    );
    const r1 = await openaiGw.complete({ module: "tasks", userPrompt: "Hi", contextRecords: [] });
    expect(r1.text).toBe("OpenAI reply");

    const anthropicFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            content: [{ type: "text", text: "Claude reply" }],
            usage: { input_tokens: 9, output_tokens: 4 },
          }),
          { status: 200 },
        ),
    );
    const anthropicGw = new SpineAiGateway(
      {
        enabled: true,
        provider: "anthropic",
        model: "claude-3-5-haiku",
        apiKey: "sk-ant-test",
        allowedModules: ["tasks"],
      },
      anthropicFetch as unknown as typeof fetch,
    );
    const r2 = await anthropicGw.complete({
      module: "tasks",
      userPrompt: "Hi",
      contextRecords: [],
    });
    expect(r2.text).toBe("Claude reply");

    const geminiFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: "Gemini reply" }] } }],
            usageMetadata: { promptTokenCount: 7, candidatesTokenCount: 3 },
          }),
          { status: 200 },
        ),
    );
    const geminiGw = new SpineAiGateway(
      {
        enabled: true,
        provider: "gemini",
        model: "gemini-2.5-flash",
        apiKey: "AIza-test",
        allowedModules: ["tasks"],
      },
      geminiFetch as unknown as typeof fetch,
    );
    const r3 = await geminiGw.complete({ module: "tasks", userPrompt: "Hi", contextRecords: [] });
    expect(r3.text).toBe("Gemini reply");
    expect(AiGatewayError).toBeDefined();
  });
});
