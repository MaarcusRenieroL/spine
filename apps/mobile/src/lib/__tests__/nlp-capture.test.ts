import { describe, expect, it } from "vitest";
import { CAPTURE_ROUTE_LABELS, type CaptureRoute, parseCapture } from "../nlp-capture";

// Fixed reference day: Wednesday 2026-12-09.
const TODAY = "2026-12-09";
const TOMORROW = "2026-12-10";
const FRIDAY = "2026-12-11";
const NEXT_MONDAY = "2026-12-14";

function parse(input: string) {
  return parseCapture(input, { todayDateStr: TODAY });
}

describe("nlp-capture parser", () => {
  it("keeps empty input in the inbox instead of dropping it", () => {
    const result = parse("");
    expect(result.route).toBe("inbox");
    expect(result.payload.raw_text).toBe("");
    expect(result.matchedTokens).toEqual([]);
  });

  it("defaults plain text to a task with no schedule", () => {
    const result = parse("buy milk");
    expect(result.route).toBe("task");
    expect(result.payload.title).toBe("buy milk");
    expect(result.payload.due_date).toBeNull();
    expect(result.payload.due_time_hhmm).toBeNull();
    expect(result.payload.raw_text).toBe("buy milk");
  });

  it("routes a date-only capture to a task due that day", () => {
    const result = parse("pay rent tomorrow");
    expect(result.route).toBe("task");
    expect(result.payload.due_date).toBe(TOMORROW);
    expect(result.matchedTokens).toEqual(["tomorrow"]);
  });

  it("parses tomorrow 7am into a task with date and time", () => {
    const result = parse("Review PR tomorrow 7am");
    expect(result.route).toBe("task");
    expect(result.payload.due_date).toBe(TOMORROW);
    expect(result.payload.due_time_hhmm).toBe("07:00");
    expect(result.payload.title).toBe("Review PR");
    expect(result.matchedTokens).toEqual(["tomorrow", "7am"]);
  });

  it("parses a bare weekday as the next occurrence", () => {
    const result = parse("review PR fri");
    expect(result.route).toBe("task");
    expect(result.payload.due_date).toBe(FRIDAY);
    expect(result.matchedTokens).toEqual(["fri"]);
  });

  it("parses next monday to the next Monday with a clean title", () => {
    const result = parse("submit report next monday 9am");
    expect(result.route).toBe("task");
    expect(result.payload.due_date).toBe(NEXT_MONDAY);
    expect(result.payload.due_time_hhmm).toBe("09:00");
    expect(result.payload.title).toBe("submit report");
    expect(result.matchedTokens).toEqual(["next monday", "9am"]);
  });

  it("parses an ISO date", () => {
    const result = parse("ship release 2026-12-09 18:30");
    expect(result.route).toBe("task");
    expect(result.payload.due_date).toBe("2026-12-09");
    expect(result.payload.due_time_hhmm).toBe("18:30");
    expect(result.matchedTokens).toEqual(["2026-12-09", "18:30"]);
  });

  it("carries the full task quick-add contract for multi-token input", () => {
    const result = parse("Review PR tomorrow at 5pm 45m p1 #dev #urgent @Spine daily !block");
    expect(result.route).toBe("task");
    expect(result.payload.title).toBe("Review PR");
    expect(result.payload.priority).toBe("P1");
    expect(result.payload.due_date).toBe(TOMORROW);
    expect(result.payload.due_time_hhmm).toBe("17:00");
    expect(result.payload.estimated_mins).toBe(45);
    expect(result.payload.tags).toEqual(["dev", "urgent"]);
    expect(result.payload.project_name).toBe("Spine");
    expect(result.payload.recurrence_rule).toBe("DAILY");
    expect(result.payload.raw_text).toBe(
      "Review PR tomorrow at 5pm 45m p1 #dev #urgent @Spine daily !block",
    );
  });

  it("routes habit verbs to the habit route and keeps the raw text", () => {
    const result = parse("drink 2L water");
    expect(result.route).toBe("habit");
    expect(result.payload.raw_text).toBe("drink 2L water");
    expect(result.matchedTokens).toEqual(["drink"]);
  });

  it("does not treat a count inside a habit as money", () => {
    const result = parse("read 20 pages");
    expect(result.route).toBe("habit");
    expect(result.payload.title).toBe("read 20 pages");
    expect(result.payload.amount_paise).toBeUndefined();
  });

  it("keeps the schedule on a habit capture", () => {
    const result = parse("gym session fri 6am");
    expect(result.route).toBe("habit");
    expect(result.payload.title).toBe("gym session");
    expect(result.matchedTokens).toEqual(["gym", "fri", "6am"]);
  });

  it("routes rupee amounts to finance as integer paise", () => {
    const result = parse("₹1,200 groceries");
    expect(result.route).toBe("finance");
    expect(result.payload.amount_paise).toBe(120000);
    expect(result.payload.amount_label).toBe("₹1,200");
    expect(result.payload.title).toBe("groceries");
    expect(result.payload.raw_text).toBe("₹1,200 groceries");
  });

  it("routes rs-prefixed amounts to finance", () => {
    const result = parse("rs 200 chai");
    expect(result.route).toBe("finance");
    expect(result.payload.amount_paise).toBe(20000);
    expect(result.payload.title).toBe("chai");
    expect(result.matchedTokens).toEqual(["rs 200"]);
  });

  it("routes a bare number to finance only when it is the whole input", () => {
    const bare = parse("450");
    expect(bare.route).toBe("finance");
    expect(bare.payload.amount_paise).toBe(45000);
    expect(bare.payload.raw_text).toBe("450");

    const embedded = parse("write 3 tests");
    expect(embedded.route).toBe("task");
    expect(embedded.payload.title).toBe("write 3 tests");
  });

  it("routes spending verbs with no amount to finance without a value", () => {
    const result = parse("paid the electricity bill");
    expect(result.route).toBe("finance");
    expect(result.payload.amount_paise).toBeNull();
    expect(result.payload.title).toBe("paid the electricity bill");
  });

  it("routes meeting/call language to the event route with a start", () => {
    const result = parse("call mom tomorrow 7am");
    expect(result.route).toBe("event");
    expect(result.payload.title).toBe("call mom");
    expect(result.payload.start_date).toBe(TOMORROW);
    expect(result.payload.start_time_hhmm).toBe("07:00");
    expect(result.matchedTokens).toEqual(["call", "tomorrow", "7am"]);
  });

  it("routes with-person language to the event route", () => {
    const result = parse("coffee with dr sharma fri 10am");
    expect(result.route).toBe("event");
    expect(result.payload.title).toBe("coffee with dr sharma");
    expect(result.payload.start_date).toBe(FRIDAY);
    expect(result.payload.start_time_hhmm).toBe("10:00");
    expect(result.matchedTokens).toEqual(["with dr sharma", "fri", "10am"]);
  });

  it("routes event cues without a date to events with no start", () => {
    const result = parse("meeting notes");
    expect(result.route).toBe("event");
    expect(result.payload.start_date).toBeNull();
    expect(result.payload.start_time_hhmm).toBeNull();
  });

  it("routes journal cues to the journal route with the body preserved", () => {
    const result = parse("felt tired but shipped the parser today");
    expect(result.route).toBe("journal");
    expect(result.payload.body_md).toBe("felt tired but shipped the parser today");
    expect(result.payload.entry_date).toBe(TODAY);
    expect(result.payload.raw_text).toBe("felt tired but shipped the parser today");
    expect(result.matchedTokens).toEqual(["felt", "today"]);
  });

  it("routes the today-i cue to the journal route", () => {
    const result = parse("today I closed the loop on the vault bug");
    expect(result.route).toBe("journal");
    expect(result.matchedTokens).toEqual(["today I"]);
  });

  it("routes mixed-domain input to the inbox and keeps every matched token", () => {
    const result = parse("gym then groceries");
    expect(result.route).toBe("inbox");
    expect(result.payload.raw_text).toBe("gym then groceries");
    expect(result.matchedTokens).toEqual(["gym", "groceries"]);
  });

  it("never drops the raw text on any route", () => {
    const inputs = [
      "buy milk",
      "drink water",
      "₹1,200 groceries",
      "call mom tomorrow 7am",
      "felt great today",
      "gym then groceries",
      "",
    ];
    for (const input of inputs) {
      expect(parse(input).payload.raw_text).toBe(input.trim());
    }
  });

  it("uses the same reference day for every relative date", () => {
    expect(parse("pay rent tomorrow").payload.due_date).toBe(TOMORROW);
    expect(parse("pay rent in 3 days").payload.due_date).toBe("2026-12-12");
    expect(parseCapture("pay rent tomorrow", { todayDateStr: "2027-01-01" }).payload.due_date).toBe(
      "2027-01-02",
    );
  });

  it("parses INR amounts into exact integer paise without float drift", () => {
    expect(parse("₹19.99 coffee").payload.amount_paise).toBe(1999);
    expect(parse("₹1,250.5 dinner").payload.amount_paise).toBe(125050);
    expect(parse("₹1200 rent").payload.amount_paise).toBe(120000);
  });
});

// Route labels are part of the capture preview contract.
describe("capture route labels", () => {
  it("labels every route", () => {
    const routes: CaptureRoute[] = ["task", "habit", "finance", "event", "journal", "inbox"];
    expect(routes.map((route) => CAPTURE_ROUTE_LABELS[route])).toEqual([
      "Task",
      "Habit",
      "Finance",
      "Event",
      "Journal",
      "Inbox",
    ]);
  });
});
