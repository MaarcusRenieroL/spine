import type { SyncEntityType } from "@spine/types";

export interface SyncOutboxMutation {
  mutation_id: string;
  entity_type: SyncEntityType;
  entity_id: string;
  op: "UPSERT" | "DELETE";
  payload_json: string;
  base_version: number;
  created_at_ms: number;
}
