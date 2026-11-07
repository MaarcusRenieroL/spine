import {
  KnowledgeService,
  type LocalEntityRecord,
  getBookmarkPayload,
  getFolderPayload,
  getJournalEntryPayload,
  getNotePayload,
  getNoteVersionPayload,
  uuidv7,
} from "@spine/core";
import { type DualLayerEnvelope, decryptDualLayer, encryptDualLayer } from "@spine/crypto";
import type {
  BookmarkFlashcard,
  BookmarkHighlight,
  BookmarkStatus,
  JournalAttachment,
  JournalTemplate,
  NoteProperty,
} from "@spine/types";
import * as SecureStore from "expo-secure-store";
import { create } from "zustand";
import { searchKnowledgeNotes } from "../lib/knowledge-links";
import { parseMarkdownWithFrontmatter } from "../lib/knowledge-markdown-io";
import { getLocalDb } from "../lib/local-db";
import type { IoniconName } from "../lib/modules";
import { createScopeGuard, triggerBackgroundSync } from "../lib/store-scope";
import { registerPostSyncHook } from "./sync-store";
import { useVaultKeyStore } from "./vault-key-store";

export interface PipelineStage {
  id: string;
  label: string;
  sortOrder: number;
}

export interface KnowledgeFolder {
  id: string;
  name: string;
  parentId: string | null;
  icon: IoniconName;
  sortOrder: number;
  createdAtMs: number;
}

