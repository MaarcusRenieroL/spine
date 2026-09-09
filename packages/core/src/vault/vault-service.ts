import { type DualLayerEnvelope, decryptDualLayerUtf8, encryptDualLayer } from "@spine/crypto";
import {
  type VaultItemHistorySecret,
  VaultItemHistorySecretSchema,
  type VaultItemSecret,
  VaultItemSecretSchema,
  type VaultItemType,
} from "@spine/types";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { uuidv7 } from "../utils/index.js";

export interface DecryptedVaultItem {
  id: string;
  item_type: VaultItemType;
  is_favorite: boolean;
  travel_hidden: boolean;
  expires_at_ms: number | null;
  rotation_due_at_ms: number | null;
  created_at_ms: number;
  updated_at_ms: number;
  secret: VaultItemSecret;
}

export interface DecryptedVaultHistoryEntry {
  id: string;
  vault_item_id: string;
  changed_at_ms: number;
  secret: VaultItemHistorySecret;
}

export interface CreateVaultItemInput {
  item_type: VaultItemType;
  is_favorite?: boolean;
  travel_hidden?: boolean;
  expires_at_ms?: number | null;
  rotation_due_at_ms?: number | null;
  secret: Partial<VaultItemSecret> & { title: string };
}

export interface UpdateVaultItemPatch {
  item_type?: VaultItemType;
  is_favorite?: boolean;
  travel_hidden?: boolean;
  expires_at_ms?: number | null;
  rotation_due_at_ms?: number | null;
  secret?: Partial<VaultItemSecret>;
}

export type VaultSortField = "updated_at_ms" | "title" | "item_type";

export interface ListVaultItemsOptions {
  travelMode?: boolean;
  query?: string;
  types?: readonly VaultItemType[];
  vaultName?: string;
  favoritesOnly?: boolean;
  sortBy?: VaultSortField;
  sortDir?: "asc" | "desc";
}

const DAY_MS = 24 * 60 * 60 * 1000;

function computeRotationDueMs(
  intervalDays: number | null | undefined,
  passwordUpdatedAtMs: number | null | undefined,
): number | null {
  if (!intervalDays || intervalDays <= 0) return null;
  const base = passwordUpdatedAtMs ?? Date.now();
  return base + intervalDays * DAY_MS;
}

function decryptVaultRow(dek: Uint8Array, row: LocalEntityRecord): DecryptedVaultItem {
  const payload = row.payload;
  const envelope = JSON.parse(String(payload.encrypted_blob_json)) as DualLayerEnvelope;
  const plaintext = decryptDualLayerUtf8(dek, envelope, `vault_item:${row.id}`);
  const secret = VaultItemSecretSchema.parse(JSON.parse(plaintext));
  return {
    id: row.id,
    item_type: payload.item_type as VaultItemType,
    is_favorite: Boolean(payload.is_favorite),
    travel_hidden: Boolean(payload.travel_hidden),
    expires_at_ms:
      payload.expires_at_ms === null || payload.expires_at_ms === undefined
        ? null
        : Number(payload.expires_at_ms),
    rotation_due_at_ms:
      payload.rotation_due_at_ms === null || payload.rotation_due_at_ms === undefined
        ? null
        : Number(payload.rotation_due_at_ms),
    created_at_ms: row.created_at_ms,
    updated_at_ms: row.updated_at_ms,
    secret,
  };
}

function matchesQuery(item: DecryptedVaultItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const fields: Array<string | undefined> = [
    item.secret.title,
    item.secret.vault_name,
    item.secret.username,
    item.secret.email,
    item.secret.bank_name,
    item.secret.upi_id,
    item.secret.ssid,
    item.secret.document_kind,
    item.secret.document_number,
    item.secret.service_name,
    item.secret.rp_id,
    item.secret.notes,
    ...(item.secret.urls ?? []),
    ...item.secret.tags,
  ];
  return fields.some((f) => typeof f === "string" && f.toLowerCase().includes(q));
}

export class VaultService {
  constructor(private readonly db: LocalDatabase) {}

  async createItem(dek: Uint8Array, input: CreateVaultItemInput): Promise<DecryptedVaultItem> {
    const nowMs = Date.now();
    const id = uuidv7(nowMs);
    const hasPassword = Boolean(input.secret.password || input.secret.secret_value);
    const normalizedSecret = VaultItemSecretSchema.parse({
      ...input.secret,
      password_updated_at_ms: input.secret.password_updated_at_ms ?? (hasPassword ? nowMs : null),
    });

    const rotationDue =
      input.rotation_due_at_ms !== undefined
        ? input.rotation_due_at_ms
        : computeRotationDueMs(
            normalizedSecret.rotation_interval_days,
            normalizedSecret.password_updated_at_ms,
          );

    const envelope = encryptDualLayer(dek, JSON.stringify(normalizedSecret), `vault_item:${id}`);

    const record = await this.db.upsertEntity(
      "vault_item",
      {
        item_type: input.item_type,
        is_favorite: input.is_favorite ?? false,
        travel_hidden: input.travel_hidden ?? false,
        expires_at_ms: input.expires_at_ms ?? null,
        rotation_due_at_ms: rotationDue,
        encrypted_blob_json: JSON.stringify(envelope),
      },
      { id, nowMs },
    );

    return decryptVaultRow(dek, record);
  }

