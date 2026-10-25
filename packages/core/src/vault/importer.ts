/**
 * Normalizes password-manager and browser exports into Spine login records.
 *
 * Supported inputs:
 *   - Bitwarden JSON (`{ items: [{ name, login: { username, password, totp, uris } }] }`)
 *   - Bitwarden CSV
 *   - Chrome / Edge / Brave CSV (`name,url,username,password,note`)
 *   - 1Password CSV (`Title,Url,Username,Password,OTPAuth,Notes`)
 *   - Dashlane CSV (`username,title,password,note,url,otpSecret`)
 *   - A generic JSON array of Spine login objects
 *
 * Unknown or incomplete rows are counted as skipped rather than silently
 * imported, so a partial file never masquerades as a complete migration.
 */

export interface ImportLoginRecord {
  title: string;
  username?: string;
  password?: string;
  urls: string[];
  totp?: string;
  notes: string;
  favorite: boolean;
}

export interface ImportParseResult {
  records: ImportLoginRecord[];
  skipped: number;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** Splits CSV text into rows, honoring quoted fields, escaped quotes, and CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      field = "";
      if (row.some((cell) => cell.length > 0)) rows.push(row);
      row = [];
    } else if (char !== "\r") {
      field += char;
    }
  }

  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }

  return rows;
}

function headerIndex(header: string[], candidates: string[]): number {
  const normalized = header.map((cell) => cell.trim().toLowerCase());
  for (const candidate of candidates) {
    const index = normalized.indexOf(candidate.toLowerCase());
    if (index !== -1) return index;
  }
  return -1;
}

function splitUrls(raw: string): string[] {
  return raw
    .split(/[\n,;]+/)
    .map((value) => value.trim())
    .filter(Boolean);
}

function fromCsv(text: string): ImportParseResult {
  const rows = parseCsv(text);
  if (rows.length < 2) return { records: [], skipped: 0 };
  const header = rows[0] ?? [];

  const titleIdx = headerIndex(header, ["name", "title"]);
  const urlIdx = headerIndex(header, ["url", "login_uri", "website", "login_url"]);
  const usernameIdx = headerIndex(header, ["username", "login_username", "login"]);
  const passwordIdx = headerIndex(header, ["password", "login_password"]);
  const totpIdx = headerIndex(header, ["otp", "otpauth", "login_totp", "otpsecret", "otp_secret"]);
  const notesIdx = headerIndex(header, ["note", "notes", "extra"]);
  const favoriteIdx = headerIndex(header, ["favorite"]);
  const typeIdx = headerIndex(header, ["type", "category"]);

  const records: ImportLoginRecord[] = [];
  let skipped = 0;

  for (const cells of rows.slice(1)) {
    const type = typeIdx === -1 ? "" : asString(cells[typeIdx]).toLowerCase();
    // Bitwarden CSV mixes logins, cards, notes, and identities. Only logins
    // map cleanly onto the generic importer.
    if (type && type !== "login") {
      skipped += 1;
      continue;
    }

    const title = titleIdx === -1 ? "" : asString(cells[titleIdx]);
    const password = passwordIdx === -1 ? "" : (cells[passwordIdx] ?? "");
    const username = usernameIdx === -1 ? "" : asString(cells[usernameIdx]);
    const urls = urlIdx === -1 ? [] : splitUrls(cells[urlIdx] ?? "");
    const totp = totpIdx === -1 ? "" : asString(cells[totpIdx]);
    const notes = notesIdx === -1 ? "" : (cells[notesIdx] ?? "").trim();
    const favoriteRaw = favoriteIdx === -1 ? "" : asString(cells[favoriteIdx]).toLowerCase();

    if (!title || (!password && !username && urls.length === 0)) {
      skipped += 1;
      continue;
    }

    records.push({
      title,
      username: username || undefined,
      password: password || undefined,
      urls,
      totp: totp || undefined,
      notes,
      favorite: favoriteRaw === "true" || favoriteRaw === "1",
    });
  }

  return { records, skipped };
}

