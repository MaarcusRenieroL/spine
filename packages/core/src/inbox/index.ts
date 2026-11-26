import type {
  SyncEntityType,
  UniversalInboxContentType,
  UniversalInboxItemRecord,
  UniversalInboxPayload,
  UniversalInboxStatus,
} from "@spine/types";
import type { AutomationEngine } from "../automations/index.js";
import { toDateString } from "../habits/date-utils.js";
import type { EntityLinkService } from "../links/index.js";
import type { LocalDatabase, LocalEntityRecord } from "../sqlite/index.js";
import { uuidv7 } from "../utils/index.js";

export type InboxFilterStatus = UniversalInboxStatus | "ALL";
export type InboxSortField = "updated_at_ms" | "created_at_ms";
export type SortDirection = "asc" | "desc";

export interface InboxListOptions {
  status?: InboxFilterStatus;
  statuses?: UniversalInboxStatus[];
  contentTypes?: UniversalInboxContentType[];
  query?: string;
  sortBy?: InboxSortField;
  sortDir?: SortDirection;
  limit?: number;
}

export type InboxTriageTarget =
  | "task"
  | "note"
  | "bookmark"
  | "ledger_entry"
  | "job_app"
  | "calendar_event";

export interface CaptureInboxInput {
  content_type?: UniversalInboxContentType;
  raw_text?: string | null;
  url?: string | null;
  media_ref?: string | null;
  nowMs?: number;
}

export interface InboxCounts {
  pending: number;
  triaged: number;
  archived: number;
  total: number;
}

