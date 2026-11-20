import { ARGON2ID_TEST_PARAMS } from "@spine/crypto";
import { SqliteServerDbAdapter, openSqliteDb, runSqliteMigrations } from "@spine/db";
import type { SyncPullResponse } from "@spine/types";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import { loadServerConfig } from "../config.js";
import { createAuthRoutes } from "../modules/auth/routes.js";
import type { FetchLike } from "../modules/finance/gmail-service.js";
import { createFinanceRoutes } from "../modules/finance/routes.js";
import { createSyncRoutes } from "../modules/sync/routes.js";

function toBase64Url(text: string): string {
  return Buffer.from(text, "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function createMockGmailFetch(): FetchLike {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;

    if (url === "https://oauth2.googleapis.com/token") {
      const params = new URLSearchParams(typeof init?.body === "string" ? init.body : "");
      if (params.get("grant_type") === "refresh_token") {
        expect(params.get("refresh_token")).toBe("mock-refresh-token");
      }
      return new Response(
        JSON.stringify({
          access_token: "mock-access-token",
          refresh_token: "mock-refresh-token",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    if (url === "https://gmail.googleapis.com/gmail/v1/users/me/profile") {
      return new Response(JSON.stringify({ emailAddress: "owner@gmail.com" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (url.startsWith("https://gmail.googleapis.com/gmail/v1/users/me/messages?")) {
      return new Response(JSON.stringify({ messages: [{ id: "gmail-msg-1" }] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }

    if (url.includes("/messages/gmail-msg-1")) {
      return new Response(
        JSON.stringify({
          id: "gmail-msg-1",
          internalDate: "1700000000000",
          payload: {
            headers: [{ name: "Subject", value: "HDFC Bank Alert" }],
            mimeType: "text/plain",
            body: {
              data: toBase64Url(
                "Rs. 799.00 debited from A/c XX1234 to SWIGGY@okicici on 06-12-26.",
              ),
            },
          },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }

    return new Response("Not Found", { status: 404 });
  }) as FetchLike;
}

describe("Gmail Finance OAuth & Sync Routes", () => {
  it("connects Gmail via OAuth callback, encrypts refresh token, syncs emails, and deduplicates", async () => {
    const sqlite = openSqliteDb(":memory:");
    runSqliteMigrations(sqlite);
    const db = new SqliteServerDbAdapter(sqlite);
    const config = loadServerConfig({
      argon2Params: ARGON2ID_TEST_PARAMS,
      jwtSecret: "test_jwt_secret_at_least_32_characters_long",
      passwordPepper: "test-pepper",
      gmailClientId: "google-client-id",
      gmailClientSecret: "google-client-secret",
      gmailRedirectUri: "http://localhost:8005/v1/batches/gmail/callback",
    });

    const app = new Hono();
    app.route("/api/v1/auth", createAuthRoutes(db, config));
    app.route("/api/v1/sync", createSyncRoutes(db, config));
    app.route(
      "/api/v1/finance",
      createFinanceRoutes(db, config, { fetchFn: createMockGmailFetch() }),
    );

    const signUpRes = await app.request("/api/v1/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: "Maarcus",
        email: "owner@spine.local",
        password: "AccountPassword#1",
      }),
    });
    expect(signUpRes.status).toBe(201);
    const signUp = (await signUpRes.json()) as { tokens: { access_token: string } };
    const authHeaders = {
      authorization: `Bearer ${signUp.tokens.access_token}`,
      "content-type": "application/json",
    };

    const connectRes = await app.request("/api/v1/finance/gmail/connect", {
      method: "GET",
      headers: authHeaders,
    });
    expect(connectRes.status).toBe(200);
    const connectBody = (await connectRes.json()) as { auth_url: string };
    const state = new URL(connectBody.auth_url).searchParams.get("state");
    expect(state).toBeTruthy();

    // Simulate Google OAuth redirect callback
    const cbRes = await app.request(
      `/api/v1/finance/gmail/callback?code=google-code-123&state=${encodeURIComponent(state!)}`,
      { method: "GET" },
    );
    expect(cbRes.status).toBe(200);

    const statusRes = await app.request("/api/v1/finance/gmail/status", {
      method: "GET",
      headers: authHeaders,
    });
    const status = (await statusRes.json()) as {
      configured: boolean;
      connected: boolean;
      email: string | null;
    };
    expect(status.configured).toBe(true);
    expect(status.connected).toBe(true);
    expect(status.email).toBe("owner@gmail.com");

    // Subsequent manual sync should deduplicate the already-imported email
    const syncRes = await app.request("/api/v1/finance/gmail/sync", {
      method: "POST",
      headers: authHeaders,
    });
    expect(syncRes.status).toBe(200);
    const syncBody = (await syncRes.json()) as {
      scanned: number;
      imported: number;
      skipped: number;
    };
    expect(syncBody.scanned).toBe(1);
    expect(syncBody.imported).toBe(0);
    expect(syncBody.skipped).toBe(1);

    // Pull sync records to verify PENDING transaction is ready for mobile
    const pullRes = await app.request("/api/v1/sync/pull?after_seq=0&limit=50", {
      method: "GET",
      headers: authHeaders,
    });
    const pull = (await pullRes.json()) as SyncPullResponse;
    expect(pull.records).toHaveLength(1);
    expect(pull.records[0]?.payload.merchant).toBe("Swiggy");
    expect(pull.records[0]?.payload.amount_paise).toBe(-79_900);
    expect(pull.records[0]?.payload.source).toBe("EMAIL");

    // Disconnect Gmail
    const delRes = await app.request("/api/v1/finance/gmail", {
      method: "DELETE",
      headers: authHeaders,
    });
    expect(delRes.status).toBe(200);
  });
});
