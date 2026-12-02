import {
  computeFinanceDeduplicationHash,
  parseBankAlertText,
  parseBankPdfStatementText,
  uuidv7,
} from "@spine/core";
import type { GmailConnectionPurpose, ServerDbAdapter } from "@spine/db";
import { type Context, Hono } from "hono";
import { SignJWT, jwtVerify } from "jose";
import { extractText } from "unpdf";
import { z } from "zod";
import type { ServerConfig } from "../../config.js";
import { type AuthContextVariables, createRequireAuth } from "../auth/routes.js";
import {
  type FetchLike,
  buildGmailAuthUrl,
  encryptRefreshToken,
  exchangeGmailAuthCode,
  fetchGmailProfileEmail,
  isGmailConfigured,
  syncGmailForUser,
} from "./gmail-service.js";

const IngestRequestSchema = z.object({
  text: z.string().min(1).optional(),
  subject: z.string().optional(),
  source: z.enum(["EMAIL", "SMS", "SHORTCUTS", "PDF_CSV"]).optional(),
  source_ref: z.string().nullable().optional(),
  account_id: z.string().min(1).optional(),
  occurred_at_ms: z.number().int().positive().optional(),
  // Structured fallback (e.g. iOS Shortcuts)
  amount_paise: z.number().int().positive().optional(),
  entry_type: z.enum(["EXPENSE", "INCOME", "TRANSFER"]).optional(),
  merchant: z.string().nullable().optional(),
  category: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
});

const ImportPdfSchema = z.object({
  pdf_base64: z.string().min(1),
  account_id: z.string().min(1),
  password: z.string().optional(),
});

function parsePurpose(raw: unknown): GmailConnectionPurpose {
  return raw === "jobs" ? "jobs" : "finance";
}

const InboundEmailSchema = z.object({
  subject: z.string().optional(),
  text: z.string().min(1),
  from: z.string().optional(),
  message_id: z.string().optional(),
  account_id: z.string().min(1).optional(),
  occurred_at_ms: z.number().int().positive().optional(),
});

async function hasExistingDedupHash(
  db: ServerDbAdapter,
  userId: string,
  dedupHash: string,
): Promise<boolean> {
  let afterSeq = 0;
  for (;;) {
    const page = await db.pullSyncChanges(userId, afterSeq, 500);
    for (const rec of page.records) {
      if (
        rec.entity_type === "ledger_entry" &&
        rec.deleted_at_ms === null &&
        rec.payload.deduplication_hash === dedupHash
      ) {
        return true;
      }
    }
    if (!page.has_more || page.next_seq <= afterSeq) break;
    afterSeq = page.next_seq;
  }
  return false;
}

async function resolveDefaultAccountId(
  db: ServerDbAdapter,
  userId: string,
  requestedAccountId?: string,
): Promise<string> {
  if (requestedAccountId) return requestedAccountId;
  const page = await db.pullSyncChanges(userId, 0, 500);
  const acc = page.records.find(
    (r) => r.entity_type === "ledger_account" && r.deleted_at_ms === null && !r.payload.is_hidden,
  );
  return acc?.entity_id ?? "pending_unassigned";
}

export interface CreateFinanceRoutesOptions {
  fetchFn?: FetchLike;
}

