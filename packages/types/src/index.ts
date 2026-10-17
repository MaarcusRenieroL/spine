export const SPINE_VERSION = "0.1.0";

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
export * from "./habits.js";
export * from "./tasks.js";
export * from "./calendar.js";
export * from "./career-crm.js";
export * from "./goals.js";
export * from "./health.js";
export * from "./knowledge.js";
