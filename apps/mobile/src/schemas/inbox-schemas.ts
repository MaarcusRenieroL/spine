import type { InboxTriageTarget } from "@spine/core";
import { UniversalInboxContentTypeSchema } from "@spine/types";
import { z } from "zod";

export const captureInboxFormSchema = z
  .object({
    content_type: UniversalInboxContentTypeSchema,
    raw_text: z.string(),
    url: z.string(),
    media_ref: z.string(),
  })
  .superRefine((val, ctx) => {
    const rawText = val.raw_text.trim();
    const url = val.url.trim();
    const mediaRef = val.media_ref.trim();

    if (val.content_type === "TEXT" && !rawText) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["raw_text"],
        message: "Enter a note or thought to capture",
      });
    }

    if (val.content_type === "LINK") {
      if (!url) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["url"],
          message: "Enter a valid http(s) URL",
        });
      } else {
        try {
          const parsed = new URL(url);
          if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            ctx.addIssue({
              code: z.ZodIssueCode.custom,
              path: ["url"],
              message: "URL must start with http:// or https://",
            });
          }
        } catch {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["url"],
            message: "Enter a valid http(s) URL",
          });
        }
      }
    }

    if ((val.content_type === "PHOTO" || val.content_type === "VOICE") && !mediaRef && !rawText) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["media_ref"],
        message: `Add a ${val.content_type.toLowerCase()} reference or caption`,
      });
    }
  });

export type CaptureInboxFormValues = z.infer<typeof captureInboxFormSchema>;

export interface TriageTargetOption {
  type: InboxTriageTarget;
  label: string;
  subtitle: string;
}

export const TRIAGE_TARGETS: readonly TriageTargetOption[] = [
  { type: "task", label: "Task", subtitle: "Convert to an actionable task" },
  { type: "note", label: "Knowledge Note", subtitle: "Save to Knowledge Base" },
  { type: "ledger_entry", label: "Finance Entry", subtitle: "Log as an INR transaction" },
  { type: "calendar_event", label: "Calendar Block", subtitle: "Schedule on your calendar" },
  { type: "job_app", label: "Job Lead", subtitle: "Track in Job CRM pipeline" },
];

export interface ModuleCatalogEntry {
  id: string;
  name: string;
  description: string;
  implemented: boolean;
}

export const MODULE_CATALOG: Record<string, ModuleCatalogEntry> = {
  today: {
    id: "today",
    name: "Today & Inbox",
    description: "Daily command center & quick capture",
    implemented: true,
  },
  automations: {
    id: "automations",
    name: "Automations & Alerts",
    description: "Offline rules & blocking action gates",
    implemented: false,
  },
  vault: {
    id: "vault",
    name: "Vault",
    description: "Passwords, TOTP, passkeys & documents",
    implemented: false,
  },
  finance: {
    id: "finance",
    name: "Finance (INR)",
    description: "Double-entry ledger, budgets, cards & EMIs",
    implemented: false,
  },
  tasks: {
    id: "tasks",
    name: "Tasks & Projects",
    description: "Checklists, Kanban, and dependencies",
    implemented: false,
  },
  calendar: {
    id: "calendar",
    name: "Calendar",
    description: "Standalone time-blocking & events",
    implemented: false,
  },
  goals: {
    id: "goals",
    name: "Goals & Milestones",
    description: "Quarterly targets & cross-module progress",
    implemented: false,
  },
  habits: {
    id: "habits",
    name: "Habits & Reset Arcs",
    description: "Daily quests, streaks & heatmaps",
    implemented: false,
  },
  focus: {
    id: "focus",
    name: "Focus & App Blocker",
    description: "Deep-work timer, allowlist & limits",
    implemented: false,
  },
  knowledge: {
    id: "knowledge",
    name: "Knowledge Base & Journal",
    description: "Notes, wiki-links, bookmarks & daily log",
    implemented: false,
  },
  health: {
    id: "health",
    name: "Health & Fitness",
    description: "Workouts, nutrition, hydration & sleep",
    implemented: false,
  },
  jobs: {
    id: "jobs",
    name: "Job Tracker",
    description: "Application pipeline & interview notes",
    implemented: false,
  },
  email: {
    id: "email",
    name: "Email Follow-Ups",
    description: "Reply tracking & outreach reminders",
    implemented: false,
  },
  contacts: {
    id: "contacts",
    name: "Personal CRM",
    description: "People directory & interaction logs",
    implemented: false,
  },
  reviews: {
    id: "reviews",
    name: "Reviews & Analytics",
    description: "Weekly, monthly & yearly scorecards",
    implemented: false,
  },
};
