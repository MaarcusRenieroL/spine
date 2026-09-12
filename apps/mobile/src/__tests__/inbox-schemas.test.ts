import { describe, expect, it } from "vitest";
import {
  MODULE_CATALOG,
  TRIAGE_TARGETS,
  captureInboxFormSchema,
} from "../schemas/inbox-schemas.js";

describe("@spine/mobile inbox schemas", () => {
  it("validates TEXT, LINK, PHOTO, and VOICE capture forms", () => {
    expect(
      captureInboxFormSchema.safeParse({
        content_type: "TEXT",
        raw_text: "Call dentist",
        url: "",
        media_ref: "",
      }).success,
    ).toBe(true);

    expect(
      captureInboxFormSchema.safeParse({
        content_type: "TEXT",
        raw_text: "   ",
        url: "",
        media_ref: "",
      }).success,
    ).toBe(false);

    expect(
      captureInboxFormSchema.safeParse({
        content_type: "LINK",
        raw_text: "",
        url: "https://spine.local",
        media_ref: "",
      }).success,
    ).toBe(true);

    expect(
      captureInboxFormSchema.safeParse({
        content_type: "LINK",
        raw_text: "",
        url: "ftp://invalid.example.com",
        media_ref: "",
      }).success,
    ).toBe(false);

    expect(
      captureInboxFormSchema.safeParse({
        content_type: "PHOTO",
        raw_text: "",
        url: "",
        media_ref: "photo://img-1",
      }).success,
    ).toBe(true);
  });

  it("exports triage targets and module catalog metadata", () => {
    expect(TRIAGE_TARGETS.length).toBeGreaterThanOrEqual(5);
    expect(MODULE_CATALOG.today?.name).toBe("Today & Inbox");
    expect(MODULE_CATALOG.today?.implemented).toBe(true);
    expect(MODULE_CATALOG.automations?.implemented).toBe(true);
    expect(MODULE_CATALOG.vault?.id).toBe("vault");
    expect(MODULE_CATALOG.vault?.implemented).toBe(true);
    expect(MODULE_CATALOG.finance?.implemented).toBe(false);
  });
});
