import type { CalendarEventKind } from "@spine/types";

export interface RoutineTemplateBlock {
  title: string;
  start_time_hhmm: string;
  end_time_hhmm: string;
  kind: CalendarEventKind;
  description_md?: string;
}

export interface DayRoutineTemplate {
  id: string;
  name: string;
  subtitle: string;
  blocks: readonly RoutineTemplateBlock[];
}

export const DAY_ROUTINE_TEMPLATES: readonly DayRoutineTemplate[] = [
  {
    id: "deep-work",
    name: "Deep Work Day",
    subtitle: "2x 90m focus blocks + admin & review",
    blocks: [
      {
        title: "Morning Deep Work Block",
        start_time_hhmm: "09:00",
        end_time_hhmm: "10:30",
        kind: "TIME_BLOCK",
        description_md: "Single high-leverage priority — no notifications.",
      },
      {
        title: "Comms & Admin Triage",
        start_time_hhmm: "11:00",
        end_time_hhmm: "11:45",
        kind: "TIME_BLOCK",
      },
      {
        title: "Afternoon Build Sprint",
        start_time_hhmm: "14:00",
        end_time_hhmm: "15:30",
        kind: "TIME_BLOCK",
      },
      {
        title: "Daily Shutdown & Plan Tomorrow",
        start_time_hhmm: "17:30",
        end_time_hhmm: "18:00",
        kind: "EVENT",
      },
    ],
  },
  {
    id: "maker-schedule",
    name: "Maker Schedule",
    subtitle: "Protected morning creation + afternoon syncs",
    blocks: [
      {
        title: "Uninterrupted Maker Block",
        start_time_hhmm: "08:30",
        end_time_hhmm: "12:00",
        kind: "TIME_BLOCK",
      },
      {
        title: "Meetings & Reviews Window",
        start_time_hhmm: "14:00",
        end_time_hhmm: "16:00",
        kind: "EVENT",
      },
      {
        title: "Wrap-up & Inbox Zero",
        start_time_hhmm: "16:30",
        end_time_hhmm: "17:15",
        kind: "TIME_BLOCK",
      },
    ],
  },
  {
    id: "weekend-reset",
    name: "Weekend Reset",
    subtitle: "Weekly review, finance check & meal prep",
    blocks: [
      {
        title: "Weekly Review & Goal Check-in",
        start_time_hhmm: "09:30",
        end_time_hhmm: "10:30",
        kind: "TIME_BLOCK",
      },
      {
        title: "Finance Triage & Budget Check",
        start_time_hhmm: "11:00",
        end_time_hhmm: "11:30",
        kind: "TIME_BLOCK",
      },
      {
        title: "Groceries & Prep",
        start_time_hhmm: "16:00",
        end_time_hhmm: "17:30",
        kind: "EVENT",
      },
    ],
  },
];
