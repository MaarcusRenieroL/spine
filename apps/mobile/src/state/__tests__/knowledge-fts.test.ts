import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  searchNotesFts: vi.fn(),
  getLocalDb: vi.fn(),
}));

vi.mock("@spine/core", () => ({
  KnowledgeService: class {
    searchNotesFts(query: string) {
      return mocks.searchNotesFts(query);
    }
  },
  getNotePayload: (record: { payload: unknown }) => record.payload,
  getFolderPayload: (record: { payload: unknown }) => record.payload,
  getJournalEntryPayload: (record: { payload: unknown }) => record.payload,
  getNoteVersionPayload: (record: { payload: unknown }) => record.payload,
  getBookmarkPayload: (record: { payload: unknown }) => record.payload,
  uuidv7: () => "uuid-v7-test",
}));

vi.mock("../../lib/local-db", () => ({
  getLocalDb: mocks.getLocalDb,
  getLocalDbScopeId: () => "unscoped",
}));

vi.mock("../../state/sync-store", () => ({
  registerPostSyncHook: vi.fn(),
  useSyncStore: {
    getState: () => ({
      hydrateSyncStatus: vi.fn().mockResolvedValue(undefined),
      syncNow: vi.fn().mockResolvedValue(true),
    }),
  },
}));

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn().mockResolvedValue(null),
  setItemAsync: vi.fn().mockResolvedValue(undefined),
  deleteItemAsync: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../../state/vault-key-store", () => ({
  useVaultKeyStore: { getState: () => ({ dek: null }) },
}));

// The store graph reaches `react-native` (via lib/local-db / lib/store-scope),
// whose Flow-typed entry point rollup cannot parse under SSR. Every test in
// this repo that touches that graph mocks it the same way.
vi.mock("react-native", () => ({
  NativeModules: {},
  Platform: {
    OS: "ios",
    select: (opts: { ios?: unknown; default?: unknown }) => opts.ios ?? opts.default,
  },
}));

import type { KnowledgeNote } from "../knowledge-store";
import { resolveNoteSearchResults, useKnowledgeStore } from "../knowledge-store";

function makeNote(
  id: string,
  title: string,
  bodyMd: string,
  tags: string[],
  statusId: string,
  createdAtMs: number,
): KnowledgeNote {
  return {
    id,
    title,
    bodyMd,
    folderId: null,
    statusId,
    tags,
    isPinnedHub: false,
    properties: [],
    createdAtMs,
    updatedAtMs: createdAtMs,
  };
}

const ALPHA = makeNote("note-alpha", "Alpha Runbook", "WAL mode.", ["sqlite"], "stage-inbox", 10);
const BETA = makeNote(
  "note-beta",
  "Beta Notes",
  "quantum outbox consensus.",
  ["sync"],
  "stage-reference",
  20,
);

function noteRecord(note: KnowledgeNote) {
  return {
    id: note.id,
    created_at_ms: note.createdAtMs,
    updated_at_ms: note.updatedAtMs,
    payload: {
      title: note.title,
      body_md: note.bodyMd,
      folder_id: null,
      status_id: note.statusId,
      tags: note.tags,
      is_pinned_hub: false,
      properties: [],
    },
  };
}

/**
 * Bug A2 from the module audit: the Knowledge screen used the in-memory
 * `searchKnowledgeNotes` filter even though `KnowledgeService.searchNotesFts`
 * (SQLite FTS5) exists. These tests pin the delegation and the fallback
 * contract so a populated library can never render as "0 results".
 */
describe("useKnowledgeStore.searchNotesFts", () => {
  beforeEach(() => {
    mocks.searchNotesFts.mockReset();
    mocks.getLocalDb.mockReset();
  });

  it("delegates the query to the FTS5 index and maps the hits", async () => {
    mocks.getLocalDb.mockResolvedValue({ raw: () => ({}) });
    mocks.searchNotesFts.mockResolvedValue([noteRecord(ALPHA)]);

    const result = await useKnowledgeStore.getState().searchNotesFts("wal");

    expect(mocks.searchNotesFts).toHaveBeenCalledWith("wal");
    expect(result.map((n) => n.id)).toEqual(["note-alpha"]);
  });

  it("returns only the query-matched note, not the whole library", async () => {
    mocks.getLocalDb.mockResolvedValue({ raw: () => ({}) });
    mocks.searchNotesFts.mockResolvedValue([noteRecord(BETA)]);

    const result = await useKnowledgeStore.getState().searchNotesFts("quantum");

    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe("note-beta");
    expect(result.some((n) => n.id === "note-alpha")).toBe(false);
  });
});

describe("resolveNoteSearchResults", () => {
  it("lists every note when the query is empty, honouring the status filter", () => {
    const rows = resolveNoteSearchResults({
      notes: [ALPHA, BETA],
      query: "   ",
      statusFilter: "ALL",
      ftsHits: null,
    });
    expect(rows.map((r) => r.note.id)).toEqual(["note-alpha", "note-beta"]);
    expect(rows.every((r) => r.matchSource === null)).toBe(true);
  });

  it("restricts the empty-query listing to the active stage", () => {
    const rows = resolveNoteSearchResults({
      notes: [ALPHA, BETA],
      query: "",
      statusFilter: "stage-reference",
      ftsHits: null,
    });
    expect(rows.map((r) => r.note.id)).toEqual(["note-beta"]);
  });

  it("prefers FTS hits over the in-memory filter when the index matches", () => {
    const rows = resolveNoteSearchResults({
      notes: [ALPHA, BETA],
      query: "wal",
      statusFilter: "ALL",
      ftsHits: [ALPHA],
    });
    expect(rows.map((r) => r.note.id)).toEqual(["note-alpha"]);
    expect(rows[0]?.matchSource).toBe("body");
  });

  it("labels the FTS match source by where the query hit", () => {
    const titleHit = resolveNoteSearchResults({
      notes: [ALPHA, BETA],
      query: "alpha",
      statusFilter: "ALL",
      ftsHits: [ALPHA],
    });
    expect(titleHit[0]?.matchSource).toBe("title");

    const tagHit = resolveNoteSearchResults({
      notes: [ALPHA, BETA],
      query: "sync",
      statusFilter: "ALL",
      ftsHits: [BETA],
    });
    expect(tagHit[0]?.matchSource).toBe("tag");
  });

  it("falls back to the in-memory filter when FTS returns nothing, so a populated library never reads '0 results'", () => {
    const rows = resolveNoteSearchResults({
      notes: [ALPHA, BETA],
      query: "wal",
      statusFilter: "ALL",
      ftsHits: [],
    });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0]?.note.id).toBe("note-alpha");
  });

  it("applies the status filter on the fallback path too", () => {
    const rows = resolveNoteSearchResults({
      notes: [ALPHA, BETA],
      query: "wal",
      statusFilter: "stage-reference",
      ftsHits: [],
    });
    expect(rows).toHaveLength(0);
  });
});
