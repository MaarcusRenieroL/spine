export type DayTimelineKind = "event" | "habit" | "task";

export interface DayTimelineItem {
  id: string;
  kind: DayTimelineKind;
  title: string;
  timeLabel: string;
  /** -1 for all-day, 0..1439 for HH:MM, 1440 for anytime */
  minuteOfDay: number;
  isPast: boolean;
  isNext: boolean;
  completed: boolean;
  route: string;
}

export interface DayTimelineOccurrenceInput {
  id: string;
  title: string;
  isAllDay: boolean;
  startTimeHHMM?: string | null;
}

export interface DayTimelineTaskInput {
  id: string;
  title: string;
  dueTimeHHMM?: string | null;
  completed: boolean;
}

export interface DayTimelineHabitInput {
  id: string;
  title: string;
  cutoffTimeHHMM?: string | null;
  completed: boolean;
}

export interface BuildDayTimelineInput {
  now: Date;
  occurrences: DayTimelineOccurrenceInput[];
  tasks: DayTimelineTaskInput[];
  habits: DayTimelineHabitInput[];
}

const KIND_ORDER: Record<DayTimelineKind, number> = {
  event: 0,
  habit: 1,
  task: 2,
};

const ALL_DAY_MINUTE = -1;
const ANYTIME_MINUTE = 1440;

/** Parses `"HH:MM"` (00:00–23:59) into minutes since midnight, or `null` if invalid. */
export function parseTimeToMinutes(hhmm: string | null | undefined): number | null {
  if (!hhmm) return null;
  const trimmed = hhmm.trim();
  const match = /^(\d{2}):(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/**
 * Merges today's calendar occurrences, timed/today tasks, and timed habits
 * into a chronological day-plan list with `isPast` and `isNext` markers.
 */
export function buildDayTimeline(input: BuildDayTimelineInput): DayTimelineItem[] {
  const nowMinutes = input.now.getHours() * 60 + input.now.getMinutes();
  const raw: Omit<DayTimelineItem, "isPast" | "isNext">[] = [];

  for (const occ of input.occurrences) {
    const mins = occ.isAllDay ? ALL_DAY_MINUTE : parseTimeToMinutes(occ.startTimeHHMM);
    raw.push({
      id: `event:${occ.id}`,
      kind: "event",
      title: occ.title,
      timeLabel:
        mins === null || mins === ALL_DAY_MINUTE ? "All day" : (occ.startTimeHHMM ?? "All day"),
      minuteOfDay: mins ?? ALL_DAY_MINUTE,
      completed: false,
      route: "/modules/calendar",
    });
  }

  for (const habit of input.habits) {
    const mins = parseTimeToMinutes(habit.cutoffTimeHHMM);
    if (mins === null) continue;
    raw.push({
      id: `habit:${habit.id}`,
      kind: "habit",
      title: habit.title,
      timeLabel: habit.cutoffTimeHHMM ?? "Anytime",
      minuteOfDay: mins,
      completed: habit.completed,
      route: `/modules/habits/${habit.id}`,
    });
  }

  for (const task of input.tasks) {
    const mins = parseTimeToMinutes(task.dueTimeHHMM);
    raw.push({
      id: `task:${task.id}`,
      kind: "task",
      title: task.title,
      timeLabel: mins !== null ? (task.dueTimeHHMM ?? "Anytime") : "Anytime",
      minuteOfDay: mins ?? ANYTIME_MINUTE,
      completed: task.completed,
      route: `/modules/tasks/${task.id}`,
    });
  }

  raw.sort((a, b) => {
    if (a.minuteOfDay !== b.minuteOfDay) return a.minuteOfDay - b.minuteOfDay;
    if (KIND_ORDER[a.kind] !== KIND_ORDER[b.kind]) return KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
    return a.title.localeCompare(b.title);
  });

  let markedNext = false;
  return raw.map((item) => {
    const isTimed = item.minuteOfDay >= 0 && item.minuteOfDay < ANYTIME_MINUTE;
    const isPast = isTimed && item.minuteOfDay < nowMinutes && !item.completed;
    let isNext = false;
    if (!markedNext && isTimed && !item.completed && item.minuteOfDay >= nowMinutes) {
      isNext = true;
      markedNext = true;
    }
    return { ...item, isPast, isNext };
  });
}
