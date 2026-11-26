import { describe, expect, it, vi } from "vitest";
import {
  SpineWebStore,
  createMemoryStorageAdapter,
  formatInrFromPaise,
  rupeesToPaise,
} from "../lib/web-store.js";

describe("INR integer-paise helpers", () => {
  it("parses decimal rupees to exact integer paise without floats", () => {
    expect(rupeesToPaise("19.99")).toBe(1999);
    expect(rupeesToPaise("1,250.5")).toBe(125050);
    expect(rupeesToPaise("₹1,200")).toBe(120000);
    expect(rupeesToPaise("0.05")).toBe(5);
    expect(rupeesToPaise("abc")).toBe(0);
    expect(rupeesToPaise("")).toBe(0);
  });

  it("formats paise as INR strings", () => {
    expect(formatInrFromPaise(125050)).toBe("₹1,250.50");
    expect(formatInrFromPaise(120000)).toBe("₹1,200");
    expect(formatInrFromPaise(-500)).toBe("-₹5");
  });
});

describe("SpineWebStore offline-first CRUD and sync", () => {
  it("queues outbox mutations on upsert and delete and hides deleted records", async () => {
    const store = new SpineWebStore(createMemoryStorageAdapter());

    const task = await store.upsertEntity("task", { title: "Ship web app", status: "OPEN" });
    await store.upsertEntity("habit", { title: "Read 20 pages" });
    await store.upsertEntity("transaction", {
      type: "EXPENSE",
      amountPaise: 45000,
      category: "Food",
    });
    await store.upsertEntity("note", { title: "Architecture", bodyMd: "# Spine" });

    expect(await store.listEntities()).toHaveLength(4);
    expect(await store.listEntities("task")).toHaveLength(1);
    expect(await store.getOutboxCount()).toBe(4);

    expect(await store.deleteEntity(task.id)).toBe(true);
    expect(await store.listEntities("task")).toHaveLength(0);
    expect(await store.getOutboxCount()).toBe(5);
  });

  it("pushes outbox, pulls remote deltas, and updates lastServerSeq on syncNow", async () => {
    const store = new SpineWebStore(createMemoryStorageAdapter());
    await store.saveConfig({
      serverUrl: "https://spine.example.com/",
      accessToken: "tok_test",
    });
    await store.upsertEntity("task", { title: "Local task", status: "OPEN" });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/v1/sync/push")) {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      if (url.includes("/api/v1/sync/pull?after_seq=0&limit=50")) {
        return new Response(
          JSON.stringify({
            next_seq: 42,
            records: [
              {
                id: "remote-note-1",
                entity_type: "note",
                payload: { title: "Synced Note", bodyMd: "Hello" },
                version: 2,
                updated_at_ms: Date.now() + 1000,
                deleted: false,
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response("not found", { status: 404 });
    });

    const result = await store.syncNow(fetchMock as unknown as typeof fetch);
    expect(result).toEqual({ pushed: 1, pulled: 1 });
    expect(await store.getOutboxCount()).toBe(0);
    expect((await store.getConfig()).lastServerSeq).toBe(42);
    const notes = await store.listEntities("note");
    expect(notes).toHaveLength(1);
    expect(notes[0]?.payload.title).toBe("Synced Note");
  });

  it("preserves outbox when network fails", async () => {
    const store = new SpineWebStore(createMemoryStorageAdapter());
    await store.saveConfig({
      serverUrl: "https://spine.example.com",
      accessToken: "tok_test",
    });
    await store.upsertEntity("task", { title: "Offline work", status: "OPEN" });

    const failingFetch = vi.fn(async () => {
      throw new Error("Network offline");
    });

    const result = await store.syncNow(failingFetch as unknown as typeof fetch);
    expect(result.error).toBe("Network offline");
    expect(await store.getOutboxCount()).toBe(1);
  });
});
