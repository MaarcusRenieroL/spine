import {
  type AiCompletionRequest,
  AiCompletionRequestSchema,
  type AiCompletionResponse,
  AiCompletionResponseSchema,
  type AiGatewayConfig,
  AiGatewayConfigSchema,
  type AiProviderId,
} from "@spine/types";
import { assertZeroKnowledgeSafe } from "./zero-knowledge-firewall.js";

export type AiGatewayErrorCode =
  | "AI_DISABLED"
  | "MODULE_NOT_ALLOWED"
  | "MISSING_API_KEY"
  | "PROVIDER_HTTP_ERROR"
  | "INVALID_RESPONSE";

export class AiGatewayError extends Error {
  constructor(
    readonly code: AiGatewayErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AiGatewayError";
  }
}

const DEFAULT_BASE_URLS: Record<AiProviderId, string> = {
  ollama: "http://127.0.0.1:11434",
  openai: "https://api.openai.com/v1",
  openrouter: "https://openrouter.ai/api/v1",
  anthropic: "https://api.anthropic.com/v1",
  gemini: "https://generativelanguage.googleapis.com/v1beta",
};

function composeUserContent(request: AiCompletionRequest): string {
  if (!request.contextRecords || request.contextRecords.length === 0) {
    return request.userPrompt;
  }
  const contextBlock = request.contextRecords
    .map((r) => `[${r.entityType}:${r.id}]\n${r.content}`)
    .join("\n\n");
  return `Context:\n${contextBlock}\n\nRequest:\n${request.userPrompt}`;
}

export class SpineAiGateway {
  readonly config: AiGatewayConfig;

