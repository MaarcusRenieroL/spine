import { describe, expect, it } from "vitest";
import { buildDayTimeline, parseTimeToMinutes } from "../day-timeline";

describe("parseTimeToMinutes", () => {
  it("parses valid HH:MM strings and rejects invalid ones", () => {
    expect(parseTimeToMinutes("00:00")).toBe(0);
    expect(parseTimeToMinutes("09:30")).toBe(570);
    expect(parseTimeToMinutes("23:59")).toBe(1439);
    expect(parseTimeToMinutes("24:00")).toBeNull();
    expect(parseTimeToMinutes("12:60")).toBeNull();
    expect(parseTimeToMinutes("")).toBeNull();
    expect(parseTimeToMinutes(null)).toBeNull();
  });
});

describe("buildDayTimeline", () => {
  it("returns empty array when no items exist", () => {
    expect(
      buildDayTimeline({
        now: new Date(2026, 11, 15, 10, 0),
        occurrences: [],
        tasks: [],
        habits: [],
      }),
    ).toEqual([]);
  });

  it("sorts all-day events first, timed items chronologically, and untimed tasks last", () => {
    const items = buildDayTimeline({
      now: new Date(2026, 11, 15, 10, 0),
      occurrences: [
        { id: "e1", title: "Team Standup", isAllDay: false, startTimeHHMM: "09:30" },
        { id: "e2", title: "Offsite Day", isAllDay: true, startTimeHHMM: null },
      ],
      habits: [
        { id: "h1", title: "Morning Run", cutoffTimeHHMM: "08:00", completed: true },
        { id: "h2", title: "No Cutoff Habit", cutoffTimeHHMM: null, completed: false },
        { id: "h3", title: "Evening Journal", cutoffTimeHHMM: "21:30", completed: false },
      ],
      tasks: [
        { id: "t1", title: "Pay rent", dueTimeHHMM: null, completed: false },
        { id: "t2", title: "Call dentist", dueTimeHHMM: "11:00", completed: false },
        { id: "t3", title: "Review PR", dueTimeHHMM: "10:15", completed: true },
      ],
    });

    expect(items.map((i) => i.title)).toEqual([
      "Offsite Day",
      "Morning Run",
      "Team Standup",
      "Review PR",
      "Call dentist",
      "Evening Journal",
      "Pay rent",
    ]);

    expect(items[0]?.timeLabel).toBe("All day");
    expect(items[6]?.timeLabel).toBe("Anytime");
    // Morning Run was at 08:00 but completed -> not past
    expect(items[1]?.isPast).toBe(false);
    // Team Standup at 09:30 < 10:00 and not completed -> past
    expect(items[2]?.isPast).toBe(true);
    // Review PR at 10:15 is completed -> never marked isNext
    expect(items[3]?.isNext).toBe(false);
    // Call dentist at 11:00 is the first non-completed upcoming timed item -> isNext
    expect(items[4]?.isNext).toBe(true);
    expect(items[5]?.isNext).toBe(false);
  });
});
