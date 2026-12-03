export type WebEntityType =
  | "inbox_item"
  | "task"
  | "habit"
  | "habit_checkin"
  | "transaction"
  | "note";

export interface WebEntityRecord {
  id: string;
  entityType: WebEntityType;
  payload: Record<string, unknown>;
  version: number;
  updatedAtMs: number;
  deleted: boolean;
}

export interface WebOutboxEntry {
  id: string;
  entityId: string;
  entityType: WebEntityType;
  op: "upsert" | "delete";
  payload: Record<string, unknown>;
  version: number;
  createdAtMs: number;
}

export interface WebSyncConfig {
  serverUrl: string;
  accessToken: string;
  lastServerSeq: number;
  theme: "light" | "dark";
}

export interface WebStorageAdapter {
  getAllEntities(): Promise<WebEntityRecord[]>;
  getEntity(id: string): Promise<WebEntityRecord | null>;
  putEntity(record: WebEntityRecord): Promise<void>;
  getOutbox(): Promise<WebOutboxEntry[]>;
  putOutbox(entry: WebOutboxEntry): Promise<void>;
  deleteOutboxIds(ids: string[]): Promise<void>;
  getConfig(): Promise<WebSyncConfig>;
  saveConfig(config: WebSyncConfig): Promise<void>;
}

const DEFAULT_CONFIG: WebSyncConfig = {
  serverUrl: "",
  accessToken: "",
  lastServerSeq: 0,
  theme: "light",
};

/**
 * Parses a decimal rupee string (e.g. "1,250.50", "19.99") into exact integer paise.
 * Never uses floating-point multiplication for money.
 */
export function rupeesToPaise(input: string): number {
  const cleaned = input.replace(/[₹,\s]/g, "").trim();
  if (!cleaned || !/^\d+(\.\d*)?$/.test(cleaned)) return 0;
  const [wholePart = "0", fracPart = ""] = cleaned.split(".");
  const whole = Number.parseInt(wholePart, 10);
  if (!Number.isSafeInteger(whole)) return 0;
  const paddedFrac = `${fracPart}00`.slice(0, 2);
  const paise = Number.parseInt(paddedFrac, 10);
  return whole * 100 + paise;
}

/** Formats integer paise as an Indian Rupee string (`₹1,250.50` or `₹1,200`). */
export function formatInrFromPaise(paise: number): string {
  const safe = Math.trunc(paise);
  const sign = safe < 0 ? "-" : "";
  const abs = Math.abs(safe);
  const rupees = Math.floor(abs / 100);
  const rem = abs % 100;
  const formattedRupees = rupees.toLocaleString("en-IN");
  if (rem === 0) return `${sign}₹${formattedRupees}`;
  return `${sign}₹${formattedRupees}.${String(rem).padStart(2, "0")}`;
}

export function createMemoryStorageAdapter(): WebStorageAdapter {
  const entities = new Map<string, WebEntityRecord>();
  const outbox = new Map<string, WebOutboxEntry>();
  let config: WebSyncConfig = { ...DEFAULT_CONFIG };

  return {
    async getAllEntities() {
      return [...entities.values()];
    },
    async getEntity(id) {
      return entities.get(id) ?? null;
    },
    async putEntity(record) {
      entities.set(record.id, record);
    },
    async getOutbox() {
      return [...outbox.values()].sort((a, b) => a.createdAtMs - b.createdAtMs);
    },
    async putOutbox(entry) {
      outbox.set(entry.id, entry);
    },
    async deleteOutboxIds(ids) {
      for (const id of ids) outbox.delete(id);
    },
    async getConfig() {
      return { ...config };
    },
    async saveConfig(next) {
      config = { ...next };
    },
  };
}

export function createIndexedDbAdapter(dbName = "spine_web_v1"): WebStorageAdapter {
  let dbPromise: Promise<IDBDatabase> | null = null;

  function openDb(): Promise<IDBDatabase> {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains("entities")) {
          db.createObjectStore("entities", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("outbox")) {
          db.createObjectStore("outbox", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta", { keyPath: "key" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
    });
    return dbPromise;
  }

  async function withStore<T>(
    storeName: string,
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = run(store);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
    });
  }

  return {
    async getAllEntities() {
      const rows = await withStore<WebEntityRecord[]>("entities", "readonly", (s) => s.getAll());
      return rows ?? [];
    },
    async getEntity(id) {
      const row = await withStore<WebEntityRecord | undefined>("entities", "readonly", (s) =>
        s.get(id),
      );
      return row ?? null;
    },
    async putEntity(record) {
      await withStore("entities", "readwrite", (s) => s.put(record));
    },
    async getOutbox() {
      const rows = await withStore<WebOutboxEntry[]>("outbox", "readonly", (s) => s.getAll());
      return (rows ?? []).sort((a, b) => a.createdAtMs - b.createdAtMs);
    },
    async putOutbox(entry) {
      await withStore("outbox", "readwrite", (s) => s.put(entry));
    },
    async deleteOutboxIds(ids) {
      if (ids.length === 0) return;
      const db = await openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("outbox", "readwrite");
        const store = tx.objectStore("outbox");
        for (const id of ids) store.delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("IndexedDB outbox delete failed"));
      });
    },
    async getConfig() {
      const row = await withStore<{ key: string; value: WebSyncConfig } | undefined>(
        "meta",
        "readonly",
        (s) => s.get("config"),
      );
      return row?.value ? { ...DEFAULT_CONFIG, ...row.value } : { ...DEFAULT_CONFIG };
    },
    async saveConfig(next) {
      await withStore("meta", "readwrite", (s) => s.put({ key: "config", value: next }));
    },
  };
}

