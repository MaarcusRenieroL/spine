import type { RecurrenceUnit, TaskPriority, TaskRecurrence } from "@spine/types";
import { addDays, getDayOfWeek, toDateString } from "../habits/date-utils.js";
import { serializeRecurrenceRule } from "../recurrence/index.js";

export interface ParsedTaskQuickAdd {
  title: string;
  priority: TaskPriority;
  due_date: string | null;
  due_time_hhmm: string | null;
  estimated_mins: number | null;
  tags: string[];
  projectName: string | null;
  recurrence_rule: TaskRecurrence;
  is_blocking_task: boolean;
}

const WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

function nextWeekdayDate(todayStr: string, targetDow: number): string {
  const currentDow = getDayOfWeek(todayStr);
  let delta = targetDow - currentDow;
  if (delta <= 0) delta += 7;
  return addDays(todayStr, delta);
}

/**
 * Deterministic Todoist-style NLP quick-add parser (100% offline, zero LLM).
 * Supports:
 * - Priority: `p1`..`p4`
 * - Dates: `today`, `tomorrow`/`tmr`, `in 3d`, `mon`..`sunday`, `YYYY-MM-DD`
 * - Time: `at 5pm`, `at 5:30pm`, `at 17:30`, `5pm`, `18:00`
 * - Duration: `15m`, `30m`, `1h`, `2h`
 * - Tags: `#work`, `#dev`
 * - Project: `@Spine`
 * - Recurrence: `every day` / `daily`, `every weekday` / `weekdays`, `every week` / `weekly`, `every month` / `monthly`
 * - Blocking flag: `!block` / `!blocking`
 */
