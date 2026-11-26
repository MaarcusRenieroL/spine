import { sha256Hex } from "@spine/crypto";

export interface ParsedFinanceTransaction {
  entry_type: "EXPENSE" | "INCOME" | "TRANSFER";
  amount_paise: number;
  merchant: string | null;
  note: string | null;
  occurred_at_ms: number;
  source: "EMAIL" | "SMS" | "SHORTCUTS" | "PDF_CSV";
  source_ref: string | null;
  account_last4: string | null;
  deduplication_hash: string;
}

const KNOWN_MERCHANTS: ReadonlyArray<readonly [RegExp, string]> = [
  [/swiggy/i, "Swiggy"],
  [/zomato/i, "Zomato"],
  [/amazon/i, "Amazon"],
  [/flipkart/i, "Flipkart"],
  [/uber/i, "Uber"],
  [/ola\b/i, "Ola"],
  [/blinkit/i, "Blinkit"],
  [/zepto/i, "Zepto"],
  [/netflix/i, "Netflix"],
  [/spotify/i, "Spotify"],
  [/apple|icloud/i, "Apple"],
  [/airtel/i, "Airtel"],
  [/\bjio\b/i, "Jio"],
  [/bigbasket/i, "BigBasket"],
  [/dmart/i, "DMart"],
  [/bookmyshow/i, "BookMyShow"],
  [/irctc/i, "IRCTC"],
  [/makemytrip/i, "MakeMyTrip"],
];

