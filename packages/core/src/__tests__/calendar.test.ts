import {
  CalendarService,
  DAY_ROUTINE_TEMPLATES,
  HabitService,
  LocalDatabase,
  TaskService,
  buildCalendarOverlays,
  evaluateCalendarBlockingAlerts,
  exportEventsToIcs,
  initLocalDatabase,
  parseIcsEvents,
  seedMockCalendarData,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("calendar engine", () => {
  let executor: NodeSqliteExecutor;
  let db: LocalDatabase;
  let calendar: CalendarService;

  beforeEach(async () => {
    executor = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(executor);
    db = new LocalDatabase(executor);
    calendar = new CalendarService(db);
  });

  afterEach(async () => {
    await executor.close();
  });

  it("creates events and expands recurring occurrences across a date range", async () => {
    await calendar.createEvent({
      title: "Standup",
      start_date: "2026-12-07",
      start_time_hhmm: "09:30",
      end_time_hhmm: "09:45",
      recurrence_rule: "WEEKDAYS",
    });
    await calendar.createEvent({
      title: "Weekend Run",
      start_date: "2026-12-12",
      is_all_day: true,
    });

    const occs = await calendar.listOccurrences("2026-12-07", "2026-12-13");
    const standups = occs.filter((o) => o.payload.title === "Standup");
    expect(standups).toHaveLength(5);
    expect(
      occs.some((o) => o.payload.title === "Weekend Run" && o.occurrenceDate === "2026-12-12"),
    ).toBe(true);
  });

  it("roundtrips events through RFC 5545 .ics export and import", async () => {
    await calendar.createEvent({
      title: "Design Review",
      description_md: "Check mobile layouts",
      location: "Studio",
      start_date: "2026-12-10",
      start_time_hhmm: "14:00",
      end_time_hhmm: "15:00",
      recurrence_rule: "WEEKLY",
    });
    await calendar.createEvent({
      title: "Offsite Day",
      start_date: "2026-12-11",
      is_all_day: true,
    });

    const all = await calendar.listAllEvents();
    const ics = exportEventsToIcs(all);
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toContain("RRULE:FREQ=WEEKLY");

    const parsed = parseIcsEvents(ics);
    expect(parsed).toHaveLength(2);
    const design = parsed.find((e) => e.title === "Design Review");
    const offsite = parsed.find((e) => e.title === "Offsite Day");
    expect(design?.start_time_hhmm).toBe("14:00");
    expect(design?.recurrence_rule).toBe("WEEKLY");
    expect(offsite?.is_all_day).toBe(true);
    expect(offsite?.start_date).toBe("2026-12-11");
  });

  it("creates task time blocks, applies routine templates, and builds overlays", async () => {
    const tasks = new TaskService(db);
    const habits = new HabitService(db);
    const task = await tasks.createTask({
      title: "Write tests",
      due_date: "2026-12-08",
      priority: "P1",
    });
    await habits.createHabit({ title: "Read 20m", cutoff_time_hhmm: "21:30" });

    await calendar.createTimeBlockForTask({
      taskId: task.id,
      taskTitle: "Write tests",
      date: "2026-12-08",
      startTimeHhmm: "10:00",
      endTimeHhmm: "11:00",
    });

    const tpl = DAY_ROUTINE_TEMPLATES[0]!;
    const applied = await calendar.applyRoutineTemplate(tpl.id, "2026-12-09");
    expect(applied.length).toBe(tpl.blocks.length);

    const overlays = buildCalendarOverlays({
      startDate: "2026-12-08",
      endDate: "2026-12-08",
      tasks: await tasks.listTasks(),
      habits: await habits.listHabits(),
      enabled: { tasks: true, habits: true, finance: false },
    });
    expect(overlays.some((o) => o.kind === "TASK_DUE" && o.title === "Write tests")).toBe(true);
    expect(overlays.some((o) => o.kind === "HABIT" && o.title === "Read 20m")).toBe(true);
  });

  it("fires blocking alerts for upcoming events with blocking reminders and seeds sample data", async () => {
    const now = new Date(2026, 11, 8, 9, 50, 0, 0).getTime();
    await calendar.createEvent(
      {
        title: "Doctor Appointment",
        start_date: "2026-12-08",
        start_time_hhmm: "10:00",
        end_time_hhmm: "10:30",
        reminder_mins_before: 15,
        is_blocking_reminder: true,
      },
      { nowMs: now },
    );

    const evalRes = await evaluateCalendarBlockingAlerts(db, { nowMs: now });
    expect(evalRes.createdAlertIds).toHaveLength(1);

    const seeded = await seedMockCalendarData(db, { nowMs: now });
    expect(seeded.createdCount).toBe(0);
  });
});
