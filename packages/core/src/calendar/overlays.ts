import type { CreditCardPayload, HabitPayload, LoanEmiPayload, TaskPayload } from "@spine/types";
import { addDays, getDayOfWeek, toDateString } from "../habits/date-utils.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";

export type CalendarOverlayKind = "TASK_DUE" | "HABIT" | "CC_DUE" | "LOAN_EMI";

export interface CalendarOverlayItem {
  id: string;
  date: string;
  time_hhmm: string | null;
  title: string;
  subtitle: string;
  kind: CalendarOverlayKind;
  entityId: string;
}

export interface CalendarOverlayToggle {
  tasks: boolean;
  habits: boolean;
  finance: boolean;
}

function buildDateRange(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  let cursor = startDate;
  for (let i = 0; i < 62 && cursor <= endDate; i++) {
    dates.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return dates;
}

function dateWithDayOfMonth(monthPrefix: string, day: number): string {
  const [y, m] = monthPrefix.split("-").map(Number);
  const maxDay = new Date(Date.UTC(y ?? 2026, m ?? 1, 0)).getUTCDate();
  const clamped = Math.max(1, Math.min(day, maxDay));
  return `${monthPrefix}-${String(clamped).padStart(2, "0")}`;
}

export function buildCalendarOverlays(params: {
  startDate: string;
  endDate: string;
  tasks?: readonly LocalEntityRecord[];
  habits?: readonly LocalEntityRecord[];
  creditCards?: readonly LocalEntityRecord[];
  loans?: readonly LocalEntityRecord[];
  accountNamesById?: ReadonlyMap<string, string>;
  enabled: CalendarOverlayToggle;
}): CalendarOverlayItem[] {
  const items: CalendarOverlayItem[] = [];
  const { startDate, endDate, enabled } = params;

  if (enabled.tasks && params.tasks) {
    for (const rec of params.tasks) {
      const p = rec.payload as unknown as TaskPayload;
      if (p.status === "DONE" || p.status === "CANCELLED") continue;
      const date = p.scheduled_date ?? p.due_date;
      if (!date || date < startDate || date > endDate) continue;
      items.push({
        id: `overlay-task-${rec.id}`,
        date,
        time_hhmm: p.due_time_hhmm ?? null,
        title: p.title,
        subtitle: `Task · ${p.priority}${p.is_blocking_task ? " · Blocking" : ""}`,
        kind: "TASK_DUE",
        entityId: rec.id,
      });
    }
  }

  if (enabled.habits && params.habits) {
    const dates = buildDateRange(startDate, endDate);
    for (const rec of params.habits) {
      const p = rec.payload as unknown as HabitPayload;
      if (p.is_archived || !p.cutoff_time_hhmm) continue;
      for (const date of dates) {
        if (p.frequency_type === "WEEKDAYS") {
          const dow = getDayOfWeek(date);
          if (dow === 0 || dow === 6) continue;
        }
        items.push({
          id: `overlay-habit-${rec.id}-${date}`,
          date,
          time_hhmm: p.cutoff_time_hhmm,
          title: p.title,
          subtitle: `Habit cutoff · ${p.cutoff_time_hhmm}`,
          kind: "HABIT",
          entityId: rec.id,
        });
      }
    }
  }

  if (enabled.finance) {
    const monthPrefixes = new Set<string>();
    let cur = startDate;
    for (let i = 0; i < 62 && cur <= endDate; i++) {
      monthPrefixes.add(cur.slice(0, 7));
      cur = addDays(cur, 1);
    }

    if (params.creditCards) {
      for (const rec of params.creditCards) {
        const p = rec.payload as unknown as CreditCardPayload;
        const cardLabel = params.accountNamesById?.get(p.account_id) ?? "Credit Card";
        for (const ym of monthPrefixes) {
          const date = dateWithDayOfMonth(ym, p.payment_due_day);
          if (date >= startDate && date <= endDate) {
            items.push({
              id: `overlay-cc-${rec.id}-${date}`,
              date,
              time_hhmm: "09:00",
              title: `${cardLabel} Bill Due`,
              subtitle: "Credit Card payment due",
              kind: "CC_DUE",
              entityId: rec.id,
            });
          }
        }
      }
    }

    if (params.loans) {
      for (const rec of params.loans) {
        const p = rec.payload as unknown as LoanEmiPayload;
        if (p.remaining_tenure_months <= 0) continue;
        const loanLabel = params.accountNamesById?.get(p.account_id) ?? "Loan";
        const date = toDateString(p.next_due_at_ms);
        if (date >= startDate && date <= endDate) {
          items.push({
            id: `overlay-loan-${rec.id}-${date}`,
            date,
            time_hhmm: "09:00",
            title: `${loanLabel} EMI Due`,
            subtitle: "Loan / EMI",
            kind: "LOAN_EMI",
            entityId: rec.id,
          });
        }
      }
    }
  }

  return items.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return (a.time_hhmm ?? "99:99").localeCompare(b.time_hhmm ?? "99:99");
  });
}
