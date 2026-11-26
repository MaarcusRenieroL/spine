import { addDays, getDayOfWeek, parseTaskQuickAdd, toDateString } from "@spine/core";

/**
 * Smart capture for the Today quick-capture box.
 *
 * Deterministic, 100% offline, zero LLM. It generalises the Tasks NLP quick-add
 * (`parseTaskQuickAdd` in @spine/core) beyond tasks into a routing decision:
 * the same date/time/priority vocabulary decides whether a captured thought
 * belongs to Tasks, Habits, Finance, the Calendar, the Journal, or the Inbox.
 *
 * Rules that keep it trustworthy:
 * - the raw text is always preserved in `payload.raw_text` so the parse can be
 *   corrected downstream — input is never silently dropped or rewritten;
 * - when cues from more than one domain match, the input is routed to the
 *   Inbox instead of guessed at.
 */

export type CaptureRoute = "task" | "habit" | "finance" | "event" | "journal" | "inbox";

export const CAPTURE_ROUTE_LABELS: Record<CaptureRoute, string> = {
  task: "Task",
  habit: "Habit",
  finance: "Finance",
  event: "Event",
  journal: "Journal",
  inbox: "Inbox",
};

export interface CaptureParseResult {
  route: CaptureRoute;
  payload: Record<string, unknown>;
  /** Tokens the parser keyed on, in input order, e.g. ["call", "tomorrow", "7am"]. */
  matchedTokens: string[];
}

export interface ParseCaptureOptions {
  /** Reference day for relative dates ("tomorrow", "fri"). Defaults to today. */
  todayDateStr?: string;
}

type TokenKind = "journal" | "event" | "habit" | "finance" | "money" | "date" | "time" | "amount";

interface TokenMatch {
  token: string;
  start: number;
  end: number;
  kind: TokenKind;
}

const WEEKDAY_TO_DOW: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

const WEEKDAY_TOKEN = Object.keys(WEEKDAY_TO_DOW).join("|");

