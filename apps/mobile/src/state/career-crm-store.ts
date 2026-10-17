import {
  CareerCrmService,
  KnowledgeService,
  type LocalEntityRecord,
  getContactInteractionPayload,
  getContactPayload,
  getEmailReminderPayload,
  getJobAppPayload,
  getReviewSnapshotPayload,
} from "@spine/core";
import type {
  ContactInteractionChannel,
  ContactInteractionPayload,
  ContactPayload,
  EmailReminderPayload,
  EmailReminderStatus,
  JobAppPayload,
  JobInterviewRound,
  JobStage,
  ReviewPeriod,
  ReviewSnapshotPayload,
} from "@spine/types";
import { create } from "zustand";
import { getLocalDb } from "../lib/local-db";
import { createScopeGuard, triggerBackgroundSync } from "../lib/store-scope";
import { useKnowledgeStore } from "./knowledge-store";
import { registerPostSyncHook } from "./sync-store";

export interface CrmItem<T> {
  id: string;
  payload: T;
  createdAtMs: number;
  updatedAtMs: number;
}

interface CareerCrmAccountState {
  scopeId: string | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  jobApps: CrmItem<JobAppPayload>[];
  emailReminders: CrmItem<EmailReminderPayload>[];
  contacts: CrmItem<ContactPayload>[];
  interactions: CrmItem<ContactInteractionPayload>[];
  reviews: CrmItem<ReviewSnapshotPayload>[];
}

export interface CareerCrmState extends CareerCrmAccountState {
  loadCareerCrm: () => Promise<void>;
  resetCareerCrmState: () => void;
  clearError: () => void;

  createJobApp: (input: {
    company: string;
    role: string;
    stage?: JobStage;
    ctcLpa?: string;
    url?: string;
    source?: string;
    jdSnapshotMd?: string;
    recruiterName?: string;
  }) => Promise<void>;
  updateJobStage: (id: string, stage: JobStage) => Promise<void>;
  addInterviewRound: (jobId: string, round: Omit<JobInterviewRound, "id">) => Promise<void>;
  deleteJobApp: (id: string) => Promise<void>;

  createEmailReminder: (input: {
    recipientName: string;
    recipientEmail?: string;
    subject: string;
    sentDate: string;
    followUpDays?: number;
    templateName?: string;
    notes?: string;
  }) => Promise<void>;
  updateEmailStatus: (id: string, status: EmailReminderStatus) => Promise<void>;
  deleteEmailReminder: (id: string) => Promise<void>;

  createContact: (input: {
    name: string;
    company?: string;
    role?: string;
    email?: string;
    phone?: string;
    birthdayMmdd?: string | null;
    keepInTouchDays?: number | null;
    notes?: string;
  }) => Promise<void>;
  logInteraction: (input: {
    contactId: string;
    interactionDate: string;
    channel: ContactInteractionChannel;
    summary: string;
  }) => Promise<void>;
  deleteContact: (id: string) => Promise<void>;

  generateReview: (period: ReviewPeriod) => Promise<void>;
  saveReviewToJournal: (reviewId: string) => Promise<void>;
  deleteReview: (id: string) => Promise<void>;
}

function emptyState(scopeId: string | null): CareerCrmAccountState {
  return {
    scopeId,
    loading: false,
    saving: false,
    error: null,
    jobApps: [],
    emailReminders: [],
    contacts: [],
    interactions: [],
    reviews: [],
  };
}

const guard = createScopeGuard<CareerCrmAccountState>(emptyState);

function wrap<T>(rec: LocalEntityRecord, getter: (r: LocalEntityRecord) => T): CrmItem<T> {
  return {
    id: rec.id,
    payload: getter(rec),
    createdAtMs: rec.created_at_ms,
    updatedAtMs: rec.updated_at_ms,
  };
}

