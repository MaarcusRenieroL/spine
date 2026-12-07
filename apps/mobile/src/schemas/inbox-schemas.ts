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
  { type: "bookmark", label: "Reading Queue", subtitle: "Save link or snippet to Bookmarks" },
  { type: "ledger_entry", label: "Finance Entry", subtitle: "Log as an INR transaction" },
  { type: "calendar_event", label: "Calendar Block", subtitle: "Schedule on your calendar" },
  { type: "job_app", label: "Job Lead", subtitle: "Track in Job CRM pipeline" },
];

export { MODULE_CATALOG, type ModuleCatalogEntry } from "../lib/modules";