export function parseTaskQuickAdd(
  rawText: string,
  todayDateStr: string = toDateString(),
): ParsedTaskQuickAdd {
  let working = ` ${rawText.trim()} `;
  let priority: TaskPriority = "P3";
  let due_date: string | null = null;
  let due_time_hhmm: string | null = null;
  let estimated_mins: number | null = null;
  const tags: string[] = [];
  let projectName: string | null = null;
  let recurrence_rule: TaskRecurrence = "NONE";
  let is_blocking_task = false;

  // 1. Recurrence phrases (capture rule, defer default due_date until after explicit dates)
  const customEveryMatch = /\s+every\s+([1-9]\d{0,2})\s+(days?|weeks?|months?|years?)\s+/i.exec(
    working,
  );
  if (customEveryMatch?.[1] && customEveryMatch[2]) {
    const interval = Math.min(365, Math.max(1, Number(customEveryMatch[1])));
    const unitRaw = customEveryMatch[2].toUpperCase();
    const unit = (unitRaw.endsWith("S") ? unitRaw : `${unitRaw}S`) as RecurrenceUnit;
    recurrence_rule = serializeRecurrenceRule({ interval, unit });
    working = working.replace(customEveryMatch[0], " ");
  } else {
    const recRules: Array<{ regex: RegExp; rule: TaskRecurrence }> = [
      { regex: /\s+(?:every\s+day|daily)\s+/i, rule: "DAILY" },
      { regex: /\s+(?:every\s+weekday|weekdays)\s+/i, rule: "WEEKDAYS" },
      { regex: /\s+(?:every\s+week|weekly)\s+/i, rule: "WEEKLY" },
      { regex: /\s+(?:every\s+month|monthly)\s+/i, rule: "MONTHLY" },
      { regex: /\s+(?:every\s+year|yearly)\s+/i, rule: "YEARLY" },
    ];
    for (const r of recRules) {
      if (r.regex.test(working)) {
        recurrence_rule = r.rule;
        working = working.replace(r.regex, " ");
        break;
      }
    }
  }

  // 2. Blocking flag
  if (/\s+!(?:block|blocking)\s+/i.test(working)) {
    is_blocking_task = true;
    working = working.replace(/\s+!(?:block|blocking)\s+/gi, " ");
  }

  // 3. Priority p1..p4
  const prioMatch = working.match(/\s+(p[1-4])\s+/i);
  if (prioMatch?.[1]) {
    priority = prioMatch[1].toUpperCase() as TaskPriority;
    working = working.replace(prioMatch[0], " ");
  }

  // 4. Tags #tag
  working = working.replace(/\s+#([a-zA-Z0-9_-]+)/g, (_, tag: string) => {
    const clean = tag.toLowerCase();
    if (!tags.includes(clean)) tags.push(clean);
    return "";
  });

  // 5. Project @ProjectName
  const projMatch = working.match(/\s+@([a-zA-Z0-9_-]+)/);
  if (projMatch?.[1]) {
    projectName = projMatch[1];
    working = working.replace(projMatch[0], "");
  }

  // 6. Relative date `in Nd`
  const inDaysMatch = working.match(/\s+in\s+(\d+)\s*d(?:ays?)?\s+/i);
  if (inDaysMatch?.[1]) {
    const n = Number.parseInt(inDaysMatch[1], 10);
    due_date = addDays(todayDateStr, n);
    working = working.replace(inDaysMatch[0], " ");
  }

  // 7. Explicit ISO date YYYY-MM-DD
  const isoMatch = working.match(/\s+(\d{4}-\d{2}-\d{2})\s+/);
  if (!due_date && isoMatch?.[1]) {
    due_date = isoMatch[1];
    working = working.replace(isoMatch[0], " ");
  }

  // 8. Named dates: today, tomorrow, tmr, mon..sun
  if (!due_date && /\s+today\s+/i.test(working)) {
    due_date = todayDateStr;
    working = working.replace(/\s+today\s+/i, " ");
  } else if (!due_date && /\s+(?:tomorrow|tmr)\s+/i.test(working)) {
    due_date = addDays(todayDateStr, 1);
    working = working.replace(/\s+(?:tomorrow|tmr)\s+/i, " ");
  } else if (!due_date) {
    const tokens = working.trim().split(/\s+/);
    for (const tok of tokens) {
      const dow = WEEKDAY_MAP[tok.toLowerCase()];
      if (dow !== undefined) {
        due_date = nextWeekdayDate(todayDateStr, dow);
        working = working.replace(new RegExp(`\\s+${tok}\\s+`, "i"), " ");
        break;
      }
    }
  }

  // 9. Time: `at 5pm`, `at 5:30pm`, `at 17:30`, `5pm`, `18:00`
  const ampmMatch = working.match(/\s+(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s+/i);
  if (ampmMatch?.[1] && ampmMatch[3]) {
    let hh = Number.parseInt(ampmMatch[1], 10);
    const mm = Number.parseInt(ampmMatch[2] ?? "0", 10);
    const meridiem = ampmMatch[3].toLowerCase();
    if (meridiem === "pm" && hh < 12) hh += 12;
    if (meridiem === "am" && hh === 12) hh = 0;
    if (hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59) {
      due_time_hhmm = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
    }
    working = working.replace(ampmMatch[0], " ");
  } else {
    const time24Match = working.match(/\s+(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\s+/i);
    if (time24Match?.[1] && time24Match[2]) {
      due_time_hhmm = `${time24Match[1].padStart(2, "0")}:${time24Match[2]}`;
      working = working.replace(time24Match[0], " ");
    }
  }

  // 10. Duration: `30m`, `1h`
  const durMatch = working.match(/\s+(\d+)\s*(m|min|mins|h|hr|hrs)\s+/i);
  if (durMatch?.[1] && durMatch[2]) {
    const n = Number.parseInt(durMatch[1], 10);
    const unit = durMatch[2].toLowerCase();
    estimated_mins = unit.startsWith("h") ? n * 60 : n;
    working = working.replace(durMatch[0], " ");
  }

  if (!due_date && recurrence_rule !== "NONE") {
    due_date = todayDateStr;
  }

  const title = working.replace(/\s+/g, " ").trim() || rawText.trim();

  return {
    title,
    priority,
    due_date,
    due_time_hhmm,
    estimated_mins,
    tags,
    projectName,
    recurrence_rule,
    is_blocking_task,
  };
}
