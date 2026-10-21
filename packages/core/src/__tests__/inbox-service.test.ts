import {
  InboxService,
  LocalDatabase,
  SyncEngine,
  type SyncTransport,
  detectInboxUrl,
  initLocalDatabase,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import type { SyncPushMutationResult, SyncRecord } from "@spine/types";
import { describe, expect, it } from "vitest";

function createInMemoryTransport(): SyncTransport {
  let seq = 0;
  const records = new Map<string, SyncRecord>();
  const processed = new Set<string>();

  return {
    async syncPush(payload) {
      const results: SyncPushMutationResult[] = [];
      const now = Date.now();
      for (const m of payload.mutations) {
        const key = `${m.entity_type}:${m.entity_id}`;
        if (processed.has(m.mutation_id)) {
          const cur = records.get(key);
          results.push({
            mutation_id: m.mutation_id,
            entity_type: m.entity_type,
            entity_id: m.entity_id,
            status: "DUPLICATE",
            server_version: cur?.version,
            server_seq: cur?.server_seq,
          });
          continue;
        }
        const existing = records.get(key);
        const currentVersion = existing?.version ?? 0;
        if (m.base_version !== currentVersion) {
          results.push({
            mutation_id: m.mutation_id,
            entity_type: m.entity_type,
            entity_id: m.entity_id,
            status: "CONFLICT",
            server_version: existing?.version,
            server_seq: existing?.server_seq,
            server_record: existing,
          });
          continue;
        }
        seq += 1;
        const nextVersion = currentVersion + 1;
        records.set(key, {
          entity_type: m.entity_type,
          entity_id: m.entity_id,
          version: nextVersion,
          server_seq: seq,
          created_at_ms: existing?.created_at_ms ?? m.created_at_ms,
          updated_at_ms: now,
          deleted_at_ms: m.op === "DELETE" ? now : null,
          payload: m.op === "DELETE" ? (existing?.payload ?? {}) : m.payload,
        });
        processed.add(m.mutation_id);
        results.push({
          mutation_id: m.mutation_id,
          entity_type: m.entity_type,
          entity_id: m.entity_id,
          status: "APPLIED",
          server_version: nextVersion,
          server_seq: seq,
        });
      }
      return { ok: true, data: { results, latest_seq: seq } };
    },
    async syncPull(params = {}) {
      const afterSeq = params.after_seq ?? 0;
      const matching = Array.from(records.values())
        .filter((r) => r.server_seq > afterSeq)
        .sort((a, b) => a.server_seq - b.server_seq);
      const nextSeq = matching.length > 0 ? matching[matching.length - 1]!.server_seq : afterSeq;
      return {
        ok: true,
        data: { records: matching, next_seq: nextSeq, has_more: false },
      };
    },
  };
}

describe("InboxService", () => {
  it("captures TEXT, LINK (including auto-detection), PHOTO, and VOICE and validates inputs", async () => {
    const exec = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(exec);
    const inbox = new InboxService(new LocalDatabase(exec));

    expect(detectInboxUrl("https://spine.local/docs")).toBe("https://spine.local/docs");
    expect(detectInboxUrl("check https://spine.local/docs later")).toBeNull();

    const textItem = await inbox.capture({ raw_text: "  Renew passport next week  " });
    expect(textItem.content_type).toBe("TEXT");
    expect(textItem.raw_text).toBe("Renew passport next week");
    expect(textItem.status).toBe("PENDING");

    const autoLink = await inbox.capture({ raw_text: "https://hono.dev/docs" });
    expect(autoLink.content_type).toBe("LINK");
    expect(autoLink.url).toBe("https://hono.dev/docs");

    const photoItem = await inbox.capture({
      content_type: "PHOTO",
      media_ref: "photo://receipt-42",
      raw_text: "Grocery receipt",
    });
    expect(photoItem.content_type).toBe("PHOTO");
    expect(photoItem.media_ref).toBe("photo://receipt-42");

    const voiceItem = await inbox.capture({
      content_type: "VOICE",
      media_ref: "voice://memo-7",
    });
    expect(voiceItem.content_type).toBe("VOICE");

    await expect(inbox.capture({ content_type: "TEXT", raw_text: "   " })).rejects.toThrow();
    await expect(inbox.capture({ content_type: "LINK", url: "not-a-url" })).rejects.toThrow();
    await expect(inbox.capture({ content_type: "PHOTO", media_ref: "" })).rejects.toThrow();

    expect(await inbox.getCounts()).toEqual({ pending: 4, triaged: 0, archived: 0, total: 4 });
    exec.close();
  });

  it("supports FTS5 search, 1-tap triage, archive, reopen, delete, and cross-device sync", async () => {
    const transport = createInMemoryTransport();
    const execA = new NodeSqliteExecutor(":memory:");
    const execB = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(execA);
    await initLocalDatabase(execB);

    const dbA = new LocalDatabase(execA);
    const dbB = new LocalDatabase(execB);
    const inboxA = new InboxService(dbA);
    const inboxB = new InboxService(dbB);
    const syncA = new SyncEngine({ db: dbA, transport });
    const syncB = new SyncEngine({ db: dbB, transport });

    const item1 = await inboxA.capture({ raw_text: "Pay HDFC credit card bill" });
    const item2 = await inboxA.capture({
      content_type: "LINK",
      url: "https://sqlite.org/fts5.html",
      raw_text: "SQLite FTS5 reference",
    });

    // FTS5 search
    const hits = await inboxA.list({ status: "PENDING", query: "credit" });
    expect(hits).toHaveLength(1);
    expect(hits[0]?.id).toBe(item1.id);

    // Sync Device A -> Device B
    await syncA.syncNow();
    await syncB.syncNow();
    expect(await inboxB.getCounts()).toEqual({ pending: 2, triaged: 0, archived: 0, total: 2 });

    // Device B triages item1 -> Task, archives item2
    const triaged = await inboxB.triage(item1.id, { targetType: "task" });
    expect(triaged.status).toBe("TRIAGED");
    expect(triaged.triaged_to_type).toBe("task");
    expect(triaged.triaged_to_id).toBeTruthy();

    await inboxB.archive(item2.id);
    expect(await inboxB.getCounts()).toEqual({ pending: 0, triaged: 1, archived: 1, total: 2 });

    // Reopen & delete
    const reopened = await inboxB.reopen(item2.id);
    expect(reopened.status).toBe("PENDING");
    expect(reopened.triaged_to_type).toBeNull();
    expect(await inboxB.delete(item2.id)).toBe(true);
    expect(await inboxB.list({ status: "ALL", query: "FTS5" })).toHaveLength(0);

    // Sync Device B -> Device A
    await syncB.syncNow();
    await syncA.syncNow();
    expect(await inboxA.getCounts()).toEqual({ pending: 0, triaged: 1, archived: 0, total: 1 });

    execA.close();
    execB.close();
  });

  it("supports multi-facet status/type filtering and ascending/descending sorting", async () => {
    const exec = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(exec);
    const inbox = new InboxService(new LocalDatabase(exec));

    const t1 = await inbox.capture({ raw_text: "Alpha note", nowMs: 1000 });
    const l1 = await inbox.capture({ raw_text: "https://example.com/1", nowMs: 2000 });
    const t2 = await inbox.capture({ raw_text: "Beta note", nowMs: 3000 });
    await inbox.triage(t2.id, { targetType: "task", nowMs: 4000 });

    // Multi-status + contentTypes facet
    const linksOnly = await inbox.list({
      statuses: ["PENDING", "TRIAGED"],
      contentTypes: ["LINK"],
    });
    expect(linksOnly).toHaveLength(1);
    expect(linksOnly[0]?.id).toBe(l1.id);

    // Ascending created_at_ms sort across PENDING + TRIAGED
    const ascItems = await inbox.list({
      statuses: ["PENDING", "TRIAGED"],
      sortBy: "created_at_ms",
      sortDir: "asc",
    });
    expect(ascItems.map((i) => i.id)).toEqual([t1.id, l1.id, t2.id]);

    // Descending updated_at_ms sort
    const descItems = await inbox.list({
      statuses: ["PENDING", "TRIAGED"],
      sortBy: "updated_at_ms",
      sortDir: "desc",
    });
    expect(descItems[0]?.id).toBe(t2.id);

    exec.close();
  });

  it("materializes target entities on 1-tap triage across task, note, bookmark, job_app, and calendar_event", async () => {
    const exec = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(exec);
    const db = new LocalDatabase(exec);
    const inbox = new InboxService(db);

    const taskSrc = await inbox.capture({ raw_text: "Ship Spine v1.0.0\nVerify Docker smoke" });
    const noteSrc = await inbox.capture({ raw_text: "Zettelkasten graph design" });
    const bookmarkSrc = await inbox.capture({
      content_type: "LINK",
      url: "https://sqlite.org/pragma.html",
      raw_text: "SQLite PRAGMA docs",
    });
    const jobSrc = await inbox.capture({
      content_type: "LINK",
      url: "https://careers.example.com/123",
      raw_text: "Acme Systems",
    });
    const calSrc = await inbox.capture({ raw_text: "Dentist appointment" });

    const tTask = await inbox.triage(taskSrc.id, { targetType: "task", nowMs: 1_700_000_000_000 });
    const tNote = await inbox.triage(noteSrc.id, { targetType: "note", nowMs: 1_700_000_001_000 });
    const tBookmark = await inbox.triage(bookmarkSrc.id, {
      targetType: "bookmark",
      nowMs: 1_700_000_002_000,
    });
    const tJob = await inbox.triage(jobSrc.id, {
      targetType: "job_app",
      nowMs: 1_700_000_003_000,
    });
    const tCal = await inbox.triage(calSrc.id, {
      targetType: "calendar_event",
      nowMs: 1_700_000_004_000,
    });

    const taskEntity = await db.getEntity("task", tTask.triaged_to_id!);
    expect(taskEntity?.payload.title).toBe("Ship Spine v1.0.0");

    const noteEntity = await db.getEntity("note", tNote.triaged_to_id!);
    expect(noteEntity?.payload.title).toBe("Zettelkasten graph design");

    const bookmarkEntity = await db.getEntity("bookmark", tBookmark.triaged_to_id!);
    expect(bookmarkEntity?.payload.url).toBe("https://sqlite.org/pragma.html");
    expect(bookmarkEntity?.payload.status).toBe("TO_READ");

    const jobEntity = await db.getEntity("job_app", tJob.triaged_to_id!);
    expect(jobEntity?.payload.company).toBe("Acme Systems");
    expect(jobEntity?.payload.stage).toBe("WISHLIST");

    const calEntity = await db.getEntity("calendar_event", tCal.triaged_to_id!);
    expect(calEntity?.payload.title).toBe("Dentist appointment");
    expect(calEntity?.payload.kind).toBe("REMINDER");

    exec.close();
  });
});
