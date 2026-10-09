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

export const TaskStatusSchema = z.enum([
  "queued",
  "running",
  "awaiting_approval",
  "completed",
  "failed",
  "cancelled",
]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const TaskSchema = z.object({
  id: z.string(),
  projectId: z.string().nullable(),
  prompt: z.string(),
  route: TaskRouteSchema,
  assignedAgents: z.array(AgentIdSchema),
  status: TaskStatusSchema,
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
