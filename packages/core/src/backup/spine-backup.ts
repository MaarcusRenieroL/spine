import { type DualLayerEnvelope, decryptDualLayer, encryptDualLayer } from "@spine/crypto";
import { type SyncEntityType, listEntitySpecs } from "@spine/types";
import type { LocalDatabase } from "../sqlite/local-store.js";

const BACKUP_AAD_CONTEXT = "spine:backup:v1";

export interface SpineBackupPayload {
  format: "spinebackup";
  version: 1;
  exported_at_ms: number;
  total_records: number;
  entities: Array<{
    entity_type: SyncEntityType;
    id: string;
    payload: Record<string, unknown>;
    created_at_ms: number;
  }>;
}

export async function exportEncryptedSpineBackup(
  db: LocalDatabase,
  dek: Uint8Array,
): Promise<{ archiveText: string; totalRecords: number }> {
  const specs = listEntitySpecs();
  const entities: SpineBackupPayload["entities"] = [];

  for (const spec of specs) {
    const rows = await db.listEntities(spec.type);
    for (const row of rows) {
      entities.push({
        entity_type: spec.type,
        id: row.id,
        payload: row.payload,
        created_at_ms: row.created_at_ms,
      });
    }
  }

  const payload: SpineBackupPayload = {
    format: "spinebackup",
    version: 1,
    exported_at_ms: Date.now(),
    total_records: entities.length,
    entities,
  };

  const envelope = encryptDualLayer(dek, JSON.stringify(payload), BACKUP_AAD_CONTEXT);
  return {
    archiveText: JSON.stringify(envelope),
    totalRecords: entities.length,
  };
}

export async function restoreEncryptedSpineBackup(
  db: LocalDatabase,
  dek: Uint8Array,
  archiveText: string,
): Promise<{ restoredCount: number; exportedAtMs: number }> {
  let envelope: DualLayerEnvelope;
  try {
    envelope = JSON.parse(archiveText) as DualLayerEnvelope;
  } catch {
    throw new Error("Invalid .spinebackup archive format");
  }

  const bytes = decryptDualLayer(dek, envelope, BACKUP_AAD_CONTEXT);

  let parsed: SpineBackupPayload;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes)) as SpineBackupPayload;
  } catch {
    throw new Error("Invalid .spinebackup archive format");
  }

  if (parsed.format !== "spinebackup" || parsed.version !== 1 || !Array.isArray(parsed.entities)) {
    throw new Error("Invalid .spinebackup archive format");
  }

  const validTypes = new Set<string>(listEntitySpecs().map((s) => s.type));
  for (const item of parsed.entities) {
    if (
      !item ||
      typeof item !== "object" ||
      typeof item.entity_type !== "string" ||
      !validTypes.has(item.entity_type) ||
      typeof item.id !== "string" ||
      item.id.length === 0 ||
      !item.payload ||
      typeof item.payload !== "object" ||
      Array.isArray(item.payload) ||
      typeof item.created_at_ms !== "number" ||
      !Number.isFinite(item.created_at_ms)
    ) {
      throw new Error("Invalid .spinebackup archive format");
    }
  }

  let restoredCount = 0;
  for (const item of parsed.entities) {
    await db.upsertEntity(item.entity_type, item.payload, {
      id: item.id,
      nowMs: item.created_at_ms,
    });
    restoredCount += 1;
  }

  return {
    restoredCount,
    exportedAtMs: parsed.exported_at_ms,
  };
}
