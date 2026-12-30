export const SPINE_VERSION = "1.4.0";

export const SPINE_MODULES = [
  "auth",
  "inbox",
  "links",
  "automations",
  "alerts",
  "vault",
  "ledger",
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
] as const;

export type SpineModule = (typeof SPINE_MODULES)[number];

export interface ApiResponse<T> {
  ok: boolean;
  data?: T;
  error?: string;
  code?: string;
  /** HTTP status when a response was received; absent for transport failures. */
  status?: number;
}

export * from "./ai.js";
export * from "./alert-verification.js";
export * from "./auth.js";
export * from "./entity-specs.js";
export * from "./entity-types.js";
export * from "./backbone.js";
export * from "./sync.js";
export * from "./vault.js";
export * from "./vault-keys.js";
export * from "./finance.js";
export * from "./focus.js";
export * from "./xp.js";
export * from "./habits.js";
export * from "./recurrence.js";
export * from "./tasks.js";
export * from "./calendar.js";
export * from "./career-crm.js";
export * from "./goals.js";
export * from "./health.js";
export * from "./knowledge.js";
// Remote Mac protocol. Exported explicitly rather than `export *` because
// `TaskStatus`/`TaskSchema`-adjacent names collide with ./tasks.js, so the
// Mac variants are prefixed `Mac*`.
export {
  AgentIdSchema,
  AgentStatusSchema,
  AgyConversationSummarySchema,
  ApprovalCategorySchema,
  ApprovalSchema,
  ApprovalStatusSchema,
  ChatMessageSchema,
  CommandRequestSchema,
  CommandResponseSchema,
  FileEntrySchema,
  MacTaskStatusSchema,
  MonitorHealthSchema,
  ProjectInfoSchema,
  SessionSummarySchema,
  TaskRouteSchema,
  TaskSchema,
  TranscribeResponseSchema,
  WsEventSchema,
  type AgentId,
  type AgentStatus,
  type AgyConversationSummary,
  type Approval,
  type ApprovalCategory,
  type ApprovalStatus,
  type ChatMessage,
  type CommandRequest,
  type CommandResponse,
  type FileEntry,
  type MacTaskStatus,
  type MonitorHealth,
  type ProjectInfo,
  type SessionSummary,
  type Task,
  type TaskRoute,
  type TranscribeResponse,
  type WsEvent,
} from "./mac-pilot.js";