function computePeriodRange(period: ReviewPeriod): {
  periodLabel: string;
  startDate: string;
  endDate: string;
} {
  const now = new Date();
  const endDate = now.toISOString().slice(0, 10);
  const start = new Date(now);
  if (period === "WEEKLY") {
    start.setUTCDate(start.getUTCDate() - 6);
    return {
      periodLabel: `Weekly Review (${endDate})`,
      startDate: start.toISOString().slice(0, 10),
      endDate,
    };
  }
  if (period === "MONTHLY") {
    start.setUTCDate(1);
    return {
      periodLabel: `Monthly Review (${endDate.slice(0, 7)})`,
      startDate: start.toISOString().slice(0, 10),
      endDate,
    };
  }
  return {
    periodLabel: `Yearly Review (${endDate.slice(0, 4)})`,
    startDate: `${endDate.slice(0, 4)}-01-01`,
    endDate,
  };
}

export const useCareerCrmStore = create<CareerCrmState>((set, get) => {
  async function mutate<R>(
    fallbackMsg: string,
    defaultReturn: R,
    fn: (service: CareerCrmService, db: Awaited<ReturnType<typeof getLocalDb>>) => Promise<R>,
  ): Promise<R> {
    const op = guard.capture();
    guard.bind(set, get, op.scopeId);
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb(op.scopeId);
      const service = new CareerCrmService(db);
      const res = await fn(service, db);
      if (guard.isCurrent(op)) {
        triggerBackgroundSync(op.scopeId);
        await get().loadCareerCrm();
      }
      return res;
    } catch (err) {
      if (guard.isCurrent(op)) {
        set({ error: err instanceof Error ? err.message : fallbackMsg });
      }
      return defaultReturn;
    } finally {
      if (guard.isCurrent(op)) set({ saving: false });
    }
  }

  return {
    ...emptyState(null),

    clearError: () => set({ error: null }),

    resetCareerCrmState: () => {
      guard.bumpEpoch();
      set(emptyState(null));
    },

    loadCareerCrm: async () => {
      const op = guard.capture();
      guard.bind(set, get, op.scopeId);
      set({ loading: true, error: null });
      try {
        const db = await getLocalDb(op.scopeId);
        const service = new CareerCrmService(db);
        const [jobs, emails, contacts, interactions, reviews] = await Promise.all([
          service.listJobApps(),
          service.listEmailReminders(),
          service.listContacts(),
          service.listInteractions(),
          service.listReviews(),
        ]);
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({
          loading: false,
          jobApps: jobs.map((r) => wrap(r, getJobAppPayload)),
          emailReminders: emails.map((r) => wrap(r, getEmailReminderPayload)),
          contacts: contacts.map((r) => wrap(r, getContactPayload)),
          interactions: interactions.map((r) => wrap(r, getContactInteractionPayload)),
          reviews: reviews.map((r) => wrap(r, getReviewSnapshotPayload)),
        });
      } catch (err) {
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({
          loading: false,
          error: err instanceof Error ? err.message : "Failed to load Career & CRM data",
        });
      }
    },

    createJobApp: async (input) => {
      const todayIso = new Date().toISOString().slice(0, 10);
      await mutate("Failed to create job application", undefined, async (service) => {
        await service.createJobApp({
          company: input.company,
          role: input.role,
          stage: input.stage,
          ctc_lpa: input.ctcLpa,
          url: input.url,
          source: input.source,
          jd_snapshot_md: input.jdSnapshotMd,
          recruiter_name: input.recruiterName,
          applied_date: input.stage && input.stage !== "WISHLIST" ? todayIso : null,
        });
      });
    },

    updateJobStage: async (id, stage) => {
      const todayIso = new Date().toISOString().slice(0, 10);
      const existing = get().jobApps.find((j) => j.id === id);
      await mutate("Failed to update job stage", undefined, async (service) => {
        await service.updateJobApp(id, {
          stage,
          applied_date: existing?.payload.applied_date ?? (stage !== "WISHLIST" ? todayIso : null),
        });
      });
    },

    addInterviewRound: async (jobId, round) => {
      await mutate("Failed to add interview round", undefined, async (service) => {
        await service.addInterviewRound(jobId, round);
      });
    },

    deleteJobApp: async (id) => {
      await mutate("Failed to delete job application", undefined, async (service) => {
        await service.deleteJobApp(id);
      });
    },

    createEmailReminder: async (input) => {
      await mutate("Failed to save outreach reminder", undefined, async (service) => {
        await service.createEmailReminder({
          recipient_name: input.recipientName,
          recipient_email: input.recipientEmail,
          subject: input.subject,
          sent_date: input.sentDate,
          follow_up_days: input.followUpDays,
          template_name: input.templateName,
          notes: input.notes,
        });
      });
    },

    updateEmailStatus: async (id, status) => {
      await mutate("Failed to update email status", undefined, async (service) => {
        await service.updateEmailReminder(id, { status });
      });
    },

    deleteEmailReminder: async (id) => {
      await mutate("Failed to delete email reminder", undefined, async (service) => {
        await service.deleteEmailReminder(id);
      });
    },

    createContact: async (input) => {
      await mutate("Failed to save contact", undefined, async (service) => {
        await service.createContact({
          name: input.name,
          company: input.company,
          role: input.role,
          email: input.email,
          phone: input.phone,
          birthday_mmdd: input.birthdayMmdd,
          keep_in_touch_days: input.keepInTouchDays,
          notes: input.notes,
        });
      });
    },

    logInteraction: async (input) => {
      await mutate("Failed to log interaction", undefined, async (service) => {
        await service.logInteraction({
          contact_id: input.contactId,
          interaction_date: input.interactionDate,
          channel: input.channel,
          summary: input.summary,
        });
      });
    },

    deleteContact: async (id) => {
      await mutate("Failed to delete contact", undefined, async (service) => {
        await service.deleteContact(id);
      });
    },

    generateReview: async (period) => {
      const range = computePeriodRange(period);
      await mutate("Failed to generate review scorecard", undefined, async (service) => {
        await service.generateReviewSnapshot({
          period,
          period_label: range.periodLabel,
          start_date: range.startDate,
          end_date: range.endDate,
        });
      });
    },

    saveReviewToJournal: async (reviewId) => {
      const rev = get().reviews.find((r) => r.id === reviewId);
      if (!rev) return;
      await mutate("Failed to save review to Journal", undefined, async (service, db) => {
        const knowledge = new KnowledgeService(db);
        const existing = await knowledge.getJournalEntryByDate(rev.payload.end_date);
        const prevBody = existing
          ? useKnowledgeStore.getState().decryptJournalBody({
              id: existing.id,
              entryDate: rev.payload.end_date,
              template: "WEEKLY_REVIEW",
              title: "",
              bodyMd: (existing.payload as { body_md?: string }).body_md ?? "",
              mood: null,
              energy: null,
              tags: [],
              attachments: [],
              isEncrypted: Boolean((existing.payload as { is_encrypted?: boolean }).is_encrypted),
              encryptedEnvelopeJson:
                (existing.payload as { encrypted_envelope_json?: string | null })
                  .encrypted_envelope_json ?? null,
              createdAtMs: existing.created_at_ms,
              updatedAtMs: existing.updated_at_ms,
            }).bodyMd
          : "";
        const nextBody = prevBody.trim()
          ? `${prevBody.trim()}\n\n${rev.payload.summary_md}`
          : rev.payload.summary_md;
        await useKnowledgeStore.getState().upsertJournalEntry({
          entryDate: rev.payload.end_date,
          template: "WEEKLY_REVIEW",
          bodyMd: nextBody,
        });
        await service.markReviewSavedToJournal(reviewId);
      });
    },

    deleteReview: async (id) => {
      await mutate("Failed to delete review", undefined, async (service) => {
        await service.deleteReview(id);
      });
    },
  };
});

registerPostSyncHook(() => {
  void useCareerCrmStore.getState().loadCareerCrm();
});