export function detectInboxUrl(rawText: string | null | undefined): string | null {
  const trimmed = rawText?.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function isValidHttpUrl(value: string | null): boolean {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function deriveInboxTitle(item: UniversalInboxItemRecord): string {
  const firstLine = item.raw_text
    ?.split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  const candidate = firstLine || item.url?.trim() || item.media_ref?.trim() || "Inbox Item";
  return candidate.length > 120 ? `${candidate.slice(0, 117)}...` : candidate;
}

function deriveInboxBody(item: UniversalInboxItemRecord): string | null {
  const parts: string[] = [];
  if (item.raw_text?.trim()) parts.push(item.raw_text.trim());
  if (item.url?.trim() && item.url.trim() !== item.raw_text?.trim()) {
    parts.push(item.url.trim());
  }
  if (item.media_ref?.trim()) parts.push(`Media: ${item.media_ref.trim()}`);
  return parts.length > 0 ? parts.join("\n\n") : null;
}

async function materializeTriagedEntity(
  db: LocalDatabase,
  item: UniversalInboxItemRecord,
  targetType: InboxTriageTarget,
  targetId: string,
  nowMs: number,
): Promise<void> {
  const title = deriveInboxTitle(item);
  const body = deriveInboxBody(item);
  const todayStr = toDateString(nowMs);

  switch (targetType) {
    case "task":
      await db.upsertEntity(
        "task",
        {
          project_id: null,
          parent_task_id: null,
          title,
          description_md: body,
          status: "TODO",
          priority: "P3",
          due_date: null,
          due_time_hhmm: null,
          scheduled_date: null,
          estimated_mins: null,
          tags: ["inbox"],
          recurrence_rule: "NONE",
          is_blocking_task: false,
          blocked_by_task_ids: [],
          completed_at_ms: null,
          sort_order: 0,
        },
        { id: targetId, nowMs },
      );
      return;
    case "note":
      await db.upsertEntity(
        "note",
        {
          title,
          body_md: body ?? "",
          folder_id: null,
          status_id: "stage-inbox",
          tags: ["inbox"],
          is_pinned_hub: false,
          icon: null,
          properties: [],
        },
        { id: targetId, nowMs },
      );
      return;
    case "bookmark":
      await db.upsertEntity(
        "bookmark",
        {
          url: item.url ?? "https://spine.local/inbox",
          title,
          excerpt: item.raw_text ?? "",
          reader_snapshot_md: "",
          status: "TO_READ",
          tags: ["inbox"],
          highlights: [],
          flashcards: [],
          next_resurface_date: null,
          is_favorite: false,
        },
        { id: targetId, nowMs },
      );
      return;
    case "job_app":
      await db.upsertEntity(
        "job_app",
        {
          company: title,
          role: "Role TBD",
          stage: "WISHLIST",
          ctc_lpa: "",
          url: item.url ?? "",
          source: "Inbox",
          jd_snapshot_md: "",
          vault_resume_id: null,
          recruiter_name: "",
          applied_date: null,
          interview_rounds: [],
          notes: body ?? "",
        },
        { id: targetId, nowMs },
      );
      return;
    case "calendar_event":
      await db.upsertEntity(
        "calendar_event",
        {
          title,
          description_md: body,
          location: null,
          start_date: todayStr,
          end_date: todayStr,
          start_time_hhmm: null,
          end_time_hhmm: null,
          is_all_day: true,
          kind: "REMINDER",
          recurrence_rule: "NONE",
          reminder_mins_before: null,
          is_blocking_reminder: false,
          linked_task_id: null,
          google_event_id: null,
          google_calendar_id: null,
          google_etag: null,
          ics_uid: null,
          color_tag: null,
          is_cancelled: false,
        },
        { id: targetId, nowMs },
      );
      return;
    case "ledger_entry":
      return;
  }
}

function toInboxRecord(entity: LocalEntityRecord): UniversalInboxItemRecord {
  const p = entity.payload as unknown as UniversalInboxPayload;
  return {
    id: entity.id,
    created_at_ms: entity.created_at_ms,
    updated_at_ms: entity.updated_at_ms,
    deleted_at_ms: entity.deleted_at_ms,
    version: entity.version,
    server_seq: entity.server_seq,
    content_type: p.content_type,
    raw_text: p.raw_text ?? null,
    url: p.url ?? null,
    media_ref: p.media_ref ?? null,
    triaged_to_type: p.triaged_to_type ?? null,
    triaged_to_id: p.triaged_to_id ?? null,
    status: p.status,
  };
}

export interface InboxServiceHooks {
  automations?: AutomationEngine;
  links?: EntityLinkService;
}

export class InboxService {
  private readonly automations?: AutomationEngine;
  private readonly links?: EntityLinkService;

  constructor(
    private readonly db: LocalDatabase,
    hooks: InboxServiceHooks = {},
  ) {
    this.automations = hooks.automations;
    this.links = hooks.links;
  }

  async capture(input: CaptureInboxInput): Promise<UniversalInboxItemRecord> {
    const nowMs = input.nowMs ?? Date.now();
    const rawText = input.raw_text?.trim() || null;
    let url = input.url?.trim() || null;
    const mediaRef = input.media_ref?.trim() || null;

    let contentType = input.content_type;
    if (!contentType) {
      if (url) {
        contentType = "LINK";
      } else {
        const detected = detectInboxUrl(rawText);
        if (detected) {
          contentType = "LINK";
          url = detected;
        } else {
          contentType = "TEXT";
        }
      }
    }

    if (contentType === "TEXT" && !rawText) {
      throw new Error("Text capture requires non-empty text");
    }
    if (contentType === "LINK") {
      if (!url) {
        const detected = detectInboxUrl(rawText);
        if (detected) url = detected;
      }
      if (!isValidHttpUrl(url)) {
        throw new Error("Link capture requires a valid http(s) URL");
      }
    }
    if ((contentType === "PHOTO" || contentType === "VOICE") && !mediaRef && !rawText) {
      throw new Error(`${contentType} capture requires a media reference or note`);
    }

    const entity = await this.db.upsertEntity(
      "universal_inbox_item",
      {
        content_type: contentType,
        raw_text: rawText,
        url,
        media_ref: mediaRef,
        triaged_to_type: null,
        triaged_to_id: null,
        status: "PENDING",
      },
      { nowMs },
    );
    const record = toInboxRecord(entity);
    if (this.automations) {
      await this.automations.dispatchEvent(
        "inbox.item_captured",
        {
          entity_type: "universal_inbox_item",
          entity_id: record.id,
          content_type: record.content_type,
          raw_text: record.raw_text,
          url: record.url,
          status: record.status,
        },
        { nowMs },
      );
    }
    return record;
  }

  async list(options: InboxListOptions = {}): Promise<UniversalInboxItemRecord[]> {
    const status = options.status ?? "PENDING";
    const statuses = options.statuses;
    const contentTypes = options.contentTypes;
    const sortBy: InboxSortField = options.sortBy ?? "updated_at_ms";
    const sortDir: SortDirection = options.sortDir ?? "desc";
    const limit = options.limit ?? 200;
    const trimmedQuery = options.query?.trim();

    let records: UniversalInboxItemRecord[];
    if (trimmedQuery) {
      const hits = await this.db.searchFts(trimmedQuery, {
        entityType: "universal_inbox_item",
        limit,
      });
      const loaded = await Promise.all(
        hits.map((hit) => this.db.getEntity("universal_inbox_item", hit.entity_id)),
      );
      records = loaded
        .filter((item): item is LocalEntityRecord => item !== null && item.deleted_at_ms === null)
        .map(toInboxRecord);
    } else {
      const all = await this.db.listEntities("universal_inbox_item", { limit });
      records = all.map(toInboxRecord);
    }

    if (statuses && statuses.length > 0) {
      const allowed = new Set(statuses);
      records = records.filter((item) => allowed.has(item.status));
    } else if (status !== "ALL") {
      records = records.filter((item) => item.status === status);
    }

    if (contentTypes && contentTypes.length > 0) {
      const allowedTypes = new Set(contentTypes);
      records = records.filter((item) => allowedTypes.has(item.content_type));
    }

    records.sort((a, b) => {
      const diff = a[sortBy] - b[sortBy];
      return sortDir === "asc" ? diff : -diff;
    });

    return records;
  }

  async triage(
    id: string,
    params: { targetType: InboxTriageTarget; targetId?: string; nowMs?: number },
  ): Promise<UniversalInboxItemRecord> {
    const existing = await this.db.getEntity("universal_inbox_item", id);
    if (!existing || existing.deleted_at_ms !== null) {
      throw new Error("Inbox item not found");
    }
    const nowMs = params.nowMs ?? Date.now();
    const targetId = params.targetId ?? uuidv7(nowMs);
    if (!params.targetId) {
      await materializeTriagedEntity(
        this.db,
        toInboxRecord(existing),
        params.targetType,
        targetId,
        nowMs,
      );
    }
    const updated = await this.db.upsertEntity(
      "universal_inbox_item",
      {
        ...existing.payload,
        status: "TRIAGED",
        triaged_to_type: params.targetType,
        triaged_to_id: targetId,
      },
      { id, nowMs },
    );
    const record = toInboxRecord(updated);
    if (this.links) {
      await this.links.link({
        source_type: "universal_inbox_item",
        source_id: id,
        target_type: params.targetType as SyncEntityType,
        target_id: targetId,
        relation_label: "triaged_from",
        nowMs,
      });
    }
    if (this.automations) {
      await this.automations.dispatchEvent(
        "inbox.item_triaged",
        {
          entity_type: "universal_inbox_item",
          entity_id: id,
          target_type: params.targetType,
          target_id: targetId,
          raw_text: record.raw_text,
          content_type: record.content_type,
        },
        { nowMs },
      );
    }
    return record;
  }

  async archive(id: string, nowMs: number = Date.now()): Promise<UniversalInboxItemRecord> {
    const existing = await this.db.getEntity("universal_inbox_item", id);
    if (!existing || existing.deleted_at_ms !== null) {
      throw new Error("Inbox item not found");
    }
    const updated = await this.db.upsertEntity(
      "universal_inbox_item",
      {
        ...existing.payload,
        status: "ARCHIVED",
      },
      { id, nowMs },
    );
    return toInboxRecord(updated);
  }

  async reopen(id: string, nowMs: number = Date.now()): Promise<UniversalInboxItemRecord> {
    const existing = await this.db.getEntity("universal_inbox_item", id);
    if (!existing || existing.deleted_at_ms !== null) {
      throw new Error("Inbox item not found");
    }
    const updated = await this.db.upsertEntity(
      "universal_inbox_item",
      {
        ...existing.payload,
        status: "PENDING",
        triaged_to_type: null,
        triaged_to_id: null,
      },
      { id, nowMs },
    );
    return toInboxRecord(updated);
  }

  async delete(id: string, nowMs: number = Date.now()): Promise<boolean> {
    return this.db.deleteEntity("universal_inbox_item", id, nowMs);
  }

  async getCounts(): Promise<InboxCounts> {
    const rows = await this.db.executor.all<{ status: UniversalInboxStatus; count: number }>(
      `SELECT status, COUNT(*) as count
       FROM universal_inbox_items
       WHERE deleted_at_ms IS NULL
       GROUP BY status`,
    );
    const counts: InboxCounts = { pending: 0, triaged: 0, archived: 0, total: 0 };
    for (const row of rows) {
      const n = Number(row.count ?? 0);
      if (row.status === "PENDING") counts.pending = n;
      else if (row.status === "TRIAGED") counts.triaged = n;
      else if (row.status === "ARCHIVED") counts.archived = n;
      counts.total += n;
    }
    return counts;
  }
}