/** Domain cues. The first matching family wins; two families means "uncertain". */
const CUE_PATTERNS: Array<{ kind: "journal" | "event" | "habit" | "finance"; pattern: RegExp }> = [
  // Journal: first-person reflection language.
  { kind: "journal", pattern: /\bfelt\b/i },
  { kind: "journal", pattern: /\bfeeling\b/i },
  { kind: "journal", pattern: /\btoday\s+i\b/i },
  { kind: "journal", pattern: /\bjournal\b/i },
  { kind: "journal", pattern: /\bdiary\b/i },
  { kind: "journal", pattern: /\bgrateful\b/i },
  { kind: "journal", pattern: /\bmood\b/i },
  { kind: "journal", pattern: /\breflect(?:ed|ing|ion)?\b/i },
  // Event: scheduled-with-people language. "with <person>" only matches a
  // plausible person (optionally with a title) — not filler like "with it".
  {
    kind: "event",
    pattern:
      /\bwith\s+@?(?:(?:dr|mr|mrs|ms)\s+)?(?!it\b|them\b|that\b|this\b|these\b|those\b|the\b|my\b|your\b|a\b|an\b|you\b|me\b|him\b|her\b|us\b|work\b)[a-z][a-z'-]*/i,
  },
  { kind: "event", pattern: /\bmeeting\b/i },
  { kind: "event", pattern: /\bcall\b/i },
  { kind: "event", pattern: /\bstand-?up\b/i },
  { kind: "event", pattern: /\bappointment\b/i },
  { kind: "event", pattern: /\b1:1\b/i },
  { kind: "event", pattern: /\bone-on-one\b/i },
  { kind: "event", pattern: /\binterview\b/i },
  // Habit: recurring-behaviour verbs (the tasks quick-add has no notion of these).
  { kind: "habit", pattern: /\bdrink\b/i },
  { kind: "habit", pattern: /\bmeditat(?:e|ion)\b/i },
  { kind: "habit", pattern: /\bstretch\b/i },
  { kind: "habit", pattern: /\bexercise\b/i },
  { kind: "habit", pattern: /\bworkout\b/i },
  { kind: "habit", pattern: /\bgym\b/i },
  { kind: "habit", pattern: /\bwalk\b/i },
  { kind: "habit", pattern: /\brun\b/i },
  { kind: "habit", pattern: /\bread\b/i },
  { kind: "habit", pattern: /\bstudy\b/i },
  { kind: "habit", pattern: /\bpractice\b/i },
  { kind: "habit", pattern: /\bfloss\b/i },
  { kind: "habit", pattern: /\bpray\b/i },
  { kind: "habit", pattern: /\bwake\s+up\b/i },
  // Finance: explicit money-context words. Verbs like "buy" or "rent" are left
  // out — "buy milk" and "pay rent tomorrow" are tasks, not ledger entries.
  { kind: "finance", pattern: /\bspent\b/i },
  { kind: "finance", pattern: /\bpaid\b/i },
  { kind: "finance", pattern: /\bpayout\b/i },
  { kind: "finance", pattern: /\bbought\b/i },
  { kind: "finance", pattern: /\bbill\b/i },
  { kind: "finance", pattern: /\bemi\b/i },
  { kind: "finance", pattern: /\bgroceries\b/i },
  { kind: "finance", pattern: /\bsubscription\b/i },
  { kind: "finance", pattern: /\brefund\b/i },
  { kind: "finance", pattern: /\bsalary\b/i },
  { kind: "finance", pattern: /\bexpense\b/i },
  { kind: "finance", pattern: /\binvested\b/i },
];

/** Currency-marked amounts (₹ / rs / inr / rupees). */
const CURRENCY_AMOUNT_PATTERNS: RegExp[] = [
  /\u20B9\s*\d[\d,]*(?:\.\d+)?/,
  /\b(?:rs\.?|inr|rupees)\s*\d[\d,]*(?:\.\d+)?/i,
];

/** A bare number is only treated as money when it is the whole input. */
const PURE_NUMBER_PATTERN = /^\d+(?:[.,]\d+)?$/;

function tokenFrom(match: RegExpMatchArray, kind: TokenKind): TokenMatch {
  return {
    token: match[0].trim(),
    start: match.index ?? 0,
    end: (match.index ?? 0) + match[0].length,
    kind,
  };
}

/** Same rule as the Tasks quick-add: the next occurrence, or a week later. */
function nextWeekday(today: string, weekday: string): string {
  const target = WEEKDAY_TO_DOW[weekday.toLowerCase()];
  if (target === undefined) return today;
  let delta = target - getDayOfWeek(today);
  if (delta <= 0) delta += 7;
  return addDays(today, delta);
}

function toHhmm(hour: number, minute: number): string | null {
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

interface ScheduleScan {
  dateStr: string | null;
  timeHhmm: string | null;
  tokens: TokenMatch[];
}

/**
 * Date/time grammar, mirroring the Tasks quick-add vocabulary: today, tomorrow,
 * in Nd, `next <weekday>`, bare weekdays, YYYY-MM-DD, and 12h/24h times.
 */
function scanSchedule(raw: string, today: string): ScheduleScan {
  const tokens: TokenMatch[] = [];
  let dateStr: string | null = null;
  let timeHhmm: string | null = null;

  const iso = raw.match(/\b(\d{4}-\d{2}-\d{2})\b/);
  if (iso?.[1]) {
    dateStr = iso[1];
    tokens.push(tokenFrom(iso, "date"));
  }

  const inDays = raw.match(/\bin\s+(\d+)\s*d(?:ays?)?\b/i);
  if (!dateStr && inDays?.[1]) {
    dateStr = addDays(today, Number.parseInt(inDays[1], 10));
    tokens.push(tokenFrom(inDays, "date"));
  }

  const todayMatch = raw.match(/\btoday\b/i);
  if (!dateStr && todayMatch) {
    dateStr = today;
    tokens.push(tokenFrom(todayMatch, "date"));
  }

  const tomorrowMatch = raw.match(/\b(?:tomorrow|tmr)\b/i);
  if (!dateStr && tomorrowMatch) {
    dateStr = addDays(today, 1);
    tokens.push(tokenFrom(tomorrowMatch, "date"));
  }

  // "next monday" resolves to the next Monday, the same as a bare "monday".
  const nextWeekdayMatch = raw.match(new RegExp(`\\bnext\\s+(${WEEKDAY_TOKEN})\\b`, "i"));
  if (!dateStr && nextWeekdayMatch?.[1]) {
    dateStr = nextWeekday(today, nextWeekdayMatch[1]);
    tokens.push(tokenFrom(nextWeekdayMatch, "date"));
  }

  const weekdayMatch = raw.match(new RegExp(`\\b(${WEEKDAY_TOKEN})\\b`, "i"));
  if (!dateStr && weekdayMatch?.[1]) {
    dateStr = nextWeekday(today, weekdayMatch[1]);
    tokens.push(tokenFrom(weekdayMatch, "date"));
  }

  const ampm = raw.match(/\b(?:at\s+)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (ampm?.[1] && ampm[3]) {
    let hour = Number.parseInt(ampm[1], 10);
    const minute = Number.parseInt(ampm[2] ?? "0", 10);
    if (ampm[3].toLowerCase() === "pm" && hour < 12) hour += 12;
    if (ampm[3].toLowerCase() === "am" && hour === 12) hour = 0;
    timeHhmm = toHhmm(hour, minute);
    tokens.push({ ...tokenFrom(ampm, "time"), token: match0TimeText(ampm) });
  } else {
    const h24 = raw.match(/\b(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)\b/);
    if (h24?.[1] && h24[2]) {
      timeHhmm = toHhmm(Number.parseInt(h24[1], 10), Number.parseInt(h24[2], 10));
      tokens.push({ ...tokenFrom(h24, "time"), token: match0TimeText(h24) });
    }
  }

  return { dateStr, timeHhmm, tokens };
}

/** "at 5pm" is one token as written, but the chip shows the time without "at". */
function match0TimeText(match: RegExpMatchArray): string {
  return match[0].trim().replace(/^at\s+/i, "");
}

/**
 * Greedy overlap resolution: longer matches win, and routing cues beat
 * schedule/amount tokens ("today i" beats the "today" date).
 */
function resolveOverlaps(matches: TokenMatch[]): TokenMatch[] {
  const priority: Record<TokenKind, number> = {
    journal: 0,
    event: 1,
    habit: 2,
    finance: 3,
    money: 4,
    date: 5,
    time: 6,
    amount: 7,
  };
  const sorted = [...matches].sort(
    (a, b) => a.start - b.start || b.end - a.end || priority[a.kind] - priority[b.kind],
  );
  const accepted: TokenMatch[] = [];
  let cursor = -1;
  for (const match of sorted) {
    if (match.start < cursor) continue;
    accepted.push(match);
    cursor = match.end;
  }
  return accepted;
}

function stripSpans(raw: string, matches: TokenMatch[]): string {
  let out = raw;
  for (const match of [...matches].sort((a, b) => b.start - a.start)) {
    out = `${out.slice(0, match.start)}${out.slice(match.end)}`;
  }
  return out.replace(/\s+/g, " ").trim();
}

function stripScheduleSpans(raw: string, matches: TokenMatch[]): string {
  return stripSpans(
    raw,
    matches.filter(
      (m) => m.kind === "date" || m.kind === "time" || m.kind === "money" || m.kind === "amount",
    ),
  );
}

function toPaise(amountText: string): number {
  const cleaned = amountText
    .replace(/[₹,\s]/g, "")
    .replace(/^rs\.?/i, "")
    .trim();
  if (!cleaned || !/^\d+(\.\d*)?$/.test(cleaned)) return 0;
  const [wholePart = "0", fracPart = ""] = cleaned.split(".");
  const whole = Number.parseInt(wholePart, 10);
  if (!Number.isSafeInteger(whole)) return 0;
  const paise = Number.parseInt(`${fracPart}00`.slice(0, 2), 10);
  return whole * 100 + paise;
}

/** Collapses "next monday" to "monday" so the Tasks parser keeps a clean title. */
function normalizeForTaskParse(raw: string): string {
  return raw.replace(new RegExp(`\\bnext\\s+(${WEEKDAY_TOKEN})\\b`, "gi"), "$1");
}

/**
 * Parse a quick-capture string into a route, a payload, and the tokens that
 * drove the decision. Pure: same input plus the same reference day always
 * produces the same result.
 */
export function parseCapture(input: string, options: ParseCaptureOptions = {}): CaptureParseResult {
  const today = options.todayDateStr ?? toDateString();
  const raw = input.trim();

  // Nothing was typed: keep it as-is and let the inbox own the empty capture.
  if (!raw) {
    return { route: "inbox", payload: { raw_text: raw }, matchedTokens: [] };
  }

  const matches: TokenMatch[] = [];

  for (const { kind, pattern } of CUE_PATTERNS) {
    const match = raw.match(pattern);
    if (match) matches.push(tokenFrom(match, kind));
  }

  const hasFinanceWord = matches.some((m) => m.kind === "finance");

  // Currency-marked amounts ("₹1,200", "rs 200") always read as money.
  let moneyToken: TokenMatch | null = null;
  for (const pattern of CURRENCY_AMOUNT_PATTERNS) {
    const match = raw.match(pattern);
    if (match) {
      moneyToken = tokenFrom(match, "money");
      matches.push(moneyToken);
      break;
    }
  }

  const schedule = scanSchedule(raw, today);
  matches.push(...schedule.tokens);

  // A bare number becomes an amount only when money is already the subject
  // (a finance word matched) or when the whole input is just a number.
  if (!moneyToken && (hasFinanceWord || PURE_NUMBER_PATTERN.test(raw))) {
    const match = raw.match(/\b\d+(?:\.\d+)?\b/);
    if (match) {
      const bare = tokenFrom(match, "amount");
      matches.push(bare);
      moneyToken = bare;
    }
  }

  const accepted = resolveOverlaps(matches);
  const matchedTokens = accepted.map((m) => m.token);

  const cueDomains = new Set<"journal" | "event" | "habit">();
  for (const match of accepted) {
    if (match.kind === "journal" || match.kind === "event" || match.kind === "habit") {
      cueDomains.add(match.kind);
    }
  }
  const hasFinanceSignal = accepted.some(
    (m) => m.kind === "finance" || m.kind === "money" || m.kind === "amount",
  );

  // Two domains is uncertainty: route to the inbox, keep the raw text.
  if (cueDomains.size > 1 || (cueDomains.size === 1 && hasFinanceSignal)) {
    return { route: "inbox", payload: { raw_text: raw }, matchedTokens };
  }

  if (cueDomains.size === 1) {
    const route = [...cueDomains][0]!;
    if (route === "journal") {
      return {
        route,
        payload: { raw_text: raw, body_md: raw, entry_date: today },
        matchedTokens,
      };
    }
    if (route === "event") {
      return {
        route,
        payload: {
          raw_text: raw,
          title: stripScheduleSpans(raw, accepted) || raw,
          start_date: schedule.dateStr,
          start_time_hhmm: schedule.timeHhmm,
        },
        matchedTokens,
      };
    }
    return {
      route,
      payload: { raw_text: raw, title: stripScheduleSpans(raw, accepted) || raw },
      matchedTokens,
    };
  }

  if (hasFinanceSignal) {
    const amount = accepted.find((m) => m.kind === "money" || m.kind === "amount");
    return {
      route: "finance",
      payload: {
        raw_text: raw,
        title: stripScheduleSpans(raw, accepted) || raw,
        amount_paise: amount ? toPaise(amount.token) : null,
        amount_label: amount?.token ?? null,
      },
      matchedTokens,
    };
  }

  // Default route: a task, parsed with the same quick-add the Tasks screen uses.
  const taskParsed = parseTaskQuickAdd(normalizeForTaskParse(raw), today);
  return {
    route: "task",
    payload: {
      raw_text: raw,
      title: taskParsed.title,
      priority: taskParsed.priority,
      due_date: taskParsed.due_date,
      due_time_hhmm: taskParsed.due_time_hhmm,
      estimated_mins: taskParsed.estimated_mins,
      tags: taskParsed.tags,
      project_name: taskParsed.projectName,
      recurrence_rule: taskParsed.recurrence_rule,
    },
    matchedTokens,
  };
}