  async updateItem(
    dek: Uint8Array,
    id: string,
    patch: UpdateVaultItemPatch,
  ): Promise<DecryptedVaultItem> {
    const existingRow = await this.db.getEntity("vault_item", id);
    if (!existingRow || existingRow.deleted_at_ms !== null) {
      throw new Error(`Vault item not found: ${id}`);
    }

    const existing = decryptVaultRow(dek, existingRow);
    const nowMs = Date.now();
    const nextSecretRaw = {
      ...existing.secret,
      ...(patch.secret ?? {}),
    };

    const passwordChanged =
      patch.secret?.password !== undefined &&
      existing.secret.password &&
      patch.secret.password !== existing.secret.password;
    const devSecretChanged =
      patch.secret?.secret_value !== undefined &&
      existing.secret.secret_value &&
      patch.secret.secret_value !== existing.secret.secret_value;

    if (passwordChanged || devSecretChanged) {
      await this.recordHistory(
        dek,
        id,
        {
          previous_password: passwordChanged ? existing.secret.password : undefined,
          previous_secret_value: devSecretChanged ? existing.secret.secret_value : undefined,
          reason: "updated",
        },
        nowMs,
      );
      nextSecretRaw.password_updated_at_ms = nowMs;
    }

    const nextSecret = VaultItemSecretSchema.parse(nextSecretRaw);
    const nextRotationDue =
      patch.rotation_due_at_ms !== undefined
        ? patch.rotation_due_at_ms
        : computeRotationDueMs(
            nextSecret.rotation_interval_days,
            nextSecret.password_updated_at_ms,
          );

    const envelope = encryptDualLayer(dek, JSON.stringify(nextSecret), `vault_item:${id}`);

    const updated = await this.db.upsertEntity(
      "vault_item",
      {
        item_type: patch.item_type ?? existing.item_type,
        is_favorite: patch.is_favorite ?? existing.is_favorite,
        travel_hidden: patch.travel_hidden ?? existing.travel_hidden,
        expires_at_ms:
          patch.expires_at_ms !== undefined ? patch.expires_at_ms : existing.expires_at_ms,
        rotation_due_at_ms: nextRotationDue,
        encrypted_blob_json: JSON.stringify(envelope),
      },
      { id, nowMs },
    );

    return decryptVaultRow(dek, updated);
  }

  async rotatePassword(
    dek: Uint8Array,
    id: string,
    newPassword: string,
    rotationIntervalDays?: number | null,
  ): Promise<DecryptedVaultItem> {
    const existingRow = await this.db.getEntity("vault_item", id);
    if (!existingRow || existingRow.deleted_at_ms !== null) {
      throw new Error(`Vault item not found: ${id}`);
    }
    const existing = decryptVaultRow(dek, existingRow);
    const nowMs = Date.now();

    if (existing.secret.password) {
      await this.recordHistory(
        dek,
        id,
        { previous_password: existing.secret.password, reason: "rotated" },
        nowMs,
      );
    }

    const interval =
      rotationIntervalDays !== undefined
        ? rotationIntervalDays
        : existing.secret.rotation_interval_days;

    const nextSecret = VaultItemSecretSchema.parse({
      ...existing.secret,
      password: newPassword,
      password_updated_at_ms: nowMs,
      rotation_interval_days: interval,
    });

    const envelope = encryptDualLayer(dek, JSON.stringify(nextSecret), `vault_item:${id}`);
    const updated = await this.db.upsertEntity(
      "vault_item",
      {
        item_type: existing.item_type,
        is_favorite: existing.is_favorite,
        travel_hidden: existing.travel_hidden,
        expires_at_ms: existing.expires_at_ms,
        rotation_due_at_ms: computeRotationDueMs(interval, nowMs),
        encrypted_blob_json: JSON.stringify(envelope),
      },
      { id, nowMs },
    );

    return decryptVaultRow(dek, updated);
  }

  async toggleFavorite(dek: Uint8Array, id: string): Promise<DecryptedVaultItem> {
    const existingRow = await this.db.getEntity("vault_item", id);
    if (!existingRow || existingRow.deleted_at_ms !== null) {
      throw new Error(`Vault item not found: ${id}`);
    }
    const existing = decryptVaultRow(dek, existingRow);
    return this.updateItem(dek, id, { is_favorite: !existing.is_favorite });
  }

  async deleteItem(id: string): Promise<void> {
    await this.db.deleteEntity("vault_item", id);
  }