export function normalizeMerchant(raw: string): string {
  const cleaned = raw
    .replace(/\b(UPI|POS|NEFT|IMPS|RTGS|ATM|ECOM|PURCHASE|TXN|REF|VPA)\b/gi, " ")
    .replace(/[a-z0-9._-]+@[a-z]+/gi, " ")
    .replace(/\b\d{6,}\b/g, " ")
    .replace(/[-/|_*]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  for (const [pattern, canonical] of KNOWN_MERCHANTS) {
    if (pattern.test(raw) || pattern.test(cleaned)) {
      return canonical;
    }
  }

  return cleaned.slice(0, 80);
}

function toLocalDateBucket(ms: number): string {
  const d = new Date(ms);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function computeFinanceDeduplicationHash(input: {
  amountPaise: number;
  occurredAtMs: number;
  merchant?: string | null;
  sourceRef?: string | null;
}): string {
  const dateBucket = toLocalDateBucket(input.occurredAtMs);
  const normMerchant = (input.merchant ?? "").trim().toLowerCase();
  const ref = (input.sourceRef ?? "").trim();
  const canonical = `${dateBucket}|${Math.abs(Math.round(input.amountPaise))}|${normMerchant}|${ref}`;
  return sha256Hex(canonical);
}

function parseRupeeStringToPaise(raw: string): number | null {
  const cleaned = raw.replace(/,/g, "").trim();
  const match = /^\+?(\d+)(?:\.(\d+))?$/.exec(cleaned);
  if (!match) return null;
  const rupees = Number.parseInt(match[1]!, 10);
  const fracRaw = (match[2] ?? "").slice(0, 2).padEnd(2, "0");
  const paise = Number.parseInt(fracRaw || "0", 10);
  const total = rupees * 100 + paise;
  if (!Number.isSafeInteger(total) || total <= 0) return null;
  return total;
}

export function parseBankAlertText(
  text: string,
  options: {
    subject?: string;
    source?: "EMAIL" | "SMS" | "SHORTCUTS";
    sourceRef?: string | null;
    occurredAtMs?: number;
  } = {},
): ParsedFinanceTransaction | null {
  const combined = `${options.subject ?? ""} ${text}`.trim();
  if (!combined) return null;

  // Match INR / Rs. / ₹ amounts
  const amountMatch = combined.match(/(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i);
  if (!amountMatch?.[1]) return null;

  const amountPaise = parseRupeeStringToPaise(amountMatch[1]);
  if (!amountPaise) return null;

  const isCredit =
    /\b(credited|received|deposited|refund(?:ed)?|cashback)\b/i.test(combined) &&
    !/\b(debited|spent|paid|withdrawn|charged)\b/i.test(combined);
  const entryType: "EXPENSE" | "INCOME" = isCredit ? "INCOME" : "EXPENSE";

  const last4Match = combined.match(
    /(?:a\/c|acct|account|card|xx|\*{2,})\s*(?:no\.?\s*)?(?:xx|\*+)?(\d{4})\b/i,
  );
  const accountLast4 = last4Match?.[1] ?? null;

  let merchantRaw: string | null = null;
  const merchantMatch =
    combined.match(
      /\b(?:at|to|towards|merchant)\s+([A-Za-z0-9 &._/@-]{2,50}?)(?:\s+(?:on|via|using|ref|for|avl|bal|$)|[.,;](?:\s|$))/i,
    ) ??
    combined.match(/\bfrom\s+([A-Za-z0-9 &._/@-]{2,50}?)(?:\s+(?:on|via|ref|$)|[.,;](?:\s|$))/i);
  if (merchantMatch?.[1]) {
    merchantRaw = merchantMatch[1].trim();
  }

  let merchant = merchantRaw ? normalizeMerchant(merchantRaw) || merchantRaw : null;
  if (!merchant) {
    for (const [pattern, canonical] of KNOWN_MERCHANTS) {
      if (pattern.test(combined)) {
        merchant = canonical;
        break;
      }
    }
  }
  const occurredAtMs = options.occurredAtMs ?? Date.now();
  const source = options.source ?? "SMS";
  const sourceRef = options.sourceRef ?? null;

  return {
    entry_type: entryType,
    amount_paise: amountPaise,
    merchant,
    note: combined.slice(0, 240),
    occurred_at_ms: occurredAtMs,
    source,
    source_ref: sourceRef,
    account_last4: accountLast4,
    deduplication_hash: computeFinanceDeduplicationHash({
      amountPaise,
      occurredAtMs,
      merchant,
      sourceRef,
    }),
  };
}

function splitCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i]!;
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      fields.push(current.trim());
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

const MONTHS: Record<string, number> = {
  jan: 0,
  feb: 1,
  mar: 2,
  apr: 3,
  may: 4,
  jun: 5,
  jul: 6,
  aug: 7,
  sep: 8,
  oct: 9,
  nov: 10,
  dec: 11,
};

function parseFlexibleDate(raw: string): number | null {
  const s = raw.trim();
  if (!s) return null;

  // YYYY-MM-DD
  const iso = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (iso) {
    return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])).getTime();
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (dmy) {
    const year = dmy[3]!.length === 2 ? 2000 + Number(dmy[3]) : Number(dmy[3]);
    return new Date(year, Number(dmy[2]) - 1, Number(dmy[1])).getTime();
  }

  // DD MMM YYYY (e.g., 05 Dec 2026)
  const dMonY = s.match(/^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/);
  if (dMonY) {
    const mon = MONTHS[dMonY[2]!.toLowerCase()];
    if (mon !== undefined) {
      return new Date(Number(dMonY[3]), mon, Number(dMonY[1])).getTime();
    }
  }

  const parsed = Date.parse(s);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseBankCsvStatement(csvText: string): ParsedFinanceTransaction[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  if (lines.length < 2) return [];

  // Find header line
  let headerIdx = 0;
  let headers: string[] = [];
  for (let i = 0; i < Math.min(10, lines.length); i++) {
    const cols = splitCsvLine(lines[i]!).map((c) => c.toLowerCase());
    if (
      cols.some((c) => c.includes("date")) &&
      cols.some((c) => c.includes("debit") || c.includes("amount") || c.includes("withdrawal"))
    ) {
      headerIdx = i;
      headers = cols;
      break;
    }
  }
  if (headers.length === 0) {
    headers = splitCsvLine(lines[0]!).map((c) => c.toLowerCase());
  }

  const findCol = (keywords: string[]) =>
    headers.findIndex((h) => keywords.some((k) => h.includes(k)));

  const dateCol = findCol(["date", "txn date", "value date"]);
  const descCol = findCol([
    "narration",
    "description",
    "particulars",
    "merchant",
    "remarks",
    "details",
  ]);
  const debitCol = findCol(["debit", "withdrawal", "dr"]);
  const creditCol = findCol(["credit", "deposit", "cr"]);
  const amountCol = findCol(["amount"]);
  const typeCol = findCol(["type", "dr/cr"]);

  if (dateCol < 0) return [];

  const results: ParsedFinanceTransaction[] = [];
  for (let i = headerIdx + 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]!);
    const occurredAtMs = parseFlexibleDate(cols[dateCol] ?? "");
    if (!occurredAtMs) continue;

    const rawDesc = (descCol >= 0 ? cols[descCol] : "") ?? "";
    const merchant = rawDesc ? normalizeMerchant(rawDesc) || rawDesc.slice(0, 80) : null;

    let amountPaise: number | null = null;
    let entryType: "EXPENSE" | "INCOME" = "EXPENSE";

    if (debitCol >= 0 && creditCol >= 0) {
      const debitVal = parseRupeeStringToPaise(cols[debitCol] ?? "");
      const creditVal = parseRupeeStringToPaise(cols[creditCol] ?? "");
      if (debitVal && debitVal > 0) {
        amountPaise = debitVal;
        entryType = "EXPENSE";
      } else if (creditVal && creditVal > 0) {
        amountPaise = creditVal;
        entryType = "INCOME";
      }
    } else if (amountCol >= 0) {
      const rawAmt = (cols[amountCol] ?? "").replace(/,/g, "").trim();
      const isNegative = rawAmt.startsWith("-");
      const unsignedAmt = rawAmt.replace(/^[+-]/, "");
      const parsedPaise = parseRupeeStringToPaise(unsignedAmt);
      if (parsedPaise !== null) {
        amountPaise = parsedPaise;
        const typeStr = (typeCol >= 0 ? cols[typeCol] : "")?.toLowerCase() ?? "";
        if (
          typeStr.includes("cr") ||
          typeStr.includes("credit") ||
          (!isNegative && typeCol < 0 && rawAmt.startsWith("+"))
        ) {
          entryType = "INCOME";
        } else if (isNegative || typeStr.includes("dr") || typeStr.includes("debit")) {
          entryType = "EXPENSE";
        }
      }
    }

    if (!amountPaise || amountPaise <= 0) continue;

    results.push({
      entry_type: entryType,
      amount_paise: amountPaise,
      merchant,
      note: rawDesc ? rawDesc.slice(0, 240) : null,
      occurred_at_ms: occurredAtMs,
      source: "PDF_CSV",
      source_ref: `csv:row:${i + 1}`,
      account_last4: null,
      deduplication_hash: computeFinanceDeduplicationHash({
        amountPaise,
        occurredAtMs,
        merchant,
        sourceRef: `csv:row:${i + 1}`,
      }),
    });
  }

  return results;
}

