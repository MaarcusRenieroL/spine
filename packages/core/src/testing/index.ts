export function createTestTimestamp(iso = "2026-07-10T10:00:00.000Z"): number {
  return Date.parse(iso);
}

export * from "./node-sqlite-executor.js";
