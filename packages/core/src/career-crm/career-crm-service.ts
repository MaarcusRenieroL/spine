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
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { uuidv7 } from "../utils/index.js";

export function getJobAppPayload(record: LocalEntityRecord): JobAppPayload {
  return record.payload as unknown as JobAppPayload;
}

export function getEmailReminderPayload(record: LocalEntityRecord): EmailReminderPayload {
  return record.payload as unknown as EmailReminderPayload;
}

export function getContactPayload(record: LocalEntityRecord): ContactPayload {
  return record.payload as unknown as ContactPayload;
}

export function getContactInteractionPayload(record: LocalEntityRecord): ContactInteractionPayload {
  return record.payload as unknown as ContactInteractionPayload;
}

export function getReviewSnapshotPayload(record: LocalEntityRecord): ReviewSnapshotPayload {
  return record.payload as unknown as ReviewSnapshotPayload;
}

function addDaysIso(isoDate: string, days: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function isFollowUpDue(reminder: EmailReminderPayload, todayIso: string): boolean {
  if (reminder.status !== "WAITING") return false;
  const dueIso = addDaysIso(reminder.sent_date, reminder.follow_up_days);
  return todayIso >= dueIso;
}

export function isKeepInTouchDue(contact: ContactPayload, todayIso: string): boolean {
  if (!contact.keep_in_touch_days) return false;
  if (!contact.last_contacted_date) return true;
  const dueIso = addDaysIso(contact.last_contacted_date, contact.keep_in_touch_days);
  return todayIso >= dueIso;
}

export interface JobFunnelSummary {
  total: number;
  byStage: Record<JobStage, number>;
  activeCount: number;
  interviewRatePct: number;
  offerRatePct: number;
}

export function computeJobFunnel(jobs: readonly LocalEntityRecord[]): JobFunnelSummary {
  const byStage: Record<JobStage, number> = {
    WISHLIST: 0,
    APPLIED: 0,
    OA: 0,
    INTERVIEW: 0,
    OFFER: 0,
    REJECTED: 0,
    GHOSTED: 0,
  };
  for (const job of jobs) {
    const p = getJobAppPayload(job);
    byStage[p.stage] = (byStage[p.stage] ?? 0) + 1;
  }
  const appliedOrBeyond = jobs.length - byStage.WISHLIST;
  const reachedInterview = byStage.INTERVIEW + byStage.OFFER;
  return {
    total: jobs.length,
    byStage,
    activeCount: byStage.WISHLIST + byStage.APPLIED + byStage.OA + byStage.INTERVIEW,
    interviewRatePct:
      appliedOrBeyond > 0 ? Math.round((reachedInterview / appliedOrBeyond) * 100) : 0,
    offerRatePct: appliedOrBeyond > 0 ? Math.round((byStage.OFFER / appliedOrBeyond) * 100) : 0,
  };
}

export class CareerCrmService {
  constructor(private readonly db: LocalDatabase) {}

  // ── Job Tracker ──────────────────────────────────────────────────────────

  async listJobApps(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("job_app");
    return rows.sort((a, b) => b.updated_at_ms - a.updated_at_ms);
  }

  async createJobApp(input: {
    id?: string;
    company: string;
    role: string;
    stage?: JobStage;
    ctc_lpa?: string;
    url?: string;
    source?: string;
    jd_snapshot_md?: string;
    vault_resume_id?: string | null;
    recruiter_name?: string;
    applied_date?: string | null;
    notes?: string;
  }): Promise<LocalEntityRecord> {
    return this.db.upsertEntity(
      "job_app",
      {
        company: input.company.trim(),
        role: input.role.trim(),
        stage: input.stage ?? "WISHLIST",
        ctc_lpa: input.ctc_lpa?.trim() ?? "",
        url: input.url?.trim() ?? "",
        source: input.source?.trim() || "Direct",
        jd_snapshot_md: input.jd_snapshot_md ?? "",
        vault_resume_id: input.vault_resume_id ?? null,
        recruiter_name: input.recruiter_name?.trim() ?? "",
        applied_date: input.applied_date ?? null,
        interview_rounds: [],
        notes: input.notes ?? "",
      },
      { id: input.id ?? uuidv7() },
    );
  }

  async updateJobApp(id: string, patch: Partial<JobAppPayload>): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("job_app", id);
    if (!existing) return null;
    const prev = getJobAppPayload(existing);
    return this.db.upsertEntity("job_app", { ...prev, ...patch }, { id });
  }

  async addInterviewRound(
    jobId: string,
    round: Omit<JobInterviewRound, "id">,
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("job_app", jobId);
    if (!existing) return null;
    const prev = getJobAppPayload(existing);
    const nextRound: JobInterviewRound = { ...round, id: uuidv7() };
    return this.db.upsertEntity(
      "job_app",
      {
        ...prev,
        stage: prev.stage === "WISHLIST" || prev.stage === "APPLIED" ? "INTERVIEW" : prev.stage,
        interview_rounds: [...prev.interview_rounds, nextRound],
      },
      { id: jobId },
    );
  }

  async deleteJobApp(id: string): Promise<void> {
    await this.db.deleteEntity("job_app", id);
  }

  // ── Email Follow-Ups ─────────────────────────────────────────────────────

  async listEmailReminders(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("email_reminder");
    return rows.sort((a, b) =>
      getEmailReminderPayload(b).sent_date.localeCompare(getEmailReminderPayload(a).sent_date),
    );
  }

  async createEmailReminder(input: {
    id?: string;
    recipient_name: string;
    recipient_email?: string;
    subject: string;
    sent_date: string;
    follow_up_days?: number;
    status?: EmailReminderStatus;
    notes?: string;
    template_name?: string;
  }): Promise<LocalEntityRecord> {
    return this.db.upsertEntity(
      "email_reminder",
      {
        recipient_name: input.recipient_name.trim(),
        recipient_email: input.recipient_email?.trim() ?? "",
        subject: input.subject.trim(),
        sent_date: input.sent_date,
        follow_up_days: input.follow_up_days ?? 5,
        status: input.status ?? "WAITING",
        notes: input.notes ?? "",
        template_name: input.template_name ?? "",
      },
      { id: input.id ?? uuidv7() },
    );
  }

  async updateEmailReminder(
    id: string,
    patch: Partial<EmailReminderPayload>,
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("email_reminder", id);
    if (!existing) return null;
    const prev = getEmailReminderPayload(existing);
    return this.db.upsertEntity("email_reminder", { ...prev, ...patch }, { id });
  }

  async deleteEmailReminder(id: string): Promise<void> {
    await this.db.deleteEntity("email_reminder", id);
  }

  // ── Personal CRM / Contacts ──────────────────────────────────────────────

  async listContacts(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("contact");
    return rows.sort((a, b) => getContactPayload(a).name.localeCompare(getContactPayload(b).name));
  }

  async createContact(input: {
    id?: string;
    name: string;
    company?: string;
    role?: string;
    email?: string;
    phone?: string;
    birthday_mmdd?: string | null;
    keep_in_touch_days?: number | null;
    last_contacted_date?: string | null;
    tags?: string[];
    notes?: string;
  }): Promise<LocalEntityRecord> {
    return this.db.upsertEntity(
      "contact",
      {
        name: input.name.trim(),
        company: input.company?.trim() ?? "",
        role: input.role?.trim() ?? "",
        email: input.email?.trim() ?? "",
        phone: input.phone?.trim() ?? "",
        birthday_mmdd: input.birthday_mmdd ?? null,
        keep_in_touch_days: input.keep_in_touch_days ?? 30,
        last_contacted_date: input.last_contacted_date ?? null,
        tags: input.tags ?? [],
        notes: input.notes ?? "",
      },
      { id: input.id ?? uuidv7() },
    );
  }

  async updateContact(
    id: string,
    patch: Partial<ContactPayload>,
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("contact", id);
    if (!existing) return null;
    const prev = getContactPayload(existing);
    return this.db.upsertEntity("contact", { ...prev, ...patch }, { id });
  }

  async deleteContact(id: string): Promise<void> {
    const interactions = await this.listInteractions(id);
    for (const i of interactions) {
      await this.db.deleteEntity("contact_interaction", i.id);
    }
    await this.db.deleteEntity("contact", id);
  }

  async listInteractions(contactId?: string): Promise<LocalEntityRecord[]> {
    const all = await this.db.listEntities("contact_interaction");
    const filtered = contactId
      ? all.filter((i) => getContactInteractionPayload(i).contact_id === contactId)
      : all;
    return filtered.sort((a, b) =>
      getContactInteractionPayload(b).interaction_date.localeCompare(
        getContactInteractionPayload(a).interaction_date,
      ),
    );
  }

  async logInteraction(input: {
    contact_id: string;
    interaction_date: string;
    channel?: ContactInteractionChannel;
    summary: string;
  }): Promise<LocalEntityRecord> {
    const interaction = await this.db.upsertEntity("contact_interaction", {
      contact_id: input.contact_id,
      interaction_date: input.interaction_date,
      channel: input.channel ?? "MESSAGE",
      summary: input.summary.trim(),
    });
    const contact = await this.db.getEntity("contact", input.contact_id);
    if (contact) {
      const prev = getContactPayload(contact);
      const nextDate =
        !prev.last_contacted_date || input.interaction_date > prev.last_contacted_date
          ? input.interaction_date
          : prev.last_contacted_date;
      await this.db.upsertEntity(
        "contact",
        { ...prev, last_contacted_date: nextDate },
        { id: contact.id },
      );
    }
    return interaction;
  }

  // ── Reviews & Analytics ──────────────────────────────────────────────────

  async listReviews(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("review_snapshot");
    return rows.sort((a, b) => b.created_at_ms - a.created_at_ms);
  }

  async generateReviewSnapshot(input: {
    period: ReviewPeriod;
    period_label: string;
    start_date: string;
    end_date: string;
  }): Promise<LocalEntityRecord> {
    const [tasks, checkins, focusSessions, workouts, journals, jobs] = await Promise.all([
      this.db.listEntities("task"),
      this.db.listEntities("habit_checkin"),
      this.db.listEntities("focus_session"),
      this.db.listEntities("workout"),
      this.db.listEntities("journal_entry"),
      this.db.listEntities("job_app"),
    ]);

    const startMs = new Date(`${input.start_date}T00:00:00Z`).getTime();
    const endMs = new Date(`${input.end_date}T23:59:59Z`).getTime();

    const tasksCompleted = tasks.filter((t) => {
      const p = t.payload as { status?: string; completed_at_ms?: number | null };
      const ts = p.completed_at_ms ?? t.updated_at_ms;
      return p.status === "DONE" && ts >= startMs && ts <= endMs;
    }).length;

    const habitsCheckins = checkins.filter((c) => {
      const p = c.payload as { checkin_date?: string; status?: string };
      return (
        p.status === "DONE" &&
        typeof p.checkin_date === "string" &&
        p.checkin_date >= input.start_date &&
        p.checkin_date <= input.end_date
      );
    }).length;

    const focusMins = Math.round(
      focusSessions
        .filter((f) => {
          const p = f.payload as { started_at_ms?: number; actual_duration_sec?: number };
          const ts = p.started_at_ms ?? f.created_at_ms;
          return ts >= startMs && ts <= endMs;
        })
        .reduce(
          (acc, f) =>
            acc + ((f.payload as { actual_duration_sec?: number }).actual_duration_sec ?? 0),
          0,
        ) / 60,
    );

    const workoutsCount = workouts.filter((w) => {
      const p = w.payload as { started_at_ms?: number };
      const ts = p.started_at_ms ?? w.created_at_ms;
      return ts >= startMs && ts <= endMs;
    }).length;

    const journalEntries = journals.filter((j) => {
      const p = j.payload as { entry_date?: string };
      return (
        typeof p.entry_date === "string" &&
        p.entry_date >= input.start_date &&
        p.entry_date <= input.end_date
      );
    }).length;

    const jobsApplied = jobs.filter((j) => {
      const p = j.payload as { applied_date?: string | null };
      return (
        typeof p.applied_date === "string" &&
        p.applied_date >= input.start_date &&
        p.applied_date <= input.end_date
      );
    }).length;

    const summaryMd = [
      `# ${input.period_label} Scorecard`,
      `_${input.start_date} → ${input.end_date}_`,
      "",
      "| Metric | Count |",
      "| --- | --- |",
      `| Tasks Completed | ${tasksCompleted} |`,
      `| Habit Check-Ins | ${habitsCheckins} |`,
      `| Deep-Work Focus | ${focusMins} min |`,
      `| Workouts Logged | ${workoutsCount} |`,
      `| Journal Entries | ${journalEntries} |`,
      `| Jobs Applied | ${jobsApplied} |`,
    ].join("\n");

    return this.db.upsertEntity("review_snapshot", {
      period: input.period,
      period_label: input.period_label,
      start_date: input.start_date,
      end_date: input.end_date,
      tasks_completed: tasksCompleted,
      habits_checkins: habitsCheckins,
      focus_mins: focusMins,
      workouts_count: workoutsCount,
      journal_entries: journalEntries,
      jobs_applied: jobsApplied,
      summary_md: summaryMd,
      saved_to_journal: false,
    });
  }

  async markReviewSavedToJournal(id: string): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("review_snapshot", id);
    if (!existing) return null;
    const prev = getReviewSnapshotPayload(existing);
    return this.db.upsertEntity("review_snapshot", { ...prev, saved_to_journal: true }, { id });
  }

  async deleteReview(id: string): Promise<void> {
    await this.db.deleteEntity("review_snapshot", id);
  }
}
