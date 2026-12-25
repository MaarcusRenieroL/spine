import { afterEach, describe, expect, it } from "vitest";
import { loadServerConfig } from "../config.js";
import { createApp } from "../index.js";
import { WorkerRegistry } from "../workers/index.js";

describe("@spine/server", () => {
  const prevRedirect = process.env.GMAIL_REDIRECT_URI;
  const prevCallback = process.env.GMAIL_CALLBACK_URL;
  const prevGmailClientId = process.env.GMAIL_CLIENT_ID;
  const prevGmailClientSecret = process.env.GMAIL_CLIENT_SECRET;
  const prevGcalClientId = process.env.SPINE_GCAL_CLIENT_ID;
  const prevGcalClientSecret = process.env.SPINE_GCAL_CLIENT_SECRET;
  const prevGcalRedirect = process.env.SPINE_GCAL_REDIRECT_URI;

  afterEach(() => {
    if (prevRedirect === undefined) Reflect.deleteProperty(process.env, "GMAIL_REDIRECT_URI");
    else process.env.GMAIL_REDIRECT_URI = prevRedirect;
    if (prevCallback === undefined) Reflect.deleteProperty(process.env, "GMAIL_CALLBACK_URL");
    else process.env.GMAIL_CALLBACK_URL = prevCallback;
    if (prevGmailClientId === undefined) Reflect.deleteProperty(process.env, "GMAIL_CLIENT_ID");
    else process.env.GMAIL_CLIENT_ID = prevGmailClientId;
    if (prevGmailClientSecret === undefined)
      Reflect.deleteProperty(process.env, "GMAIL_CLIENT_SECRET");
    else process.env.GMAIL_CLIENT_SECRET = prevGmailClientSecret;
    if (prevGcalClientId === undefined) Reflect.deleteProperty(process.env, "SPINE_GCAL_CLIENT_ID");
    else process.env.SPINE_GCAL_CLIENT_ID = prevGcalClientId;
    if (prevGcalClientSecret === undefined)
      Reflect.deleteProperty(process.env, "SPINE_GCAL_CLIENT_SECRET");
    else process.env.SPINE_GCAL_CLIENT_SECRET = prevGcalClientSecret;
    if (prevGcalRedirect === undefined)
      Reflect.deleteProperty(process.env, "SPINE_GCAL_REDIRECT_URI");
    else process.env.SPINE_GCAL_REDIRECT_URI = prevGcalRedirect;
  });

  it("serves /health and registers in-process workers", async () => {
    const app = createApp();
    const res = await app.request("/health");
    expect(res.status).toBe(200);
    const json = (await res.json()) as { status: string };
    expect(json.status).toBe("ok");

    const registry = new WorkerRegistry();
    expect(registry.listNames()).toEqual([]);
  });

  it("uses GMAIL_CALLBACK_URL when GMAIL_REDIRECT_URI is unset", () => {
    Reflect.deleteProperty(process.env, "GMAIL_REDIRECT_URI");
    process.env.GMAIL_CALLBACK_URL = "https://spine.example.com/api/v1/finance/gmail/callback";

    const cfg = loadServerConfig();
    expect(cfg.gmailRedirectUri).toBe("https://spine.example.com/api/v1/finance/gmail/callback");
  });

  it("treats empty-string Gmail redirect env vars as unset", () => {
    process.env.GMAIL_REDIRECT_URI = "";
    process.env.GMAIL_CALLBACK_URL = "https://spine.example.com/api/v1/finance/gmail/callback";
    expect(loadServerConfig().gmailRedirectUri).toBe(
      "https://spine.example.com/api/v1/finance/gmail/callback",
    );

    process.env.GMAIL_CALLBACK_URL = "";
    expect(loadServerConfig({ port: 4123 }).gmailRedirectUri).toBe(
      "http://localhost:4123/api/v1/finance/gmail/callback",
    );
  });

  it("falls back to GMAIL credentials and default redirect URI when SPINE_GCAL_* are empty strings", () => {
    process.env.GMAIL_CLIENT_ID = "shared-gmail-client";
    process.env.GMAIL_CLIENT_SECRET = "shared-gmail-secret";
    process.env.SPINE_GCAL_CLIENT_ID = "";
    process.env.SPINE_GCAL_CLIENT_SECRET = "";
    process.env.SPINE_GCAL_REDIRECT_URI = "";

    const cfg = loadServerConfig({ port: 4123 });
    expect(cfg.gcalClientId).toBe("shared-gmail-client");
    expect(cfg.gcalClientSecret).toBe("shared-gmail-secret");
    expect(cfg.gcalRedirectUri).toBe("http://localhost:4123/api/v1/calendar/gcal/callback");
  });
});
