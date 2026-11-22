import { addDays, toDateString } from "../habits/date-utils.js";
import type { LocalDatabase } from "../sqlite/local-store.js";
import { CalendarService } from "./calendar-service.js";

export async function seedMockCalendarData(
  db: LocalDatabase,
  options: { nowMs?: number } = {},
): Promise<{ createdCount: number }> {
  const nowMs = options.nowMs ?? Date.now();
  const today = toDateString(nowMs);
  const tomorrow = addDays(today, 1);

  const service = new CalendarService(db);
  const existing = await service.listAllEvents();
  if (existing.length > 0) {
    return { createdCount: 0 };
  }

  await service.createEvent(
    {
      title: "Morning Deep Work",
      description_md: "Focus on Spine `SPINE-0.5.x` build & code review.",
      start_date: today,
      end_date: today,
      start_time_hhmm: "09:00",
      end_time_hhmm: "10:30",
      kind: "TIME_BLOCK",
      recurrence_rule: "WEEKDAYS",
    },
    { nowMs },
  );

  await service.createEvent(
    {
      title: "Sync & Planning Check-in",
      location: "Desk / Home Office",
      start_date: today,
      end_date: today,
      start_time_hhmm: "16:00",
      end_time_hhmm: "16:30",
      kind: "EVENT",
      reminder_mins_before: 15,
    },
    { nowMs },
  );

  await service.createEvent(
    {
      title: "Weekly Finance & Budget Review",
      start_date: tomorrow,
      end_date: tomorrow,
      start_time_hhmm: "11:00",
      end_time_hhmm: "11:45",
      kind: "TIME_BLOCK",
      recurrence_rule: "WEEKLY",
    },
    { nowMs },
  );

  return { createdCount: 3 };
}
