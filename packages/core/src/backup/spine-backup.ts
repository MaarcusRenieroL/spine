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
  const envelope = JSON.parse(archiveText) as DualLayerEnvelope;
  const bytes = decryptDualLayer(dek, envelope, BACKUP_AAD_CONTEXT);
  const parsed = JSON.parse(new TextDecoder().decode(bytes)) as SpineBackupPayload;

  if (parsed.format !== "spinebackup" || parsed.version !== 1 || !Array.isArray(parsed.entities)) {
    throw new Error("Invalid .spinebackup archive format");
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