export async function handleGmailOAuthCallback(
  c: Context,
  db: ServerDbAdapter,
  config: ServerConfig,
  fetchFn: FetchLike = fetch,
) {
  if (!isGmailConfigured(config)) {
    return c.html(
      "<html><body style='font-family:sans-serif;padding:24px'><h2>Gmail is not configured</h2><p>Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET on the Spine server.</p></body></html>",
      503,
    );
  }

  const code = c.req.query("code");
  const state = c.req.query("state");
  const oauthError = c.req.query("error");

  function escapeHtml(raw: string): string {
    return raw
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  if (oauthError) {
    return c.html(
      `<html><body style='font-family:sans-serif;padding:24px'><h2>Google Sign-In Cancelled</h2><p>${escapeHtml(oauthError)}</p></body></html>`,
      400,
    );
  }
  if (!code || !state) {
    return c.json({ error: "Missing OAuth code or state parameter" }, 400);
  }

  let userId = "";
  let gmailPurpose: GmailConnectionPurpose = "finance";
  try {
    const key = new TextEncoder().encode(config.jwtSecret);
    const { payload } = await jwtVerify(state, key, {
      issuer: "spine",
      audience: "spine-gmail-oauth",
    });
    if (payload.purpose !== "gmail_oauth" || typeof payload.sub !== "string" || !payload.sub) {
      return c.json({ error: "Invalid OAuth state" }, 400);
    }
    userId = payload.sub;
    gmailPurpose = parsePurpose(payload.gmail_purpose);
  } catch {
    return c.json({ error: "Expired or invalid OAuth state" }, 400);
  }

  try {
    const tokens = await exchangeGmailAuthCode(config, code, fetchFn);
    const existing = await db.getGmailConnection(userId, gmailPurpose);
    const encryptedRefresh = tokens.refresh_token
      ? encryptRefreshToken(tokens.refresh_token, config.serverMasterKey)
      : existing?.refresh_token_encrypted_json;

    if (!encryptedRefresh) {
      return c.json(
        { error: "Google did not return a refresh_token. Revoke app access and reconnect." },
        400,
      );
    }

    const email = await fetchGmailProfileEmail(tokens.access_token, fetchFn);
    const nowMs = Date.now();
    await db.upsertGmailConnection({
      user_id: userId,
      purpose: gmailPurpose,
      email: email ?? existing?.email ?? null,
      refresh_token_encrypted_json: encryptedRefresh,
      query: existing?.query ?? config.gmailDefaultQuery,
      last_synced_at_ms: existing?.last_synced_at_ms ?? null,
      created_at_ms: existing?.created_at_ms ?? nowMs,
      updated_at_ms: nowMs,
    });

    const syncResult =
      gmailPurpose === "finance"
        ? await syncGmailForUser(db, config, userId, fetchFn, "finance").catch(() => ({
            scanned: 0,
            imported: 0,
            skipped: 0,
          }))
        : { scanned: 0, imported: 0, skipped: 0 };

    return c.html(
      `<html><body style="font-family:-apple-system,sans-serif;background:#FFF;color:#09090B;padding:32px;max-width:460px;margin:40px auto;border:1px solid #E4E4E7;border-radius:14px;">
        <h2 style="margin-top:0">Gmail Connected to Spine</h2>
        <p style="color:#52525B">Account: <strong>${escapeHtml(email ?? "Connected")}</strong></p>
        <p style="color:#52525B">Initial sync scanned ${syncResult.scanned} email(s) and imported ${syncResult.imported} transaction(s).</p>
        <p style="color:#52525B">You can close this window and return to Spine.</p>
      </body></html>`,
    );
  } catch (err) {
    return c.json(
      { error: err instanceof Error ? err.message : "Gmail OAuth callback failed" },
      502,
    );
  }
}

export function createFinanceRoutes(
  db: ServerDbAdapter,
  config: ServerConfig,
  options: CreateFinanceRoutesOptions = {},
) {
  const app = new Hono<{ Variables: AuthContextVariables }>();
  const requireAuth = createRequireAuth(db, config);
  const fetchFn = options.fetchFn ?? fetch;

  async function handleIngest(userId: string, body: z.infer<typeof IngestRequestSchema>) {
    const nowMs = Date.now();
    const source = body.source ?? "SHORTCUTS";

    let entryType: "EXPENSE" | "INCOME" | "TRANSFER";
    let amountPaise: number;
    let merchant: string | null;
    let note: string | null;
    let occurredAtMs: number;
    let dedupHash: string;
    const sourceRef = body.source_ref ?? null;

    if (body.text) {
      const parsed = parseBankAlertText(body.text, {
        subject: body.subject,
        source: source === "PDF_CSV" ? "EMAIL" : source,
        sourceRef,
        occurredAtMs: body.occurred_at_ms,
      });
      if (!parsed) {
        return {
          ok: false as const,
          status: 422 as const,
          error: "Could not parse transaction from text.",
        };
      }
      entryType = parsed.entry_type;
      amountPaise = parsed.amount_paise;
      merchant = body.merchant ?? parsed.merchant;
      note = body.note ?? parsed.note;
      occurredAtMs = parsed.occurred_at_ms;
      dedupHash = parsed.deduplication_hash;
    } else if (body.amount_paise && body.entry_type) {
      entryType = body.entry_type;
      amountPaise = body.amount_paise;
      merchant = body.merchant ?? null;
      note = body.note ?? null;
      occurredAtMs = body.occurred_at_ms ?? nowMs;
      dedupHash = computeFinanceDeduplicationHash({
        amountPaise,
        occurredAtMs,
        merchant,
        sourceRef,
      });
    } else {
      return {
        ok: false as const,
        status: 400 as const,
        error: "Provide either `text` or `amount_paise` + `entry_type`.",
      };
    }

    const duplicate = await hasExistingDedupHash(db, userId, dedupHash);
    if (duplicate) {
      return { ok: true as const, duplicate: true, deduplication_hash: dedupHash };
    }

    const accountId = await resolveDefaultAccountId(db, userId, body.account_id);
    const entryGroupId = uuidv7(occurredAtMs);
    const legId = uuidv7(nowMs);
    const signedAmount = entryType === "INCOME" ? amountPaise : -amountPaise;

    const pushRes = await db.applySyncMutations(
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
            entry_type: entryType,
            status: "PENDING",
            account_id: accountId,
            amount_paise: signedAmount,
            counterparty_account_id: null,
            note,
            merchant,
            category: body.category ?? null,
            tags: [],
            occurred_at_ms: occurredAtMs,
            posted_at_ms: null,
            is_reconciled: false,
            reconciled_at_ms: null,
            source,
            source_ref: sourceRef,
            deduplication_hash: dedupHash,
            credit_card_id: null,
            loan_emi_id: null,
            subscription_id: null,
          },
        },
      ],
      nowMs,
    );

    return {
      ok: true as const,
      duplicate: false,
      entry_id: legId,
      entry_group_id: entryGroupId,
      deduplication_hash: dedupHash,
      latest_seq: pushRes.latest_seq,
    };
  }

  app.post("/ingest", requireAuth, async (c) => {
    const user = c.get("authUser");
    const raw = await c.req.json().catch(() => null);
    const parsed = IngestRequestSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: "Invalid finance ingest payload", details: parsed.error.flatten() },
        400,
      );
    }

    const res = await handleIngest(user.id, parsed.data);
    if (!res.ok) {
      return c.json({ error: res.error }, res.status);
    }
    return c.json(res, res.duplicate ? 200 : 201);
  });

  app.post("/inbound-email", requireAuth, async (c) => {
    const user = c.get("authUser");
    const raw = await c.req.json().catch(() => null);
    const parsed = InboundEmailSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json(
        { error: "Invalid inbound email payload", details: parsed.error.flatten() },
        400,
      );
    }

    const res = await handleIngest(user.id, {
      text: parsed.data.text,
      subject: parsed.data.subject,
      source: "EMAIL",
      source_ref: parsed.data.message_id ?? parsed.data.from ?? null,
      account_id: parsed.data.account_id,
      occurred_at_ms: parsed.data.occurred_at_ms,
    });
    if (!res.ok) {
      return c.json({ error: res.error }, res.status);
    }
    return c.json(res, res.duplicate ? 200 : 201);
  });

  app.post("/import-pdf", requireAuth, async (c) => {
    const user = c.get("authUser");
    const raw = await c.req.json().catch(() => null);
    const parsed = ImportPdfSchema.safeParse(raw);
    if (!parsed.success) {
      return c.json({ error: "Invalid PDF import payload", details: parsed.error.flatten() }, 400);
    }

    try {
      const bytes = new Uint8Array(Buffer.from(parsed.data.pdf_base64, "base64"));
      const extracted = await extractText(bytes, { mergePages: true });
      const text = Array.isArray(extracted.text) ? extracted.text.join("\n") : extracted.text;
      const txs = parseBankPdfStatementText(text);

      let imported = 0;
      let skipped = 0;
      const nowMs = Date.now();
      const mutations: Parameters<ServerDbAdapter["applySyncMutations"]>[1] = [];

      for (const tx of txs) {
        if (await hasExistingDedupHash(db, user.id, tx.deduplication_hash)) {
          skipped += 1;
          continue;
        }
        const entryGroupId = uuidv7(nowMs + imported);
        const legId = uuidv7(nowMs + imported + 1);
        const signedAmount = tx.entry_type === "EXPENSE" ? -tx.amount_paise : tx.amount_paise;
        mutations.push({
          mutation_id: uuidv7(nowMs + imported + 2),
          entity_type: "ledger_entry",
          entity_id: legId,
          op: "UPSERT",
          base_version: 0,
          created_at_ms: nowMs,
          payload: {
            entry_group_id: entryGroupId,
            leg_number: 1,
            total_legs: 1,
            entry_type: tx.entry_type,
            status: "PENDING",
            account_id: parsed.data.account_id,
            amount_paise: signedAmount,
            counterparty_account_id: null,
            note: tx.note,
            merchant: tx.merchant,
            category: null,
            tags: [],
            occurred_at_ms: tx.occurred_at_ms,
            posted_at_ms: null,
            is_reconciled: false,
            reconciled_at_ms: null,
            source: "PDF_CSV",
            source_ref: tx.source_ref,
            deduplication_hash: tx.deduplication_hash,
            credit_card_id: null,
            loan_emi_id: null,
            subscription_id: null,
          },
        });
        imported += 1;
      }

      if (mutations.length > 0) {
        await db.applySyncMutations(user.id, mutations, nowMs);
      }

      return c.json({ ok: true, total: txs.length, imported, skipped });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : "Failed to parse PDF bank statement" },
        400,
      );
    }
  });

  app.get("/gmail/status", requireAuth, async (c) => {
    const user = c.get("authUser");
    const purpose = parsePurpose(c.req.query("purpose"));
    const conn = await db.getGmailConnection(user.id, purpose);
    return c.json({
      configured: isGmailConfigured(config),
      connected: Boolean(conn),
      purpose,
      email: conn?.email ?? null,
      query: conn?.query ?? config.gmailDefaultQuery,
      last_synced_at_ms: conn?.last_synced_at_ms ?? null,
      redirect_uri: config.gmailRedirectUri,
    });
  });

  app.get("/gmail/connect", requireAuth, async (c) => {
    if (!isGmailConfigured(config)) {
      return c.json(
        { error: "Server GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET are not configured." },
        503,
      );
    }
    const user = c.get("authUser");
    const purpose = parsePurpose(c.req.query("purpose"));
    const key = new TextEncoder().encode(config.jwtSecret);
    const state = await new SignJWT({ purpose: "gmail_oauth", gmail_purpose: purpose })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject(user.id)
      .setIssuer("spine")
      .setAudience("spine-gmail-oauth")
      .setIssuedAt()
      .setExpirationTime("10m")
      .sign(key);

    return c.json({
      auth_url: buildGmailAuthUrl(config, state),
      redirect_uri: config.gmailRedirectUri,
      purpose,
    });
  });

  app.get("/gmail/callback", async (c) => {
    return handleGmailOAuthCallback(c, db, config, fetchFn);
  });

  app.post("/gmail/sync", requireAuth, async (c) => {
    if (!isGmailConfigured(config)) {
      return c.json(
        { error: "Server GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET are not configured." },
        503,
      );
    }
    const user = c.get("authUser");
    const purpose = parsePurpose(c.req.query("purpose"));
    try {
      const result = await syncGmailForUser(db, config, user.id, fetchFn, purpose);
      return c.json({ ok: true, ...result });
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "Gmail sync failed" }, 400);
    }
  });

  app.patch("/gmail/query", requireAuth, async (c) => {
    const user = c.get("authUser");
    const body = await c.req.json().catch(() => null);
    const purpose = parsePurpose(body?.purpose ?? c.req.query("purpose"));
    const query = typeof body?.query === "string" ? body.query.trim() : "";
    if (!query) {
      return c.json({ error: "Query must be a non-empty string." }, 400);
    }
    const conn = await db.getGmailConnection(user.id, purpose);
    if (!conn) {
      return c.json({ error: "Gmail is not connected." }, 404);
    }
    await db.upsertGmailConnection({
      ...conn,
      query,
      updated_at_ms: Date.now(),
    });
    return c.json({ ok: true, query, purpose });
  });

  app.delete("/gmail", requireAuth, async (c) => {
    const user = c.get("authUser");
    const purpose = parsePurpose(c.req.query("purpose"));
    await db.deleteGmailConnection(user.id, purpose);
    return c.json({ ok: true, purpose });
  });

  return app;
}