function fromBitwardenJson(parsed: unknown): ImportParseResult | null {
  if (!parsed || typeof parsed !== "object") return null;
  const items = (parsed as { items?: unknown }).items;
  if (!Array.isArray(items)) return null;

  const records: ImportLoginRecord[] = [];
  let skipped = 0;

  for (const raw of items) {
    if (!raw || typeof raw !== "object") {
      skipped += 1;
      continue;
    }
    const entry = raw as Record<string, unknown>;
    const type = asString(entry.type);
    if (type && type !== "login") {
      skipped += 1;
      continue;
    }
    const login =
      entry.login && typeof entry.login === "object"
        ? (entry.login as Record<string, unknown>)
        : null;

    const title = asString(entry.name) || asString(entry.title);
    const username = asString(login?.username) || asString(entry.username);
    const password =
      typeof login?.password === "string" ? login.password : asString(entry.password);
    const totp = asString(login?.totp) || asString(entry.totp_secret);
    const notes = typeof entry.notes === "string" ? entry.notes.trim() : "";

    const urisRaw = Array.isArray(login?.uris)
      ? login.uris
          .map((u) => (u && typeof u === "object" ? asString((u as { uri?: unknown }).uri) : ""))
          .filter(Boolean)
      : Array.isArray(entry.urls)
        ? entry.urls.map((u) => asString(u)).filter(Boolean)
        : entry.url
          ? [asString(entry.url)]
          : [];

    if (!title || (!password && !username && urisRaw.length === 0)) {
      skipped += 1;
      continue;
    }

    records.push({
      title,
      username: username || undefined,
      password: password || undefined,
      urls: urisRaw,
      totp: totp || undefined,
      notes,
      favorite: Boolean(entry.favorite ?? entry.is_favorite),
    });
  }

  return { records, skipped };
}

function fromGenericJson(parsed: unknown): ImportParseResult | null {
  const items = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { items?: unknown }).items)
      ? ((parsed as { items: unknown[] }).items ?? [])
      : null;
  if (!items) return null;

  const records: ImportLoginRecord[] = [];
  let skipped = 0;

  for (const raw of items) {
    if (!raw || typeof raw !== "object") {
      skipped += 1;
      continue;
    }
    const entry = raw as Record<string, unknown>;
    const login =
      entry.login && typeof entry.login === "object"
        ? (entry.login as Record<string, unknown>)
        : null;

    const title = asString(entry.name) || asString(entry.title);
    const username = asString(login?.username) || asString(entry.username);
    const password =
      typeof login?.password === "string" ? login.password : asString(entry.password);
    const totp = asString(login?.totp) || asString(entry.totp_secret);
    const notes = typeof entry.notes === "string" ? entry.notes.trim() : "";

    const urisRaw = Array.isArray(login?.uris)
      ? login.uris
          .map((u) => (u && typeof u === "object" ? asString((u as { uri?: unknown }).uri) : ""))
          .filter(Boolean)
      : Array.isArray(entry.urls)
        ? entry.urls.map((u) => asString(u)).filter(Boolean)
        : entry.url
          ? [asString(entry.url)]
          : [];

    if (!title || (!password && !username && urisRaw.length === 0)) {
      skipped += 1;
      continue;
    }

    records.push({
      title,
      username: username || undefined,
      password: password || undefined,
      urls: urisRaw,
      totp: totp || undefined,
      notes,
      favorite: Boolean(entry.favorite ?? entry.is_favorite),
    });
  }

  return { records, skipped };
}

export function parseImportText(raw: string): ImportParseResult {
  const text = raw.trim();
  if (!text) return { records: [], skipped: 0 };

  if (text.startsWith("{") || text.startsWith("[")) {
    const parsed: unknown = JSON.parse(text);
    return fromBitwardenJson(parsed) ?? fromGenericJson(parsed) ?? { records: [], skipped: 0 };
  }

  return fromCsv(text);
}
