import type { CalendarEventPayload, CalendarRecurrenceRule } from "@spine/types";
import type { LocalEntityRecord } from "../sqlite/registry.js";

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

function unescapeIcsText(value: string): string {
  return value
    .replace(/\\n/gi, "\n")
    .replace(/\\;/g, ";")
    .replace(/\\,/g, ",")
    .replace(/\\\\/g, "\\");
}

function formatIcsDate(dateStr: string): string {
  return dateStr.replace(/-/g, "");
}

function formatIcsDateTime(dateStr: string, hhmm: string): string {
  return `${formatIcsDate(dateStr)}T${hhmm.replace(/:/g, "")}00`;
}

function addOneDay(dateStr: string): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}

function toRrule(rule: CalendarRecurrenceRule): string | null {
  switch (rule) {
    case "DAILY":
      return "FREQ=DAILY";
    case "WEEKDAYS":
      return "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR";
    case "WEEKLY":
      return "FREQ=WEEKLY";
    case "MONTHLY":
      return "FREQ=MONTHLY";
    case "YEARLY":
      return "FREQ=YEARLY";
    default:
      return null;
  }
}

function fromRrule(raw: string): CalendarRecurrenceRule {
  const upper = raw.toUpperCase();
  if (upper.includes("BYDAY=MO,TU,WE,TH,FR")) return "WEEKDAYS";
  if (upper.includes("FREQ=DAILY")) return "DAILY";
  if (upper.includes("FREQ=WEEKLY")) return "WEEKLY";
  if (upper.includes("FREQ=MONTHLY")) return "MONTHLY";
  if (upper.includes("FREQ=YEARLY")) return "YEARLY";
  return "NONE";
}

function parseIcsDateValue(raw: string): { date: string; hhmm: string | null } | null {
  const cleaned = raw.trim();
  const dateOnly = cleaned.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (dateOnly) {
    return { date: `${dateOnly[1]}-${dateOnly[2]}-${dateOnly[3]}`, hhmm: null };
  }
  const dateTime = cleaned.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})/);
  if (dateTime) {
    return {
      date: `${dateTime[1]}-${dateTime[2]}-${dateTime[3]}`,
      hhmm: `${dateTime[4]}:${dateTime[5]}`,
    };
  }
  return null;
}

export function exportEventsToIcs(records: readonly LocalEntityRecord[]): string {
  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Spine Personal OS//Calendar//EN",
    "CALSCALE:GREGORIAN",
  ];

  for (const record of records) {
    const p = record.payload as unknown as CalendarEventPayload;
    if (p.is_cancelled) continue;
    const uid = p.ics_uid ?? `${record.id}@spine.local`;
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${uid}`);
    lines.push(`SUMMARY:${escapeIcsText(p.title)}`);
    if (p.description_md) {
      lines.push(`DESCRIPTION:${escapeIcsText(p.description_md)}`);
    }
    if (p.location) {
      lines.push(`LOCATION:${escapeIcsText(p.location)}`);
    }
    if (p.is_all_day || !p.start_time_hhmm) {
      lines.push(`DTSTART;VALUE=DATE:${formatIcsDate(p.start_date)}`);
      lines.push(`DTEND;VALUE=DATE:${formatIcsDate(addOneDay(p.end_date))}`);
    } else {
      lines.push(`DTSTART:${formatIcsDateTime(p.start_date, p.start_time_hhmm)}`);
      const endHhmm = p.end_time_hhmm ?? p.start_time_hhmm;
      lines.push(`DTEND:${formatIcsDateTime(p.end_date, endHhmm)}`);
    }
    const rrule = toRrule(p.recurrence_rule);
    if (rrule) {
      lines.push(`RRULE:${rrule}`);
    }
    lines.push("END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}

export function exportEventToIcs(record: LocalEntityRecord): string {
  return exportEventsToIcs([record]);
}

export interface ParsedIcsEvent {
  title: string;
  description_md: string | null;
  location: string | null;
  start_date: string;
  end_date: string;
  start_time_hhmm: string | null;
  end_time_hhmm: string | null;
  is_all_day: boolean;
  recurrence_rule: CalendarRecurrenceRule;
  ics_uid: string | null;
}

export function parseIcsEvents(icsText: string): ParsedIcsEvent[] {
  // Unfold RFC 5545 folded lines (CRLF/LF + space/tab)
  const unfolded = icsText.replace(/\r?\n[ \t]/g, "");
  const lines = unfolded.split(/\r?\n/);

  const events: ParsedIcsEvent[] = [];
  let current:
    | (Partial<ParsedIcsEvent> & {
        rawDtStart?: string;
        rawDtEnd?: string;
        dtStartIsDate?: boolean;
      })
    | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === "BEGIN:VEVENT") {
      current = { recurrence_rule: "NONE", is_all_day: false };
      continue;
    }
    if (trimmed === "END:VEVENT") {
      if (current?.title && current.rawDtStart) {
        const startParsed = parseIcsDateValue(current.rawDtStart);
        if (startParsed) {
          const endParsed = current.rawDtEnd ? parseIcsDateValue(current.rawDtEnd) : null;
          const isAllDay = Boolean(current.dtStartIsDate || !startParsed.hhmm);
          let endDate = endParsed?.date ?? startParsed.date;
          if (isAllDay && endParsed && endParsed.date > startParsed.date) {
            const [y, m, d] = endParsed.date.split("-").map(Number);
            const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
            dt.setUTCDate(dt.getUTCDate() - 1);
            const adjusted = dt.toISOString().slice(0, 10);
            endDate = adjusted >= startParsed.date ? adjusted : startParsed.date;
          }
          events.push({
            title: current.title,
            description_md: current.description_md ?? null,
            location: current.location ?? null,
            start_date: startParsed.date,
            end_date: endDate,
            start_time_hhmm: isAllDay ? null : startParsed.hhmm,
            end_time_hhmm: isAllDay ? null : (endParsed?.hhmm ?? startParsed.hhmm),
            is_all_day: isAllDay,
            recurrence_rule: current.recurrence_rule ?? "NONE",
            ics_uid: current.ics_uid ?? null,
          });
        }
      }
      current = null;
      continue;
    }
    if (!current) continue;

    const colonIdx = trimmed.indexOf(":");
    if (colonIdx === -1) continue;
    const keyPart = trimmed.slice(0, colonIdx).toUpperCase();
    const valPart = trimmed.slice(colonIdx + 1);
    const propName = keyPart.split(";")[0] ?? keyPart;

    switch (propName) {
      case "SUMMARY":
        current.title = unescapeIcsText(valPart);
        break;
      case "DESCRIPTION":
        current.description_md = unescapeIcsText(valPart);
        break;
      case "LOCATION":
        current.location = unescapeIcsText(valPart);
        break;
      case "UID":
        current.ics_uid = valPart.trim();
        break;
      case "DTSTART":
        current.rawDtStart = valPart.trim();
        current.dtStartIsDate = keyPart.includes("VALUE=DATE");
        break;
      case "DTEND":
        current.rawDtEnd = valPart.trim();
        break;
      case "RRULE":
        current.recurrence_rule = fromRrule(valPart);
        break;
    }
  }

  return events;
}