const PDF_LINE_DATE_RE = /^(\d{2}[/-]\d{2}[/-]\d{2,4}|\d{2}\s+[A-Za-z]{3}\s+\d{2,4})\s+(.+)$/;
const PDF_AMOUNT_DRCR_RE =
  /(?:(?:₹|rs\.?|inr)\s*)?([\d,]+(?:\.\d{1,2})?)\s*(cr|dr|credit|debit)?\s*$/i;

/**
 * Extracts ledger transactions from text extracted out of Indian bank PDF statements
 * (HDFC, SBI, ICICI, Canara, Axis). Looks for lines starting with a transaction date,
 * followed by narration and a trailing amount + optional Dr/Cr marker.
 */
export function parseBankPdfStatementText(rawText: string): ParsedFinanceTransaction[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l.length > 0);

  const results: ParsedFinanceTransaction[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const dateMatch = PDF_LINE_DATE_RE.exec(line);
    if (!dateMatch) continue;

    const dateStr = dateMatch[1]!;
    const rest = dateMatch[2]!.trim();
    const occurredAtMs = parseFlexibleDate(dateStr);
    if (!occurredAtMs) continue;

    // Strip trailing balance column if two amounts appear at the end (e.g. "450.00 12,500.00")
    const working = rest;
    const twoAmounts = /^(.+?)\s+([\d,]+\.\d{2})\s*(cr|dr)?\s+([\d,]+\.\d{2})\s*(cr|dr)?$/i.exec(
      working,
    );
    let amountStr = "";
    let drCr = "";
    let descPart = "";

    if (twoAmounts) {
      descPart = twoAmounts[1]!.trim();
      amountStr = twoAmounts[2]!;
      drCr = (twoAmounts[3] ?? "").toLowerCase();
    } else {
      const amtMatch = PDF_AMOUNT_DRCR_RE.exec(working);
      if (!amtMatch) continue;
      amountStr = amtMatch[1]!;
      drCr = (amtMatch[2] ?? "").toLowerCase();
      descPart = working.slice(0, amtMatch.index).trim();
    }

    const amountPaise = parseRupeeStringToPaise(amountStr);
    if (!amountPaise || amountPaise <= 0) continue;

    const lowerDesc = descPart.toLowerCase();
    const entryType: "EXPENSE" | "INCOME" =
      drCr === "cr" ||
      drCr === "credit" ||
      (!drCr && /\b(salary|refund|cashback|interest|credited|deposit)\b/i.test(lowerDesc))
        ? "INCOME"
        : "EXPENSE";

    const merchant = descPart ? normalizeMerchant(descPart) || descPart.slice(0, 80) : null;
    const sourceRef = `pdf:line:${i + 1}`;

    results.push({
      entry_type: entryType,
      amount_paise: amountPaise,
      merchant,
      note: descPart ? descPart.slice(0, 240) : null,
      occurred_at_ms: occurredAtMs,
      source: "PDF_CSV",
      source_ref: sourceRef,
      account_last4: null,
      deduplication_hash: computeFinanceDeduplicationHash({
        amountPaise,
        occurredAtMs,
        merchant,
        sourceRef,
      }),
    });
  }

  return results;
}
