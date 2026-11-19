import { z } from "zod";

export const AiProviderIdSchema = z.enum(["gemini", "openai", "anthropic", "openrouter", "ollama"]);
export type AiProviderId = z.infer<typeof AiProviderIdSchema>;

/**
 * Modules permitted to opt into the AI Gateway.
 * Strictly excludes `"vault"` and `"auth"` at the type/schema boundary.
 */
export const AiModulePermissionSchema = z.enum([
  "inbox",
  "tasks",
  "calendar",
  "goals",
  "habits",
  "focus",
  "knowledge",
  "health",
  "career",
  "comms",
  "contacts",
  "reviews",
  "ledger",
]);
export type AiModulePermission = z.infer<typeof AiModulePermissionSchema>;

export const AiGatewayConfigSchema = z.object({
  enabled: z.boolean().default(false),
  provider: AiProviderIdSchema.default("ollama"),
  model: z.string().min(1).default("llama3.2"),
  apiKey: z.string().optional(),
  baseUrl: z.string().url().optional(),
  allowedModules: z.array(AiModulePermissionSchema).default([]),
  timeoutMs: z.number().int().min(1000).max(120_000).default(30_000),
});
export type AiGatewayConfig = z.infer<typeof AiGatewayConfigSchema>;

export const AiContextRecordSchema = z.object({
  id: z.string().min(1),
  entityType: z.string().min(1),
  encrypted: z.boolean().optional(),
  content: z.string(),
});
export type AiContextRecord = z.infer<typeof AiContextRecordSchema>;

export const AiCompletionRequestSchema = z.object({
  module: AiModulePermissionSchema,
  systemPrompt: z.string().max(8000).optional(),
  userPrompt: z.string().min(1).max(32_000),
  contextRecords: z.array(AiContextRecordSchema).default([]),
  maxTokens: z.number().int().min(1).max(8192).optional(),
  temperature: z.number().min(0).max(2).optional(),
});
export type AiCompletionRequest = z.infer<typeof AiCompletionRequestSchema>;

export const AiCompletionResponseSchema = z.object({
  provider: AiProviderIdSchema,
  model: z.string(),
  text: z.string(),
  usage: z
    .object({
      inputTokens: z.number().int().optional(),
      outputTokens: z.number().int().optional(),
    })
    .optional(),
});
export type AiCompletionResponse = z.infer<typeof AiCompletionResponseSchema>;