  constructor(
    rawConfig: Partial<AiGatewayConfig>,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {
    this.config = AiGatewayConfigSchema.parse(rawConfig);
  }

  async complete(rawRequest: AiCompletionRequest): Promise<AiCompletionResponse> {
    if (!this.config.enabled) {
      throw new AiGatewayError("AI_DISABLED", "AI Gateway is disabled (opt-in required).");
    }

    const request = AiCompletionRequestSchema.parse(rawRequest);

    if (!this.config.allowedModules.includes(request.module)) {
      throw new AiGatewayError(
        "MODULE_NOT_ALLOWED",
        `Module "${request.module}" is not permitted to use the AI Gateway.`,
      );
    }

    assertZeroKnowledgeSafe(request);

    if (this.config.provider !== "ollama" && !this.config.apiKey?.trim()) {
      throw new AiGatewayError(
        "MISSING_API_KEY",
        `Provider "${this.config.provider}" requires an API key.`,
      );
    }

    const baseUrl = (this.config.baseUrl ?? DEFAULT_BASE_URLS[this.config.provider]).replace(
      /\/+$/,
      "",
    );
    const signal = AbortSignal.timeout(this.config.timeoutMs);
    const userContent = composeUserContent(request);

    switch (this.config.provider) {
      case "ollama":
        return this.callOllama(baseUrl, request, userContent, signal);
      case "openai":
      case "openrouter":
        return this.callOpenAiCompatible(baseUrl, request, userContent, signal);
      case "anthropic":
        return this.callAnthropic(baseUrl, request, userContent, signal);
      case "gemini":
        return this.callGemini(baseUrl, request, userContent, signal);
    }
  }

  private async callOllama(
    baseUrl: string,
    request: AiCompletionRequest,
    userContent: string,
    signal: AbortSignal,
  ): Promise<AiCompletionResponse> {
    const messages = [
      ...(request.systemPrompt ? [{ role: "system", content: request.systemPrompt }] : []),
      { role: "user", content: userContent },
    ];
    const res = await this.fetchImpl(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.config.model,
        stream: false,
        messages,
        options: {
          ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
          ...(request.maxTokens !== undefined ? { num_predict: request.maxTokens } : {}),
        },
      }),
      signal,
    });
    if (!res.ok) {
      throw new AiGatewayError("PROVIDER_HTTP_ERROR", `Ollama error (HTTP ${res.status})`);
    }
    const json = (await res.json()) as {
      message?: { content?: string };
      prompt_eval_count?: number;
      eval_count?: number;
    };
    const text = json.message?.content;
    if (typeof text !== "string") {
      throw new AiGatewayError("INVALID_RESPONSE", "Ollama response missing message.content");
    }
    return AiCompletionResponseSchema.parse({
      provider: "ollama",
      model: this.config.model,
      text,
      usage: {
        inputTokens: json.prompt_eval_count,
        outputTokens: json.eval_count,
      },
    });
  }

  private async callOpenAiCompatible(
    baseUrl: string,
    request: AiCompletionRequest,
    userContent: string,
    signal: AbortSignal,
  ): Promise<AiCompletionResponse> {
    const messages = [
      ...(request.systemPrompt ? [{ role: "system", content: request.systemPrompt }] : []),
      { role: "user", content: userContent },
    ];
    const res = await this.fetchImpl(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.config.model,
        messages,
        ...(request.maxTokens !== undefined ? { max_tokens: request.maxTokens } : {}),
        ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
      }),
      signal,
    });
    if (!res.ok) {
      throw new AiGatewayError(
        "PROVIDER_HTTP_ERROR",
        `${this.config.provider} error (HTTP ${res.status})`,
      );
    }
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = json.choices?.[0]?.message?.content;
    if (typeof text !== "string") {
      throw new AiGatewayError(
        "INVALID_RESPONSE",
        `${this.config.provider} response missing choices[0].message.content`,
      );
    }
    return AiCompletionResponseSchema.parse({
      provider: this.config.provider,
      model: this.config.model,
      text,
      usage: json.usage
        ? {
            inputTokens: json.usage.prompt_tokens,
            outputTokens: json.usage.completion_tokens,
          }
        : undefined,
    });
  }

  private async callAnthropic(
    baseUrl: string,
    request: AiCompletionRequest,
    userContent: string,
    signal: AbortSignal,
  ): Promise<AiCompletionResponse> {
    const res = await this.fetchImpl(`${baseUrl}/messages`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": this.config.apiKey ?? "",
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: this.config.model,
        max_tokens: request.maxTokens ?? 1024,
        ...(request.systemPrompt ? { system: request.systemPrompt } : {}),
        messages: [{ role: "user", content: userContent }],
        ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
      }),
      signal,
    });
    if (!res.ok) {
      throw new AiGatewayError("PROVIDER_HTTP_ERROR", `Anthropic error (HTTP ${res.status})`);
    }
    const json = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
    };
    const text = json.content?.find((c) => typeof c.text === "string")?.text;
    if (typeof text !== "string") {
      throw new AiGatewayError("INVALID_RESPONSE", "Anthropic response missing content[].text");
    }
    return AiCompletionResponseSchema.parse({
      provider: "anthropic",
      model: this.config.model,
      text,
      usage: json.usage
        ? {
            inputTokens: json.usage.input_tokens,
            outputTokens: json.usage.output_tokens,
          }
        : undefined,
    });
  }

  private async callGemini(
    baseUrl: string,
    request: AiCompletionRequest,
    userContent: string,
    signal: AbortSignal,
  ): Promise<AiCompletionResponse> {
    const url = `${baseUrl}/models/${encodeURIComponent(this.config.model)}:generateContent?key=${encodeURIComponent(this.config.apiKey ?? "")}`;
    const res = await this.fetchImpl(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(request.systemPrompt
          ? { systemInstruction: { parts: [{ text: request.systemPrompt }] } }
          : {}),
        contents: [{ role: "user", parts: [{ text: userContent }] }],
        generationConfig: {
          ...(request.maxTokens !== undefined ? { maxOutputTokens: request.maxTokens } : {}),
          ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
        },
      }),
      signal,
    });
    if (!res.ok) {
      throw new AiGatewayError("PROVIDER_HTTP_ERROR", `Gemini error (HTTP ${res.status})`);
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof text !== "string") {
      throw new AiGatewayError("INVALID_RESPONSE", "Gemini response missing candidate text");
    }
    return AiCompletionResponseSchema.parse({
      provider: "gemini",
      model: this.config.model,
      text,
      usage: json.usageMetadata
        ? {
            inputTokens: json.usageMetadata.promptTokenCount,
            outputTokens: json.usageMetadata.candidatesTokenCount,
          }
        : undefined,
    });
  }
}