export interface KnowledgeNote {
  id: string;
  title: string;
  bodyMd: string;
  folderId: string | null;
  statusId: string;
  tags: string[];
  isPinnedHub: boolean;
  icon?: IoniconName;
  properties: NoteProperty[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface KnowledgeNoteVersion {
  id: string;
  noteId: string;
  title: string;
  bodyMd: string;
  summary: string | null;
  capturedAtMs: number;
}

export interface KnowledgeBookmark {
  id: string;
  url: string;
  title: string;
  excerpt: string;
  readerSnapshotMd: string;
  status: BookmarkStatus;
  tags: string[];
  highlights: BookmarkHighlight[];
  flashcards: BookmarkFlashcard[];
  nextResurfaceDate: string | null;
  isFavorite: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface KnowledgeJournalEntry {
  id: string;
  entryDate: string;
  template: JournalTemplate;
  title: string;
  bodyMd: string;
  mood: number | null;
  energy: number | null;
  tags: string[];
  attachments: JournalAttachment[];
  isEncrypted: boolean;
  encryptedEnvelopeJson: string | null;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface JournalPreferences {
  encryptByDefault: boolean;
  nightlyAlertEnabled: boolean;
  nightlyCutoffHhmm: string;
}

export interface CreateFolderInput {
  name: string;
  parentId: string | null;
  icon?: IoniconName;
}

export interface CreateNoteInput {
  title?: string;
  bodyMd?: string;
  folderId?: string | null;
  statusId?: string;
  tags?: string[];
  isPinnedHub?: boolean;
  properties?: NoteProperty[];
}

export interface CreateBookmarkInput {
  url: string;
  title: string;
  excerpt?: string;
  readerSnapshotMd?: string;
  status?: BookmarkStatus;
  tags?: string[];
  nextResurfaceDate?: string | null;
}

export interface UpsertJournalInput {
  entryDate: string;
  template?: JournalTemplate;
  title?: string;
  bodyMd?: string;
  mood?: number | null;
  energy?: number | null;
  tags?: string[];
  attachments?: JournalAttachment[];
  isEncrypted?: boolean;
}

interface KnowledgeAccountState {
  scopeId: string | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  stages: PipelineStage[];
  folders: KnowledgeFolder[];
  notes: KnowledgeNote[];
  noteVersions: KnowledgeNoteVersion[];
  bookmarks: KnowledgeBookmark[];
  journalEntries: KnowledgeJournalEntry[];
  journalPrefs: JournalPreferences;
}

export interface KnowledgeState extends KnowledgeAccountState {
  loadKnowledge: () => Promise<void>;
  resetKnowledgeState: () => void;
  clearError: () => void;
  seedSampleKnowledge: () => Promise<void>;

  createNote: (input?: CreateNoteInput) => string;
  updateNote: (
    id: string,
    patch: Partial<
      Pick<
        KnowledgeNote,
        | "title"
        | "bodyMd"
        | "folderId"
        | "statusId"
        | "tags"
        | "isPinnedHub"
        | "icon"
        | "properties"
      >
    >,
  ) => void;
  deleteNote: (id: string) => void;
  togglePinHub: (id: string) => void;
  addTagToNote: (id: string, tag: string) => void;
  removeTagFromNote: (id: string, tag: string) => void;
  searchNotesFts: (query: string) => Promise<KnowledgeNote[]>;
  importMarkdownNote: (rawMd: string, fallbackTitle: string, folderId?: string | null) => string;

  saveNoteSnapshot: (noteId: string, summary?: string | null) => Promise<void>;
  restoreNoteSnapshot: (noteId: string, versionId: string) => Promise<void>;

  createFolder: (input: CreateFolderInput) => string;
  updateFolder: (
    id: string,
    patch: Partial<Pick<KnowledgeFolder, "name" | "parentId" | "icon">>,
  ) => void;
  deleteFolder: (id: string) => void;

  addStage: (label: string) => void;
  renameStage: (id: string, label: string) => void;
  moveStage: (id: string, direction: "up" | "down") => void;
  deleteStage: (id: string) => void;

  createBookmark: (input: CreateBookmarkInput) => Promise<string>;
  updateBookmark: (
    id: string,
    patch: Partial<Omit<KnowledgeBookmark, "id" | "createdAtMs" | "updatedAtMs">>,
  ) => Promise<void>;
  deleteBookmark: (id: string) => Promise<void>;

  upsertJournalEntry: (input: UpsertJournalInput) => Promise<void>;
  decryptJournalBody: (entry: KnowledgeJournalEntry) => { bodyMd: string; locked: boolean };
  updateJournalPrefs: (patch: Partial<JournalPreferences>) => Promise<void>;
}

const DEFAULT_STAGES: PipelineStage[] = [
  { id: "stage-inbox", label: "Inbox", sortOrder: 0 },
  { id: "stage-progress", label: "In Progress", sortOrder: 1 },
  { id: "stage-reference", label: "Reference", sortOrder: 2 },
  { id: "stage-archived", label: "Archived", sortOrder: 3 },
];

const DEFAULT_JOURNAL_PREFS: JournalPreferences = {
  encryptByDefault: false,
  nightlyAlertEnabled: false,
  nightlyCutoffHhmm: "22:00",
};

const STAGES_KEY_PREFIX = "spine_kb_stages_v1_";
const JOURNAL_PREFS_KEY_PREFIX = "spine_kb_journal_prefs_v1_";

function emptyKnowledgeState(scopeId: string | null): KnowledgeAccountState {
  return {
    scopeId,
    loading: false,
    saving: false,
    error: null,
    stages: DEFAULT_STAGES,
    folders: [],
    notes: [],
    noteVersions: [],
    bookmarks: [],
    journalEntries: [],
    journalPrefs: DEFAULT_JOURNAL_PREFS,
  };
}

const guard = createScopeGuard<KnowledgeAccountState>(emptyKnowledgeState);

function mapFolder(record: LocalEntityRecord): KnowledgeFolder {
  const p = getFolderPayload(record);
  return {
    id: record.id,
    name: p.name,
    parentId: p.parent_id,
    icon: (p.icon || "folder-outline") as IoniconName,
    sortOrder: p.sort_order,
    createdAtMs: record.created_at_ms,
  };
}

function mapNote(record: LocalEntityRecord): KnowledgeNote {
  const p = getNotePayload(record);
  return {
    id: record.id,
    title: p.title,
    bodyMd: p.body_md,
    folderId: p.folder_id,
    statusId: p.status_id,
    tags: p.tags,
    isPinnedHub: p.is_pinned_hub,
    ...(p.icon ? { icon: p.icon as IoniconName } : {}),
    properties: p.properties ?? [],
    createdAtMs: record.created_at_ms,
    updatedAtMs: record.updated_at_ms,
  };
}

function mapNoteVersion(record: LocalEntityRecord): KnowledgeNoteVersion {
  const p = getNoteVersionPayload(record);
  return {
    id: record.id,
    noteId: p.note_id,
    title: p.title,
    bodyMd: p.body_md,
    summary: p.summary,
    capturedAtMs: p.captured_at_ms,
  };
}

function mapBookmark(record: LocalEntityRecord): KnowledgeBookmark {
  const p = getBookmarkPayload(record);
  return {
    id: record.id,
    url: p.url,
    title: p.title,
    excerpt: p.excerpt,
    readerSnapshotMd: p.reader_snapshot_md,
    status: p.status,
    tags: p.tags,
    highlights: p.highlights,
    flashcards: p.flashcards,
    nextResurfaceDate: p.next_resurface_date,
    isFavorite: p.is_favorite,
    createdAtMs: record.created_at_ms,
    updatedAtMs: record.updated_at_ms,
  };
}

function mapJournalEntry(record: LocalEntityRecord): KnowledgeJournalEntry {
  const p = getJournalEntryPayload(record);
  return {
    id: record.id,
    entryDate: p.entry_date,
    template: p.template,
    title: p.title,
    bodyMd: p.body_md,
    mood: p.mood,
    energy: p.energy,
    tags: p.tags,
    attachments: p.attachments,
    isEncrypted: p.is_encrypted,
    encryptedEnvelopeJson: p.encrypted_envelope_json,
    createdAtMs: record.created_at_ms,
    updatedAtMs: record.updated_at_ms,
  };
}

export function normalizeTag(raw: string): string {
  return raw
    .trim()
    .replace(/^#+/, "")
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function getDescendantFolderIds(
  folders: readonly KnowledgeFolder[],
  rootId: string,
): Set<string> {
  const result = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const f of folders) {
      if (f.parentId && result.has(f.parentId) && !result.has(f.id)) {
        result.add(f.id);
        added = true;
      }
    }
  }
  return result;
}

export function getFolderPath(
  folders: readonly KnowledgeFolder[],
  folderId: string | null,
): string {
  if (!folderId) return "Root";
  const byId = new Map(folders.map((f) => [f.id, f]));
  const parts: string[] = [];
  const visited = new Set<string>();
  let current: KnowledgeFolder | undefined = byId.get(folderId);
  while (current && !visited.has(current.id)) {
    visited.add(current.id);
    parts.unshift(current.name);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return parts.length > 0 ? parts.join(" / ") : "Root";
}

export function getTagCounts(
  notes: readonly KnowledgeNote[],
): Array<{ tag: string; count: number }> {
  const counts = new Map<string, number>();
  for (const note of notes) {
    for (const tag of note.tags) {
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

export interface NoteSearchHit {
  note: KnowledgeNote;
  matchSource: "title" | "tag" | "body" | null;
}

function noteMatchSource(note: KnowledgeNote, queryLower: string): "title" | "tag" | "body" {
  if (note.title.toLowerCase().includes(queryLower)) return "title";
  if (note.tags.some((tag) => tag.toLowerCase().includes(queryLower))) return "tag";
  return "body";
}

/**
 * Resolves the visible note rows for the Knowledge screen.
 *
 * Shared "no FTS available" contract: FTS5 hits win when the index returns
 * matches, but an empty FTS result (some builds never populate the index) falls
 * back to the in-memory filter so a populated library never renders as
 * "0 results". The fallback is an optimisation, so it surfaces nothing to the
 * user; a thrown FTS query is treated the same way by the caller.
 */
export function resolveNoteSearchResults(input: {
  notes: readonly KnowledgeNote[];
  query: string;
  statusFilter: string;
  ftsHits: readonly KnowledgeNote[] | null;
}): NoteSearchHit[] {
  const { notes, statusFilter, ftsHits } = input;
  const query = input.query.trim().toLowerCase();

  if (!query) {
    return notes
      .filter((note) => statusFilter === "ALL" || note.statusId === statusFilter)
      .map((note) => ({ note, matchSource: null }));
  }

  if (ftsHits && ftsHits.length > 0) {
    return ftsHits
      .filter((note) => statusFilter === "ALL" || note.statusId === statusFilter)
      .map((note) => ({ note, matchSource: noteMatchSource(note, query) }));
  }

  return searchKnowledgeNotes(notes, query)
    .filter((hit) => statusFilter === "ALL" || hit.note.statusId === statusFilter)
    .map((hit) => ({ note: hit.note, matchSource: hit.matchSource }));
}

async function saveStagesToSecureStore(scopeId: string, stages: PipelineStage[]) {
  try {
    await SecureStore.setItemAsync(`${STAGES_KEY_PREFIX}${scopeId}`, JSON.stringify(stages));
  } catch {
    // non-fatal local preference write
  }
}

export const useKnowledgeStore = create<KnowledgeState>((set, get) => {
  async function persistAsync(
    fn: (service: KnowledgeService, scopeId: string) => Promise<void>,
    fallbackMsg: string,
  ) {
    const op = guard.capture();
    guard.bind(set, get, op.scopeId);
    try {
      const db = await getLocalDb(op.scopeId);
      const service = new KnowledgeService(db);
      await fn(service, op.scopeId);
      if (guard.isCurrent(op)) {
        triggerBackgroundSync(op.scopeId);
      }
    } catch (err) {
      if (guard.isCurrent(op)) {
        set({ error: err instanceof Error ? err.message : fallbackMsg });
      }
    }
  }

  return {
    ...emptyKnowledgeState(null),

    clearError: () => set({ error: null }),

    resetKnowledgeState: () => {
      guard.bumpEpoch();
      set(emptyKnowledgeState(null));
    },

    loadKnowledge: async () => {
      const op = guard.capture();
      guard.bind(set, get, op.scopeId);
      set({ loading: true, error: null });
      try {
        const db = await getLocalDb(op.scopeId);
        const service = new KnowledgeService(db);
        const [rawFolders, rawNotes, rawVersions, rawBookmarks, rawJournal, stagesJson, prefsJson] =
          await Promise.all([
            service.listFolders(),
            service.listNotes(),
            service.listNoteVersions(),
            service.listBookmarks(),
            service.listJournalEntries(),
            SecureStore.getItemAsync(`${STAGES_KEY_PREFIX}${op.scopeId}`).catch(() => null),
            SecureStore.getItemAsync(`${JOURNAL_PREFS_KEY_PREFIX}${op.scopeId}`).catch(() => null),
          ]);

        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }

        let stages = DEFAULT_STAGES;
        if (stagesJson) {
          try {
            const parsed = JSON.parse(stagesJson) as PipelineStage[];
            if (Array.isArray(parsed) && parsed.length > 0) stages = parsed;
          } catch {
            // keep default
          }
        }

        let journalPrefs = DEFAULT_JOURNAL_PREFS;
        if (prefsJson) {
          try {
            const parsed = JSON.parse(prefsJson) as Partial<JournalPreferences>;
            journalPrefs = { ...DEFAULT_JOURNAL_PREFS, ...parsed };
          } catch {
            // keep default
          }
        }

        set({
          loading: false,
          stages,
          journalPrefs,
          folders: rawFolders.map(mapFolder),
          notes: rawNotes.map(mapNote),
          noteVersions: rawVersions.map(mapNoteVersion),
          bookmarks: rawBookmarks.map(mapBookmark),
          journalEntries: rawJournal.map(mapJournalEntry),
        });
      } catch (err) {
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({
          loading: false,
          error: err instanceof Error ? err.message : "Failed to load Knowledge Base",
        });
      }
    },

    seedSampleKnowledge: async () => {
      const op = guard.capture();
      guard.bind(set, get, op.scopeId);
      set({ saving: true, error: null });
      try {
        const db = await getLocalDb(op.scopeId);
        const service = new KnowledgeService(db);

        const eng = await service.createFolder({ name: "Engineering", icon: "code-slash-outline" });
        const arch = await service.createFolder({
          name: "Architecture",
          parent_id: eng.id,
          icon: "git-network-outline",
        });
        const os = await service.createFolder({ name: "Personal OS", icon: "compass-outline" });

        await service.createNote({
          title: "Spine Architecture Hub (MOC)",
          folder_id: arch.id,
          status_id: "stage-reference",
          tags: ["spine", "architecture", "moc"],
          is_pinned_hub: true,
          icon: "map-outline",
          properties: [{ key: "layer", value: "Local-First", type: "TEXT" }],
          body_md: `# Spine System Map

> [!IMPORTANT] Local-First Invariant
> Every module reads and writes local SQLite (WAL) first, queuing mutations into \`local_sync_outbox\`.

\`\`\`mermaid
flowchart TD
  A[Mobile UI] -->|Write| B[Local SQLite WAL]
  B -->|Queue| C[Sync Outbox]
  C -->|Delta Push| D[Spine Server]
\`\`\`

## Linked Deep Dives
- Conflict engine: [[Three-Way Merge & Conflict Resolution]]

## Live Transclusion
![[Weekly Execution Playbook#Sunday Reset Checklist]]`,
        });

        await service.createNote({
          title: "Weekly Execution Playbook",
          folder_id: os.id,
          status_id: "stage-reference",
          tags: ["playbook", "habits", "moc"],
          is_pinned_hub: true,
          icon: "compass-outline",
          body_md: `# Weekly Execution Playbook

## Sunday Reset Checklist
- [x] Reconcile INR Finance pending inbox
- [x] Audit Habit streaks & grace days
- [ ] Triage Knowledge Base Inbox notes`,
        });

        await service.createNote({
          title: "Three-Way Merge & Conflict Resolution",
          folder_id: arch.id,
          status_id: "stage-progress",
          tags: ["sync", "sqlite"],
          body_md: `# Three-Way Merge Notes

Non-overlapping field edits merge cleanly; true same-field collisions prefer the server value.`,
        });

        await service.createBookmark({
          url: "https://sqlite.org/wal.html",
          title: "SQLite Write-Ahead Logging",
          excerpt: "WAL provides faster writes and concurrent readers.",
          reader_snapshot_md:
            "# SQLite WAL Mode\n\nReaders do not block writers and writers do not block readers.",
          status: "TO_READ",
          tags: ["sqlite", "architecture"],
          next_resurface_date: new Date().toISOString().slice(0, 10),
        });

        if (guard.isCurrent(op)) {
          triggerBackgroundSync(op.scopeId);
          await get().loadKnowledge();
        }
      } catch (err) {
        if (guard.isCurrent(op)) {
          set({ error: err instanceof Error ? err.message : "Failed to load sample notes" });
        }
      } finally {
        if (guard.isCurrent(op)) set({ saving: false });
      }
    },

    createNote: (input) => {
      const id = uuidv7();
      const now = Date.now();
      const defaultStageId = get().stages[0]?.id ?? "stage-inbox";
      const newNote: KnowledgeNote = {
        id,
        title: input?.title?.trim() || "Untitled Note",
        bodyMd: input?.bodyMd ?? "",
        folderId: input?.folderId ?? null,
        statusId: input?.statusId ?? defaultStageId,
        tags: input?.tags ?? [],
        isPinnedHub: input?.isPinnedHub ?? false,
        properties: input?.properties ?? [],
        createdAtMs: now,
        updatedAtMs: now,
      };
      set((s) => ({ notes: [newNote, ...s.notes] }));
      void persistAsync(async (service) => {
        await service.createNote({
          id,
          title: newNote.title,
          body_md: newNote.bodyMd,
          folder_id: newNote.folderId,
          status_id: newNote.statusId,
          tags: newNote.tags,
          is_pinned_hub: newNote.isPinnedHub,
          properties: newNote.properties,
        });
      }, "Failed to save note");
      return id;
    },

    updateNote: (id, patch) => {
      const now = Date.now();
      set((s) => ({
        notes: s.notes.map((n) => (n.id === id ? { ...n, ...patch, updatedAtMs: now } : n)),
      }));
      void persistAsync(async (service) => {
        await service.updateNote(id, {
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.bodyMd !== undefined ? { body_md: patch.bodyMd } : {}),
          ...(patch.folderId !== undefined ? { folder_id: patch.folderId } : {}),
          ...(patch.statusId !== undefined ? { status_id: patch.statusId } : {}),
          ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
          ...(patch.isPinnedHub !== undefined ? { is_pinned_hub: patch.isPinnedHub } : {}),
          ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
          ...(patch.properties !== undefined ? { properties: patch.properties } : {}),
        });
      }, "Failed to update note");
    },

    deleteNote: (id) => {
      set((s) => ({
        notes: s.notes.filter((n) => n.id !== id),
      }));
      void persistAsync(async (service) => {
        await service.deleteNote(id);
      }, "Failed to delete note");
    },

    togglePinHub: (id) => {
      const current = get().notes.find((n) => n.id === id);
      if (!current) return;
      get().updateNote(id, { isPinnedHub: !current.isPinnedHub });
    },

    addTagToNote: (id, rawTag) => {
      const clean = normalizeTag(rawTag);
      if (!clean) return;
      const current = get().notes.find((n) => n.id === id);
      if (!current || current.tags.includes(clean)) return;
      get().updateNote(id, { tags: [...current.tags, clean] });
    },

    removeTagFromNote: (id, tag) => {
      const current = get().notes.find((n) => n.id === id);
      if (!current) return;
      get().updateNote(id, { tags: current.tags.filter((t) => t !== tag) });
    },

    searchNotesFts: async (query) => {
      const op = guard.capture();
      const db = await getLocalDb(op.scopeId);
      const service = new KnowledgeService(db);
      const hits = await service.searchNotesFts(query);
      return hits.map(mapNote);
    },

    importMarkdownNote: (rawMd, fallbackTitle, folderId = null) => {
      const parsed = parseMarkdownWithFrontmatter(rawMd, fallbackTitle);
      return get().createNote({
        title: parsed.title,
        bodyMd: parsed.bodyMd,
        folderId,
        tags: parsed.tags.map(normalizeTag).filter(Boolean),
        properties: parsed.properties,
      });
    },

    saveNoteSnapshot: async (noteId, summary) => {
      await persistAsync(async (service) => {
        const snap = await service.createNoteVersion(noteId, summary);
        if (snap) {
          set((s) => ({ noteVersions: [mapNoteVersion(snap), ...s.noteVersions] }));
        }
      }, "Failed to save note snapshot");
    },

    restoreNoteSnapshot: async (noteId, versionId) => {
      await persistAsync(async (service) => {
        const restored = await service.restoreNoteVersion(noteId, versionId);
        if (restored) {
          const [mappedNote, rawVersions] = await Promise.all([
            Promise.resolve(mapNote(restored)),
            service.listNoteVersions(),
          ]);
          set((s) => ({
            notes: s.notes.map((n) => (n.id === noteId ? mappedNote : n)),
            noteVersions: rawVersions.map(mapNoteVersion),
          }));
        }
      }, "Failed to restore note snapshot");
    },

    createFolder: (input) => {
      const id = uuidv7();
      const siblings = get().folders.filter((f) => f.parentId === input.parentId);
      const newFolder: KnowledgeFolder = {
        id,
        name: input.name.trim(),
        parentId: input.parentId,
        icon: input.icon ?? "folder-outline",
        sortOrder: siblings.length,
        createdAtMs: Date.now(),
      };
      set((s) => ({ folders: [...s.folders, newFolder] }));
      void persistAsync(async (service) => {
        await service.createFolder({
          id,
          name: newFolder.name,
          parent_id: newFolder.parentId,
          icon: newFolder.icon,
          sort_order: newFolder.sortOrder,
        });
      }, "Failed to create folder");
      return id;
    },

    updateFolder: (id, patch) => {
      set((s) => {
        const descendants = getDescendantFolderIds(s.folders, id);
        const safeParentId =
          patch.parentId !== undefined && patch.parentId !== null && descendants.has(patch.parentId)
            ? undefined
            : patch.parentId;
        return {
          folders: s.folders.map((f) =>
            f.id === id
              ? {
                  ...f,
                  ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
                  ...(safeParentId !== undefined ? { parentId: safeParentId } : {}),
                  ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
                }
              : f,
          ),
        };
      });
      void persistAsync(async (service) => {
        await service.updateFolder(id, {
          ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
          ...(patch.parentId !== undefined ? { parent_id: patch.parentId } : {}),
          ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
        });
      }, "Failed to update folder");
    },

    deleteFolder: (id) => {
      set((s) => {
        const target = s.folders.find((f) => f.id === id);
        if (!target) return s;
        const fallbackParent = target.parentId;
        return {
          folders: s.folders
            .filter((f) => f.id !== id)
            .map((f) => (f.parentId === id ? { ...f, parentId: fallbackParent } : f)),
          notes: s.notes.map((n) => (n.folderId === id ? { ...n, folderId: fallbackParent } : n)),
        };
      });
      void persistAsync(async (service) => {
        await service.deleteFolder(id);
      }, "Failed to delete folder");
    },

    addStage: (label) => {
      const trimmed = label.trim();
      if (!trimmed) return;
      const nextStages = [
        ...get().stages,
        { id: `stage-${uuidv7().slice(0, 8)}`, label: trimmed, sortOrder: get().stages.length },
      ];
      set({ stages: nextStages });
      const op = guard.capture();
      void saveStagesToSecureStore(op.scopeId, nextStages);
    },

    renameStage: (id, label) => {
      const trimmed = label.trim();
      if (!trimmed) return;
      const nextStages = get().stages.map((st) => (st.id === id ? { ...st, label: trimmed } : st));
      set({ stages: nextStages });
      const op = guard.capture();
      void saveStagesToSecureStore(op.scopeId, nextStages);
    },

    moveStage: (id, direction) => {
      const current = get().stages;
      const idx = current.findIndex((st) => st.id === id);
      if (idx === -1) return;
      const swapIdx = direction === "up" ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= current.length) return;
      const next = [...current];
      const a = next[idx];
      const b = next[swapIdx];
      if (!a || !b) return;
      next[idx] = b;
      next[swapIdx] = a;
      const reindexed = next.map((st, order) => ({ ...st, sortOrder: order }));
      set({ stages: reindexed });
      const op = guard.capture();
      void saveStagesToSecureStore(op.scopeId, reindexed);
    },

    deleteStage: (id) => {
      const current = get().stages;
      if (current.length <= 1) return;
      const remaining = current
        .filter((st) => st.id !== id)
        .map((st, order) => ({ ...st, sortOrder: order }));
      const fallbackId = remaining[0]?.id ?? "stage-inbox";
      const affectedNotes = get().notes.filter((n) => n.statusId === id);
      set({
        stages: remaining,
        notes: get().notes.map((n) => (n.statusId === id ? { ...n, statusId: fallbackId } : n)),
      });
      const op = guard.capture();
      void saveStagesToSecureStore(op.scopeId, remaining);
      void persistAsync(async (service) => {
        for (const n of affectedNotes) {
          await service.updateNote(n.id, { status_id: fallbackId });
        }
      }, "Failed to reassign notes after stage deletion");
    },

    createBookmark: async (input) => {
      const id = uuidv7();
      await persistAsync(async (service) => {
        const rec = await service.createBookmark({
          id,
          url: input.url,
          title: input.title,
          excerpt: input.excerpt,
          reader_snapshot_md: input.readerSnapshotMd,
          status: input.status,
          tags: input.tags,
          next_resurface_date: input.nextResurfaceDate,
        });
        set((s) => ({ bookmarks: [mapBookmark(rec), ...s.bookmarks] }));
      }, "Failed to create bookmark");
      return id;
    },

    updateBookmark: async (id, patch) => {
      set((s) => ({
        bookmarks: s.bookmarks.map((b) =>
          b.id === id ? { ...b, ...patch, updatedAtMs: Date.now() } : b,
        ),
      }));
      await persistAsync(async (service) => {
        await service.updateBookmark(id, {
          ...(patch.url !== undefined ? { url: patch.url } : {}),
          ...(patch.title !== undefined ? { title: patch.title } : {}),
          ...(patch.excerpt !== undefined ? { excerpt: patch.excerpt } : {}),
          ...(patch.readerSnapshotMd !== undefined
            ? { reader_snapshot_md: patch.readerSnapshotMd }
            : {}),
          ...(patch.status !== undefined ? { status: patch.status } : {}),
          ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
          ...(patch.highlights !== undefined ? { highlights: patch.highlights } : {}),
          ...(patch.flashcards !== undefined ? { flashcards: patch.flashcards } : {}),
          ...(patch.nextResurfaceDate !== undefined
            ? { next_resurface_date: patch.nextResurfaceDate }
            : {}),
          ...(patch.isFavorite !== undefined ? { is_favorite: patch.isFavorite } : {}),
        });
      }, "Failed to update bookmark");
    },

    deleteBookmark: async (id) => {
      set((s) => ({ bookmarks: s.bookmarks.filter((b) => b.id !== id) }));
      await persistAsync(async (service) => {
        await service.deleteBookmark(id);
      }, "Failed to delete bookmark");
    },

    upsertJournalEntry: async (input) => {
      const dek = useVaultKeyStore.getState().dek;
      const existing = get().journalEntries.find((e) => e.entryDate === input.entryDate);
      const wantEncrypted =
        input.isEncrypted ?? existing?.isEncrypted ?? get().journalPrefs.encryptByDefault;

      let plainBody = input.bodyMd;
      let envelopeJson: string | null | undefined = undefined;

      if (wantEncrypted && plainBody !== undefined) {
        if (!dek) {
          set({ error: "Unlock Vault first to encrypt Daily Journal entries." });
          return;
        }
        const env = encryptDualLayer(dek, plainBody, `spine:journal:${input.entryDate}`);
        envelopeJson = JSON.stringify(env);
        plainBody = "";
      } else if (wantEncrypted === false && existing?.isEncrypted && plainBody === undefined) {
        const decrypted = get().decryptJournalBody(existing);
        if (decrypted.locked) {
          set({ error: "Unlock Vault first to decrypt this entry." });
          return;
        }
        plainBody = decrypted.bodyMd;
        envelopeJson = null;
      } else if (!wantEncrypted) {
        envelopeJson = null;
      }

      await persistAsync(async (service) => {
        const rec = await service.upsertJournalEntry({
          entry_date: input.entryDate,
          ...(input.template !== undefined ? { template: input.template } : {}),
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(plainBody !== undefined ? { body_md: plainBody } : {}),
          ...(input.mood !== undefined ? { mood: input.mood } : {}),
          ...(input.energy !== undefined ? { energy: input.energy } : {}),
          ...(input.tags !== undefined ? { tags: input.tags } : {}),
          ...(input.attachments !== undefined ? { attachments: input.attachments } : {}),
          is_encrypted: wantEncrypted,
          ...(envelopeJson !== undefined ? { encrypted_envelope_json: envelopeJson } : {}),
        });
        const mapped = mapJournalEntry(rec);
        set((s) => {
          const exists = s.journalEntries.some((e) => e.id === mapped.id);
          const next = exists
            ? s.journalEntries.map((e) => (e.id === mapped.id ? mapped : e))
            : [mapped, ...s.journalEntries].sort((a, b) => b.entryDate.localeCompare(a.entryDate));
          return { journalEntries: next };
        });
      }, "Failed to save journal entry");
    },

    decryptJournalBody: (entry) => {
      if (!entry.isEncrypted || !entry.encryptedEnvelopeJson) {
        return { bodyMd: entry.bodyMd, locked: false };
      }
      const dek = useVaultKeyStore.getState().dek;
      if (!dek) {
        return { bodyMd: "", locked: true };
      }
      try {
        const envelope = JSON.parse(entry.encryptedEnvelopeJson) as DualLayerEnvelope;
        const bytes = decryptDualLayer(dek, envelope, `spine:journal:${entry.entryDate}`);
        return { bodyMd: new TextDecoder().decode(bytes), locked: false };
      } catch {
        return { bodyMd: "", locked: true };
      }
    },

    updateJournalPrefs: async (patch) => {
      const next = { ...get().journalPrefs, ...patch };
      set({ journalPrefs: next });
      const op = guard.capture();
      try {
        await SecureStore.setItemAsync(
          `${JOURNAL_PREFS_KEY_PREFIX}${op.scopeId}`,
          JSON.stringify(next),
        );
      } catch {
        // non-fatal
      }
    },
  };
});

registerPostSyncHook(() => {
  void useKnowledgeStore.getState().loadKnowledge();
});
