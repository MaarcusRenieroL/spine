import {
  KnowledgeService,
  LocalDatabase,
  getBookmarkPayload,
  getFolderPayload,
  getJournalEntryPayload,
  getNotePayload,
  initLocalDatabase,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("KnowledgeService", () => {
  let executor: NodeSqliteExecutor;
  let db: LocalDatabase;
  let knowledge: KnowledgeService;

  beforeEach(async () => {
    executor = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(executor);
    db = new LocalDatabase(executor);
    knowledge = new KnowledgeService(db);
  });

  afterEach(async () => {
    await executor.close();
  });

  it("reparents child folders and notes when deleting a folder", async () => {
    const parent = await knowledge.createFolder({ name: "Engineering" });
    const child = await knowledge.createFolder({ name: "Architecture", parent_id: parent.id });
    const note = await knowledge.createNote({
      title: "Sync Design",
      folder_id: parent.id,
    });

    await knowledge.deleteFolder(parent.id);

    const remainingChild = await db.getEntity("folder", child.id);
    const updatedNote = await knowledge.getNote(note.id);
    expect(getFolderPayload(remainingChild!).parent_id).toBeNull();
    expect(getNotePayload(updatedNote!).folder_id).toBeNull();
  });

  it("indexes notes in SQLite FTS5 and supports version snapshots + restore", async () => {
    const note = await knowledge.createNote({
      title: "SQLite WAL Architecture",
      body_md: "Local-first writes queue into outbox.",
      tags: ["sqlite"],
    });

    const ftsHits = await knowledge.searchNotesFts("outbox");
    expect(ftsHits.map((n) => n.id)).toContain(note.id);

    const snap = await knowledge.createNoteVersion(note.id, "Initial draft");
    expect(snap).not.toBeNull();

    await knowledge.updateNote(note.id, { body_md: "Overwritten draft" });
    await knowledge.restoreNoteVersion(note.id, snap!.id);

    const restored = await knowledge.getNote(note.id);
    expect(getNotePayload(restored!).body_md).toBe("Local-first writes queue into outbox.");
  });

  it("creates and updates bookmarks and upserts daily journal entries by date", async () => {
    const bm = await knowledge.createBookmark({
      url: "https://sqlite.org/wal.html",
      title: "SQLite WAL Mode",
      status: "TO_READ",
    });
    expect(getBookmarkPayload(bm).status).toBe("TO_READ");

    await knowledge.upsertJournalEntry({
      entry_date: "2026-12-07",
      template: "MORNING",
      body_md: "Focus on Spine 0.6.x.",
      mood: 4,
      energy: 5,
    });
    const updated = await knowledge.upsertJournalEntry({
      entry_date: "2026-12-07",
      mood: 5,
    });
    const loaded = await knowledge.getJournalEntryByDate("2026-12-07");
    expect(loaded?.id).toBe(updated.id);
    expect(getJournalEntryPayload(loaded!).mood).toBe(5);
    expect(getJournalEntryPayload(loaded!).body_md).toBe("Focus on Spine 0.6.x.");
  });
});
