import type {
  BookmarkFlashcard,
  BookmarkHighlight,
  BookmarkPayload,
  BookmarkStatus,
  FolderPayload,
  JournalAttachment,
  JournalEntryPayload,
  JournalTemplate,
  NotePayload,
  NoteProperty,
  NoteVersionPayload,
} from "@spine/types";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { uuidv7 } from "../utils/index.js";

export function getFolderPayload(record: LocalEntityRecord): FolderPayload {
  return record.payload as unknown as FolderPayload;
}

export function getNotePayload(record: LocalEntityRecord): NotePayload {
  return record.payload as unknown as NotePayload;
}

export function getNoteVersionPayload(record: LocalEntityRecord): NoteVersionPayload {
  return record.payload as unknown as NoteVersionPayload;
}

export function getBookmarkPayload(record: LocalEntityRecord): BookmarkPayload {
  return record.payload as unknown as BookmarkPayload;
}

export function getJournalEntryPayload(record: LocalEntityRecord): JournalEntryPayload {
  return record.payload as unknown as JournalEntryPayload;
}

export interface CreateFolderInput {
  id?: string;
  name: string;
  parent_id?: string | null;
  icon?: string;
  sort_order?: number;
}

export type UpdateFolderInput = Partial<Omit<CreateFolderInput, "id">>;

export interface CreateNoteInput {
  id?: string;
  title: string;
  body_md?: string;
  folder_id?: string | null;
  status_id?: string;
  tags?: string[];
  is_pinned_hub?: boolean;
  icon?: string | null;
  properties?: NoteProperty[];
}

export type UpdateNoteInput = Partial<Omit<CreateNoteInput, "id">>;

export interface CreateBookmarkInput {
  id?: string;
  url: string;
  title: string;
  excerpt?: string;
  reader_snapshot_md?: string;
  status?: BookmarkStatus;
  tags?: string[];
  highlights?: BookmarkHighlight[];
  flashcards?: BookmarkFlashcard[];
  next_resurface_date?: string | null;
  is_favorite?: boolean;
}

export type UpdateBookmarkInput = Partial<Omit<CreateBookmarkInput, "id">>;

export interface UpsertJournalEntryInput {
  entry_date: string;
  template?: JournalTemplate;
  title?: string;
  body_md?: string;
  mood?: number | null;
  energy?: number | null;
  tags?: string[];
  attachments?: JournalAttachment[];
  is_encrypted?: boolean;
  encrypted_envelope_json?: string | null;
}

export class KnowledgeService {
  constructor(private readonly db: LocalDatabase) {}

  // ── Folders ──────────────────────────────────────────────────────────────

  async listFolders(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("folder");
    return rows.sort((a, b) => {
      const pa = getFolderPayload(a);
      const pb = getFolderPayload(b);
      return pa.sort_order - pb.sort_order || pa.name.localeCompare(pb.name);
    });
  }

  async createFolder(input: CreateFolderInput): Promise<LocalEntityRecord> {
    const existing = await this.listFolders();
    const siblings = existing.filter(
      (f) => getFolderPayload(f).parent_id === (input.parent_id ?? null),
    );
    return this.db.upsertEntity(
      "folder",
      {
        name: input.name.trim(),
        parent_id: input.parent_id ?? null,
        icon: input.icon ?? "folder-outline",
        sort_order: input.sort_order ?? siblings.length,
      },
      { id: input.id ?? uuidv7() },
    );
  }