  async listItems(
    dek: Uint8Array,
    options: ListVaultItemsOptions = {},
  ): Promise<DecryptedVaultItem[]> {
    const rows = await this.db.listEntities("vault_item");
    const decrypted = rows.map((row) => decryptVaultRow(dek, row));

    const filtered = decrypted.filter((item) => {
      if (options.travelMode && item.travel_hidden) return false;
      if (options.favoritesOnly && !item.is_favorite) return false;
      if (options.types && options.types.length > 0 && !options.types.includes(item.item_type)) {
        return false;
      }
      if (options.vaultName && item.secret.vault_name !== options.vaultName) return false;
      if (options.query && !matchesQuery(item, options.query)) return false;
      return true;
    });

    const sortBy = options.sortBy ?? "updated_at_ms";
    const sortDir = options.sortDir ?? "desc";
    const dir = sortDir === "asc" ? 1 : -1;

    filtered.sort((a, b) => {
      if (a.is_favorite !== b.is_favorite) {
        return a.is_favorite ? -1 : 1;
      }
      if (sortBy === "title") {
        return a.secret.title.localeCompare(b.secret.title) * dir;
      }
      if (sortBy === "item_type") {
        return a.item_type.localeCompare(b.item_type) * dir;
      }
      return (a.updated_at_ms - b.updated_at_ms) * dir;
    });

    return filtered;
  }

  async getItemHistory(
    dek: Uint8Array,
    vaultItemId: string,
  ): Promise<DecryptedVaultHistoryEntry[]> {
    const rows = await this.db.listEntities("vault_item_history");
    const matching = rows.filter((row) => String(row.payload.vault_item_id) === vaultItemId);
    const decrypted = matching.map((row) => {
      const envelope = JSON.parse(String(row.payload.encrypted_blob_json)) as DualLayerEnvelope;
      const plaintext = decryptDualLayerUtf8(dek, envelope, `vault_item_history:${row.id}`);
      const secret = VaultItemHistorySecretSchema.parse(JSON.parse(plaintext));
      return {
        id: row.id,
        vault_item_id: String(row.payload.vault_item_id),
        changed_at_ms: Number(row.payload.changed_at_ms),
        secret,
      };
    });
    decrypted.sort((a, b) => b.changed_at_ms - a.changed_at_ms);
    return decrypted;
  }

  async importLoginsJson(
    dek: Uint8Array,
    rawJson: string,
  ): Promise<{ imported: number; skipped: number }> {
    const parsed: unknown = JSON.parse(rawJson);
    const records: unknown[] = Array.isArray(parsed)
      ? parsed
      : parsed &&
          typeof parsed === "object" &&
          Array.isArray((parsed as { items?: unknown[] }).items)
        ? ((parsed as { items: unknown[] }).items ?? [])
        : [];

    let imported = 0;
    let skipped = 0;

    for (const raw of records) {
      if (!raw || typeof raw !== "object") {
        skipped += 1;
        continue;
      }
      const entry = raw as Record<string, unknown>;
      const login =
        entry.login && typeof entry.login === "object"
          ? (entry.login as Record<string, unknown>)
          : null;

      const title = String(entry.name ?? entry.title ?? "").trim();
      const username = String(login?.username ?? entry.username ?? "").trim() || undefined;
      const password = String(login?.password ?? entry.password ?? "");
      const totp = String(login?.totp ?? entry.totp_secret ?? "").trim() || undefined;
      const notes = String(entry.notes ?? "").trim();

      const urisRaw = Array.isArray(login?.uris)
        ? login.uris
            .map((u) =>
              u && typeof u === "object" ? String((u as { uri?: unknown }).uri ?? "") : "",
            )
            .filter(Boolean)
        : Array.isArray(entry.urls)
          ? entry.urls.map((u) => String(u)).filter(Boolean)
          : entry.url
            ? [String(entry.url)]
            : [];

      if (!title || (!password && !username && urisRaw.length === 0)) {
        skipped += 1;
        continue;
      }

      await this.createItem(dek, {
        item_type: "LOGIN",
        is_favorite: Boolean(entry.favorite ?? entry.is_favorite),
        secret: {
          title,
          username,
          password: password || undefined,
          urls: urisRaw,
          totp_secret: totp,
          notes,
        },
      });
      imported += 1;
    }

    return { imported, skipped };
  }

  private async recordHistory(
    dek: Uint8Array,
    vaultItemId: string,
    secret: VaultItemHistorySecret,
    nowMs: number,
  ): Promise<void> {
    const histId = uuidv7(nowMs);
    const envelope = encryptDualLayer(
      dek,
      JSON.stringify(VaultItemHistorySecretSchema.parse(secret)),
      `vault_item_history:${histId}`,
    );
    await this.db.upsertEntity(
      "vault_item_history",
      {
        vault_item_id: vaultItemId,
        changed_at_ms: nowMs,
        encrypted_blob_json: JSON.stringify(envelope),
      },
      { id: histId, nowMs },
    );
  }
}
