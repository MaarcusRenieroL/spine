import { parseBankAlertText, uuidv7 } from "@spine/core";
import { type DualLayerEnvelope, decryptDualLayer, encryptDualLayer } from "@spine/crypto";
import type { GmailConnectionPurpose, ServerDbAdapter } from "@spine/db";
import type { ServerConfig } from "../../config.js";

export type FetchLike = typeof fetch;

interface GmailMessagePart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailMessagePart[];
}

export interface GmailMessageResponse {
  id: string;
  internalDate?: string;
  snippet?: string;
  payload?: {
    headers?: Array<{ name?: string; value?: string }>;
    mimeType?: string;
    body?: { data?: string };
    parts?: GmailMessagePart[];
  };
}

export interface GmailSyncResult {
  scanned: number;
  imported: number;
  skipped: number;
}

const GMAIL_AAD = "spine:gmail-refresh-token:v1";

export function isGmailConfigured(config: ServerConfig): boolean {
  return Boolean(config.gmailClientId && config.gmailClientSecret);
}

export function buildGmailAuthUrl(config: ServerConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: config.gmailClientId,
    redirect_uri: config.gmailRedirectUri,
    response_type: "code",
    scope: "https://www.googleapis.com/auth/gmail.readonly",
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export function encryptRefreshToken(refreshToken: string, serverMasterKey: Uint8Array): string {
  const envelope = encryptDualLayer(serverMasterKey, refreshToken, GMAIL_AAD);
  return JSON.stringify(envelope);
}

export function decryptRefreshToken(encryptedJson: string, serverMasterKey: Uint8Array): string {
  const envelope = JSON.parse(encryptedJson) as DualLayerEnvelope;
  return new TextDecoder().decode(decryptDualLayer(serverMasterKey, envelope, GMAIL_AAD));
}

export async function exchangeGmailAuthCode(
  config: ServerConfig,
  code: string,
  fetchFn: FetchLike = fetch,
): Promise<{ access_token: string; refresh_token?: string }> {
  const res = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: config.gmailClientId,
      client_secret: config.gmailClientSecret,
      redirect_uri: config.gmailRedirectUri,
      grant_type: "authorization_code",
    }).toString(),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google OAuth token exchange failed (${res.status}): ${errText}`);
  }
  return (await res.json()) as { access_token: string; refresh_token?: string };
}

export async function refreshGmailAccessToken(
  config: ServerConfig,
  refreshToken: string,
  fetchFn: FetchLike = fetch,
): Promise<string> {
  const res = await fetchFn("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: config.gmailClientId,
      client_secret: config.gmailClientSecret,
      grant_type: "refresh_token",
    }).toString(),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Google OAuth token refresh failed (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as { access_token: string };
  return data.access_token;
}

export async function fetchGmailProfileEmail(
  accessToken: string,
  fetchFn: FetchLike = fetch,
): Promise<string | null> {
  const res = await fetchFn("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  const data = (await res.json()) as { emailAddress?: string };
  return data.emailAddress ?? null;
}

function decodeBase64Url(b64Url: string): string {
  const normalized = b64Url.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function findBodyPart(part: GmailMessagePart | undefined, mimeType: string): string | null {
  if (!part) return null;
  if (part.mimeType === mimeType && part.body?.data) {
    return decodeBase64Url(part.body.data);
  }
  if (part.parts) {
    for (const child of part.parts) {
      const found = findBodyPart(child, mimeType);
      if (found) return found;
    }
  }
  return null;
}

export function extractGmailMessageText(message: GmailMessageResponse): {
  subject: string;
  text: string;
  occurredAtMs: number;
} {
  const headers = message.payload?.headers ?? [];
  const subject = headers.find((h) => h.name?.toLowerCase() === "subject")?.value ?? "";

  const plain = findBodyPart(message.payload, "text/plain");
  let text = plain ?? "";
  if (!text) {
    const html = findBodyPart(message.payload, "text/html");
    if (html) {
      text = html
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<[^>]+>/g, " ")
        .replace(/\s+/g, " ")
        .trim();
    }
  }
  if (!text) {
    text = message.snippet ?? "";
  }

  const internalMs = message.internalDate ? Number(message.internalDate) : Number.NaN;
  const occurredAtMs = Number.isFinite(internalMs) && internalMs > 0 ? internalMs : Date.now();

  return { subject, text, occurredAtMs };
}

async function collectExistingDedupHashes(
  db: ServerDbAdapter,
  userId: string,
): Promise<Set<string>> {
  const hashes = new Set<string>();
  let afterSeq = 0;
  for (;;) {
    const page = await db.pullSyncChanges(userId, afterSeq, 500);
    for (const rec of page.records) {
      if (
        rec.entity_type === "ledger_entry" &&
        rec.deleted_at_ms === null &&
        typeof rec.payload.deduplication_hash === "string"
      ) {
        hashes.add(rec.payload.deduplication_hash);
      }
    }
    if (!page.has_more || page.next_seq <= afterSeq) break;
    afterSeq = page.next_seq;
  }
  return hashes;
}

async function resolveDefaultAccountId(db: ServerDbAdapter, userId: string): Promise<string> {
  const page = await db.pullSyncChanges(userId, 0, 500);
  const acc = page.records.find(
    (r) => r.entity_type === "ledger_account" && r.deleted_at_ms === null && !r.payload.is_hidden,
  );
  return acc?.entity_id ?? "pending_unassigned";
}

export async function syncGmailForUser(
  db: ServerDbAdapter,
  config: ServerConfig,
  userId: string,
  fetchFn: FetchLike = fetch,
  purpose: GmailConnectionPurpose = "finance",
): Promise<GmailSyncResult> {
  const conn = await db.getGmailConnection(userId, purpose);
  if (!conn) {
    throw new Error("Gmail is not connected for this user.");
  }

  const refreshToken = decryptRefreshToken(
    conn.refresh_token_encrypted_json,
    config.serverMasterKey,
  );
  const accessToken = await refreshGmailAccessToken(config, refreshToken, fetchFn);

  const listUrl = new URL("https://gmail.googleapis.com/gmail/v1/users/me/messages");
  listUrl.searchParams.set("q", conn.query || config.gmailDefaultQuery);
  listUrl.searchParams.set("maxResults", "25");

  const listRes = await fetchFn(listUrl.toString(), {
    headers: { authorization: `Bearer ${accessToken}` },
  });
  if (!listRes.ok) {
    const errText = await listRes.text().catch(() => "");
    throw new Error(`Gmail messages.list failed (${listRes.status}): ${errText}`);
  }

  const listData = (await listRes.json()) as { messages?: Array<{ id: string }> };
  const messageIds = listData.messages ?? [];

  const existingHashes = await collectExistingDedupHashes(db, userId);
  const defaultAccountId = await resolveDefaultAccountId(db, userId);

  let scanned = 0;
  let imported = 0;
  let skipped = 0;

  for (const item of messageIds) {
    scanned += 1;
    const msgRes = await fetchFn(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.id)}?format=full`,
      { headers: { authorization: `Bearer ${accessToken}` } },
    );
    if (!msgRes.ok) {
      skipped += 1;
      continue;
    }

    const message = (await msgRes.json()) as GmailMessageResponse;
    const { subject, text, occurredAtMs } = extractGmailMessageText(message);
    const parsed = parseBankAlertText(text, {
      subject,
      source: "EMAIL",
      sourceRef: `gmail:${message.id}`,
      occurredAtMs,
    });

    if (!parsed) {
      skipped += 1;
      continue;
    }

    if (existingHashes.has(parsed.deduplication_hash)) {
      skipped += 1;
      continue;
    }

    existingHashes.add(parsed.deduplication_hash);
    const nowMs = Date.now();
    const entryGroupId = uuidv7(parsed.occurred_at_ms);
    const legId = uuidv7(nowMs);
    const signedAmount =
      parsed.entry_type === "INCOME" ? parsed.amount_paise : -parsed.amount_paise;

    await db.applySyncMutations(
      userId,
      [
        {
          mutation_id: uuidv7(nowMs),
          entity_type: "ledger_entry",
          entity_id: legId,
          op: "UPSERT",
          base_version: 0,
          created_at_ms: nowMs,
          payload: {
            entry_group_id: entryGroupId,
            leg_number: 1,
            total_legs: 1,
            entry_type: parsed.entry_type,
            status: "PENDING",
            account_id: defaultAccountId,
            amount_paise: signedAmount,
            counterparty_account_id: null,
            note: parsed.note,
            merchant: parsed.merchant,
            category: null,
            tags: [],
            occurred_at_ms: parsed.occurred_at_ms,
            posted_at_ms: null,
            is_reconciled: false,
            reconciled_at_ms: null,
            source: "EMAIL",
            source_ref: parsed.source_ref,
            deduplication_hash: parsed.deduplication_hash,
            credit_card_id: null,
            loan_emi_id: null,
            subscription_id: null,
          },
        },
      ],
      nowMs,
    );

    imported += 1;
  }

  await db.updateGmailLastSynced(userId, Date.now(), purpose);
  return { scanned, imported, skipped };
}
