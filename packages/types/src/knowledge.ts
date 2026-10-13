import { z } from "zod";

export const FolderPayloadSchema = z.object({
  name: z.string().min(1).max(80),
  parent_id: z.string().nullable().default(null),
  icon: z.string().max(60).default("folder-outline"),
  sort_order: z.number().int().default(0),
});
export type FolderPayload = z.infer<typeof FolderPayloadSchema>;

export const NotePropertyTypeSchema = z.enum(["TEXT", "NUMBER", "DATE", "BOOL", "SELECT"]);
export type NotePropertyType = z.infer<typeof NotePropertyTypeSchema>;

export const NotePropertySchema = z.object({
  key: z.string().min(1).max(60),
  value: z.string().max(500),
  type: NotePropertyTypeSchema.default("TEXT"),
});
export type NoteProperty = z.infer<typeof NotePropertySchema>;

export const NotePayloadSchema = z.object({
  title: z.string().min(1).max(200),
  body_md: z.string().max(200_000).default(""),
  folder_id: z.string().nullable().default(null),
  status_id: z.string().min(1).default("stage-inbox"),
  tags: z.array(z.string().max(50)).default([]),
  is_pinned_hub: z.boolean().default(false),
  icon: z.string().max(60).nullable().default(null),
  properties: z.array(NotePropertySchema).default([]),
});
export type NotePayload = z.infer<typeof NotePayloadSchema>;

export const NoteVersionPayloadSchema = z.object({
  note_id: z.string().min(1),
  title: z.string().min(1).max(200),
  body_md: z.string().max(200_000).default(""),
  summary: z.string().max(200).nullable().default(null),
  captured_at_ms: z.number().int(),
});
export type NoteVersionPayload = z.infer<typeof NoteVersionPayloadSchema>;

export const BookmarkStatusSchema = z.enum(["TO_READ", "IN_PROGRESS", "DONE"]);
export type BookmarkStatus = z.infer<typeof BookmarkStatusSchema>;

export const BookmarkHighlightSchema = z.object({
  id: z.string().min(1),
  quote: z.string().min(1).max(2000),
  note: z.string().max(1000).nullable().default(null),
  created_at_ms: z.number().int(),
});
export type BookmarkHighlight = z.infer<typeof BookmarkHighlightSchema>;

export const BookmarkFlashcardSchema = z.object({
  id: z.string().min(1),
  front: z.string().min(1).max(1000),
  back: z.string().min(1).max(2000),
  interval_days: z.number().int().min(1).default(1),
  next_review_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
});
export type BookmarkFlashcard = z.infer<typeof BookmarkFlashcardSchema>;

export const BookmarkPayloadSchema = z.object({
  url: z.string().min(1).max(2000),
  title: z.string().min(1).max(240),
  excerpt: z.string().max(2000).default(""),
  reader_snapshot_md: z.string().max(200_000).default(""),
  status: BookmarkStatusSchema.default("TO_READ"),
  tags: z.array(z.string().max(50)).default([]),
  highlights: z.array(BookmarkHighlightSchema).default([]),
  flashcards: z.array(BookmarkFlashcardSchema).default([]),
  next_resurface_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  is_favorite: z.boolean().default(false),
});
export type BookmarkPayload = z.infer<typeof BookmarkPayloadSchema>;

export const JournalTemplateSchema = z.enum([
  "MORNING",
  "EVENING",
  "DAILY_LOG",
  "WEEKLY_REVIEW",
  "CUSTOM",
]);
export type JournalTemplate = z.infer<typeof JournalTemplateSchema>;

export const JournalAttachmentSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["PHOTO", "VOICE"]),
  uri: z.string().min(1).max(2000),
  label: z.string().min(1).max(200),
  duration_sec: z.number().int().nonnegative().nullable().default(null),
});
export type JournalAttachment = z.infer<typeof JournalAttachmentSchema>;

export const JournalEntryPayloadSchema = z.object({
  entry_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  template: JournalTemplateSchema.default("DAILY_LOG"),
  title: z.string().max(200).default(""),
  body_md: z.string().max(200_000).default(""),
  mood: z.number().int().min(1).max(5).nullable().default(null),
  energy: z.number().int().min(1).max(5).nullable().default(null),
  tags: z.array(z.string().max(50)).default([]),
  attachments: z.array(JournalAttachmentSchema).default([]),
  is_encrypted: z.boolean().default(false),
  encrypted_envelope_json: z.string().nullable().default(null),
});
export type JournalEntryPayload = z.infer<typeof JournalEntryPayloadSchema>;
