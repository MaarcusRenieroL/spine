/**
 * Wire protocol for the Remote Mac module.
 *
 * This is the single source of truth shared by the Spine mobile client
 * (`apps/mobile/src/lib/mac-pilot`) and the standalone Mac daemon
 * (`apps/mac-daemon`). Both sides validate against these schemas, so a
 * breaking change to either side fails loudly in tests rather than silently
 * in production.
 *
 * NOTE ON SECURITY: this protocol carries no authentication. The daemon is
 * expected to be bound to the owner's private Tailscale interface only.
 * Anything able to reach the daemon can execute commands on the host.
 */

import { z } from "zod";

export const AgentIdSchema = z.enum(["agy", "opencode", "gemini", "ollama"]);
export type AgentId = z.infer<typeof AgentIdSchema>;

export const ProjectInfoSchema = z.object({
  id: z.string(),
  name: z.string(),
  path: z.string(),
  branch: z.string(),
  dirty: z.boolean(),
  lastCommit: z.string(),
  activeTaskId: z.string().nullable().default(null),
});
export type ProjectInfo = z.infer<typeof ProjectInfoSchema>;

export const FileEntrySchema = z.object({
  path: z.string(),
  name: z.string(),
  size: z.number(),
  isDir: z.boolean(),
  mimeType: z.string(),
  isSensitive: z.boolean(),
  modifiedAt: z.string(),
});
export type FileEntry = z.infer<typeof FileEntrySchema>;

export const AgentStatusSchema = z.object({
  id: AgentIdSchema,
  available: z.boolean(),
  rateLimited: z.boolean(),
  rateLimitedUntil: z.string().nullable(),
  lastError: z.string().nullable(),
  activeModel: z.string().nullable(),
});
export type AgentStatus = z.infer<typeof AgentStatusSchema>;

export const TaskRouteSchema = z.enum(["coding", "search", "local_private", "general", "system"]);
export type TaskRoute = z.infer<typeof TaskRouteSchema>;

export const MacTaskStatusSchema = z.enum([
  "queued",
  "running",
  "awaiting_approval",
  "completed",
  "failed",
  "cancelled",
]);
export type MacTaskStatus = z.infer<typeof MacTaskStatusSchema>;

export const TaskSchema = z.object({
  id: z.string(),
  projectId: z.string().nullable(),
  prompt: z.string(),
  route: TaskRouteSchema,
  assignedAgents: z.array(AgentIdSchema),
  status: MacTaskStatusSchema,
  output: z.string(),
  summary: z.string(),
  gitDiff: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Task = z.infer<typeof TaskSchema>;

export const ApprovalCategorySchema = z.enum([
  "delete_outside_git",
  "git_push_or_main",
  "sudo_or_system",
  "external_action",
  "sensitive_file",
]);
export type ApprovalCategory = z.infer<typeof ApprovalCategorySchema>;

export const ApprovalStatusSchema = z.enum(["pending", "approved", "denied"]);
export type ApprovalStatus = z.infer<typeof ApprovalStatusSchema>;

export const ApprovalSchema = z.object({
  id: z.string(),
  taskId: z.string().nullable(),
  category: ApprovalCategorySchema,
  summary: z.string(),
  detail: z.string(),
  status: ApprovalStatusSchema,
  createdAt: z.string(),
});
export type Approval = z.infer<typeof ApprovalSchema>;

export const MonitorHealthSchema = z.object({
  online: z.boolean(),
  hostname: z.string(),
  uptimeSeconds: z.number(),
  charging: z.boolean().nullable(),
  batteryPercent: z.number().nullable(),
  caffeinateActive: z.boolean(),
  tailscaleConnected: z.boolean(),
  tailscaleIp: z.string().nullable(),
  agents: z.array(AgentStatusSchema),
  activeTasks: z.number(),
});
export type MonitorHealth = z.infer<typeof MonitorHealthSchema>;

export const CommandRequestSchema = z.object({
  input: z.string().min(1),
  projectId: z.string().nullable().optional(),
  preferredAgent: AgentIdSchema.nullable().optional(),
  agyConversationId: z.string().nullable().optional(),
});
export type CommandRequest = z.infer<typeof CommandRequestSchema>;

export const ChatMessageSchema = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant", "system"]),
  content: z.string(),
  agentId: AgentIdSchema.nullable().optional(),
  createdAt: z.string(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

export const AgyConversationSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  updatedAt: z.string(),
  messageCount: z.number(),
});
export type AgyConversationSummary = z.infer<typeof AgyConversationSummarySchema>;

export const SessionSummarySchema = z.object({
  id: z.string(),
  projectId: z.string().nullable(),
  title: z.string(),
  messageCount: z.number(),
  taskCount: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SessionSummary = z.infer<typeof SessionSummarySchema>;

export const TranscribeResponseSchema = z.object({
  text: z.string(),
  provider: z.string(),
});
export type TranscribeResponse = z.infer<typeof TranscribeResponseSchema>;

export const WsEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("task.updated"),
    task: TaskSchema,
  }),
  z.object({
    type: z.literal("task.log"),
    taskId: z.string(),
    chunk: z.string(),
    agentId: AgentIdSchema.optional(),
  }),
  z.object({
    type: z.literal("approval.requested"),
    approval: ApprovalSchema,
  }),
  z.object({
    type: z.literal("agent.status"),
    agent: AgentStatusSchema,
  }),
  z.object({
    type: z.literal("monitor.heartbeat"),
    health: MonitorHealthSchema,
  }),
]);
export type WsEvent = z.infer<typeof WsEventSchema>;

/** Response to `POST /api/v1/commands`. Kept as a union so routing is explicit. */
export const CommandResponseSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("files"), query: z.string(), files: z.array(FileEntrySchema) }),
  z.object({ kind: z.literal("info"), message: z.string() }),
  z.object({ kind: z.literal("task"), task: TaskSchema }),
]);
export type CommandResponse = z.infer<typeof CommandResponseSchema>;