  async updateFolder(id: string, patch: UpdateFolderInput): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("folder", id);
    if (!existing) return null;
    const prev = getFolderPayload(existing);
    return this.db.upsertEntity(
      "folder",
      {
        ...prev,
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.parent_id !== undefined ? { parent_id: patch.parent_id } : {}),
        ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
        ...(patch.sort_order !== undefined ? { sort_order: patch.sort_order } : {}),
      },
      { id },
    );
  }

  async deleteFolder(id: string): Promise<void> {
    const target = await this.db.getEntity("folder", id);
    if (!target) return;
    const fallbackParent = getFolderPayload(target).parent_id ?? null;

    const [allFolders, allNotes] = await Promise.all([
      this.listFolders(),
      this.db.listEntities("note"),
    ]);

    for (const child of allFolders) {
      const cp = getFolderPayload(child);
      if (cp.parent_id === id) {
        await this.db.upsertEntity(
          "folder",
          { ...cp, parent_id: fallbackParent },
          { id: child.id },
        );
      }
    }

    for (const note of allNotes) {
      const np = getNotePayload(note);
      if (np.folder_id === id) {
        await this.db.upsertEntity("note", { ...np, folder_id: fallbackParent }, { id: note.id });
      }
    }

    await this.db.deleteEntity("folder", id);
  }

  // ── Notes ────────────────────────────────────────────────────────────────

  async listNotes(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("note");
    return rows.sort((a, b) => b.updated_at_ms - a.updated_at_ms);
  }

  async getNote(id: string): Promise<LocalEntityRecord | null> {
    return this.db.getEntity("note", id);
  }

  async createNote(input: CreateNoteInput): Promise<LocalEntityRecord> {
    return this.db.upsertEntity(
      "note",
      {
        title: input.title.trim() || "Untitled Note",
        body_md: input.body_md ?? "",
        folder_id: input.folder_id ?? null,
        status_id: input.status_id ?? "stage-inbox",
        tags: input.tags ?? [],
        is_pinned_hub: input.is_pinned_hub ?? false,
        icon: input.icon ?? null,
        properties: input.properties ?? [],
      },
      { id: input.id ?? uuidv7() },
    );
  }

  async updateNote(id: string, patch: UpdateNoteInput): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("note", id);
    if (!existing) return null;
    const prev = getNotePayload(existing);
    return this.db.upsertEntity(
      "note",
      {
        ...prev,
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.body_md !== undefined ? { body_md: patch.body_md } : {}),
        ...(patch.folder_id !== undefined ? { folder_id: patch.folder_id } : {}),
        ...(patch.status_id !== undefined ? { status_id: patch.status_id } : {}),
        ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
        ...(patch.is_pinned_hub !== undefined ? { is_pinned_hub: patch.is_pinned_hub } : {}),
        ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
        ...(patch.properties !== undefined ? { properties: patch.properties } : {}),
      },
      { id },
    );
  }

  async deleteNote(id: string): Promise<void> {
    await this.db.deleteEntity("note", id);
  }

  async searchNotesFts(query: string): Promise<LocalEntityRecord[]> {
    const trimmed = query.trim();
    if (!trimmed) return this.listNotes();
    const hits = await this.db.searchFts(trimmed, { entityType: "note" });
    const results: LocalEntityRecord[] = [];
    for (const hit of hits) {
      const rec = await this.db.getEntity("note", hit.entity_id);
      if (rec) results.push(rec);
    }
    return results;
  }

  // ── Note Versions ────────────────────────────────────────────────────────

  async listNoteVersions(noteId?: string): Promise<LocalEntityRecord[]> {
    const all = await this.db.listEntities("note_version");
    const filtered = noteId ? all.filter((v) => getNoteVersionPayload(v).note_id === noteId) : all;
    return filtered.sort(
      (a, b) => getNoteVersionPayload(b).captured_at_ms - getNoteVersionPayload(a).captured_at_ms,
    );
  }

  async createNoteVersion(
    noteId: string,
    summary?: string | null,
  ): Promise<LocalEntityRecord | null> {
    const note = await this.db.getEntity("note", noteId);
    if (!note) return null;
    const np = getNotePayload(note);
    return this.db.upsertEntity("note_version", {
      note_id: noteId,
      title: np.title,
      body_md: np.body_md,
      summary: summary ?? null,
      captured_at_ms: Date.now(),
    });
  }

  async restoreNoteVersion(noteId: string, versionId: string): Promise<LocalEntityRecord | null> {
    const version = await this.db.getEntity("note_version", versionId);
    if (!version) return null;
    const vp = getNoteVersionPayload(version);
    if (vp.note_id !== noteId) return null;
    await this.createNoteVersion(noteId, "Auto-backup before restore");
    return this.updateNote(noteId, {
      title: vp.title,
      body_md: vp.body_md,
    });
  }

  // ── Bookmarks & Reading Queue ────────────────────────────────────────────

  async listBookmarks(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("bookmark");
    return rows.sort((a, b) => b.updated_at_ms - a.updated_at_ms);
  }

  async createBookmark(input: CreateBookmarkInput): Promise<LocalEntityRecord> {
    return this.db.upsertEntity(
      "bookmark",
      {
        url: input.url.trim(),
        title: input.title.trim() || input.url.trim(),
        excerpt: input.excerpt ?? "",
        reader_snapshot_md: input.reader_snapshot_md ?? "",
        status: input.status ?? "TO_READ",
        tags: input.tags ?? [],
        highlights: input.highlights ?? [],
        flashcards: input.flashcards ?? [],
        next_resurface_date: input.next_resurface_date ?? null,
        is_favorite: input.is_favorite ?? false,
      },
      { id: input.id ?? uuidv7() },
    );
  }

  async updateBookmark(id: string, patch: UpdateBookmarkInput): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("bookmark", id);
    if (!existing) return null;
    const prev = getBookmarkPayload(existing);
    return this.db.upsertEntity(
      "bookmark",
      {
        ...prev,
        ...(patch.url !== undefined ? { url: patch.url } : {}),
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.excerpt !== undefined ? { excerpt: patch.excerpt } : {}),
        ...(patch.reader_snapshot_md !== undefined
          ? { reader_snapshot_md: patch.reader_snapshot_md }
          : {}),
        ...(patch.status !== undefined ? { status: patch.status } : {}),
        ...(patch.tags !== undefined ? { tags: patch.tags } : {}),
        ...(patch.highlights !== undefined ? { highlights: patch.highlights } : {}),
        ...(patch.flashcards !== undefined ? { flashcards: patch.flashcards } : {}),
        ...(patch.next_resurface_date !== undefined
          ? { next_resurface_date: patch.next_resurface_date }
          : {}),
        ...(patch.is_favorite !== undefined ? { is_favorite: patch.is_favorite } : {}),
      },
      { id },
    );
  }

  async deleteBookmark(id: string): Promise<void> {
    await this.db.deleteEntity("bookmark", id);
  }

  // ── Daily Journal ────────────────────────────────────────────────────────

  async listJournalEntries(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("journal_entry");
    return rows.sort((a, b) =>
      getJournalEntryPayload(b).entry_date.localeCompare(getJournalEntryPayload(a).entry_date),
    );
  }

  async getJournalEntryByDate(entryDate: string): Promise<LocalEntityRecord | null> {
    const all = await this.listJournalEntries();
    return all.find((r) => getJournalEntryPayload(r).entry_date === entryDate) ?? null;
  }

  async upsertJournalEntry(input: UpsertJournalEntryInput): Promise<LocalEntityRecord> {
    const existing = await this.getJournalEntryByDate(input.entry_date);
    if (existing) {
      const prev = getJournalEntryPayload(existing);
      return this.db.upsertEntity(
        "journal_entry",
        {
          ...prev,
          ...(input.template !== undefined ? { template: input.template } : {}),
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.body_md !== undefined ? { body_md: input.body_md } : {}),
          ...(input.mood !== undefined ? { mood: input.mood } : {}),
          ...(input.energy !== undefined ? { energy: input.energy } : {}),
          ...(input.tags !== undefined ? { tags: input.tags } : {}),
          ...(input.attachments !== undefined ? { attachments: input.attachments } : {}),
          ...(input.is_encrypted !== undefined ? { is_encrypted: input.is_encrypted } : {}),
          ...(input.encrypted_envelope_json !== undefined
            ? { encrypted_envelope_json: input.encrypted_envelope_json }
            : {}),
        },
        { id: existing.id },
      );
    }

    return this.db.upsertEntity("journal_entry", {
      entry_date: input.entry_date,
      template: input.template ?? "DAILY_LOG",
      title: input.title ?? "",
      body_md: input.body_md ?? "",
      mood: input.mood ?? null,
      energy: input.energy ?? null,
      tags: input.tags ?? [],
      attachments: input.attachments ?? [],
      is_encrypted: input.is_encrypted ?? false,
      encrypted_envelope_json: input.encrypted_envelope_json ?? null,
    });
  }

  async deleteJournalEntry(id: string): Promise<void> {
    await this.db.deleteEntity("journal_entry", id);
  }
}