export function createDefaultWebStorage(): WebStorageAdapter {
  if (typeof indexedDB !== "undefined") {
    return createIndexedDbAdapter();
  }
  return createMemoryStorageAdapter();
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `web-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export class SpineWebStore {
  constructor(private readonly adapter: WebStorageAdapter = createDefaultWebStorage()) {}

  async listEntities(entityType?: WebEntityType): Promise<WebEntityRecord[]> {
    const all = await this.adapter.getAllEntities();
    return all
      .filter((r) => !r.deleted && (!entityType || r.entityType === entityType))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  }

  async upsertEntity(
    entityType: WebEntityType,
    payload: Record<string, unknown>,
    existingId?: string,
  ): Promise<WebEntityRecord> {
    const id = existingId ?? makeUuid();
    const existing = await this.adapter.getEntity(id);
    const now = Date.now();
    const record: WebEntityRecord = {
      id,
      entityType,
      payload,
      version: (existing?.version ?? 0) + 1,
      updatedAtMs: now,
      deleted: false,
    };
    await this.adapter.putEntity(record);
    await this.adapter.putOutbox({
      id: makeUuid(),
      entityId: record.id,
      entityType,
      op: "upsert",
      payload,
      version: record.version,
      createdAtMs: now,
    });
    return record;
  }

  async deleteEntity(id: string): Promise<boolean> {
    const existing = await this.adapter.getEntity(id);
    if (!existing || existing.deleted) return false;
    const now = Date.now();
    const next: WebEntityRecord = {
      ...existing,
      version: existing.version + 1,
      updatedAtMs: now,
      deleted: true,
    };
    await this.adapter.putEntity(next);
    await this.adapter.putOutbox({
      id: makeUuid(),
      entityId: existing.id,
      entityType: existing.entityType,
      op: "delete",
      payload: existing.payload,
      version: next.version,
      createdAtMs: now,
    });
    return true;
  }

  async getOutboxCount(): Promise<number> {
    return (await this.adapter.getOutbox()).length;
  }

  async getConfig(): Promise<WebSyncConfig> {
    return this.adapter.getConfig();
  }

  async saveConfig(patch: Partial<WebSyncConfig>): Promise<WebSyncConfig> {
    const current = await this.adapter.getConfig();
    const next: WebSyncConfig = {
      ...current,
      ...patch,
      serverUrl: (patch.serverUrl ?? current.serverUrl).trim().replace(/\/+$/, ""),
      accessToken: (patch.accessToken ?? current.accessToken).trim(),
    };
    await this.adapter.saveConfig(next);
    return next;
  }

  async exportBackupJson(): Promise<string> {
    const entities = await this.listEntities();
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        schemaVersion: 1,
        count: entities.length,
        entities,
      },
      null,
      2,
    );
  }

  async syncNow(
    fetchImpl: typeof fetch = fetch,
  ): Promise<{ pushed: number; pulled: number; error?: string }> {
    const config = await this.adapter.getConfig();
    if (!config.serverUrl || !config.accessToken) {
      return {
        pushed: 0,
        pulled: 0,
        error: "Configure server URL and access token in Settings",
      };
    }

    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.accessToken}`,
    };

    try {
      const outbox = await this.adapter.getOutbox();
      let pushed = 0;
      if (outbox.length > 0) {
        const pushRes = await fetchImpl(`${config.serverUrl}/api/v1/sync/push`, {
          method: "POST",
          headers,
          body: JSON.stringify({
            mutations: outbox.map((m) => ({
              mutation_id: m.id,
              entity_id: m.entityId,
              entity_type: m.entityType,
              op: m.op.toUpperCase(),
              payload: m.payload,
              base_version: m.version,
              created_at_ms: m.createdAtMs,
            })),
          }),
        });
        if (!pushRes.ok) {
          return { pushed: 0, pulled: 0, error: `Sync push failed (HTTP ${pushRes.status})` };
        }
        await this.adapter.deleteOutboxIds(outbox.map((m) => m.id));
        pushed = outbox.length;
      }

      const pullRes = await fetchImpl(
        `${config.serverUrl}/api/v1/sync/pull?after_seq=${encodeURIComponent(String(config.lastServerSeq))}&limit=50`,
        { method: "GET", headers },
      );
      if (!pullRes.ok) {
        return { pushed, pulled: 0, error: `Sync pull failed (HTTP ${pullRes.status})` };
      }

      const body = (await pullRes.json()) as {
        next_seq?: number;
        records?: Array<{
          id?: string;
          entity_id?: string;
          entity_type: WebEntityType;
          payload: Record<string, unknown>;
          version: number;
          updated_at_ms: number;
          deleted?: boolean;
          deleted_at_ms?: number | null;
        }>;
      };

      const records = body.records ?? [];
      for (const remote of records) {
        const remoteId = remote.entity_id ?? remote.id;
        if (!remoteId) continue;
        const local = await this.adapter.getEntity(remoteId);
        if (!local || remote.updated_at_ms >= local.updatedAtMs) {
          await this.adapter.putEntity({
            id: remoteId,
            entityType: remote.entity_type,
            payload: remote.payload ?? {},
            version: remote.version ?? 1,
            updatedAtMs: remote.updated_at_ms ?? Date.now(),
            deleted: Boolean(remote.deleted_at_ms ?? remote.deleted),
          });
        }
      }

      if (typeof body.next_seq === "number") {
        await this.adapter.saveConfig({ ...config, lastServerSeq: body.next_seq });
      }

      return { pushed, pulled: records.length };
    } catch (err) {
      return {
        pushed: 0,
        pulled: 0,
        error: err instanceof Error ? err.message : "Network request failed",
      };
    }
  }
}
