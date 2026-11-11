import { afterEach, describe, expect, it } from "vitest";
import { loadServerConfig } from "../config.js";
import { createApp } from "../index.js";
import { WorkerRegistry } from "../workers/index.js";

describe("@spine/server", () => {
  const prevRedirect = process.env.GMAIL_REDIRECT_URI;
  const prevCallback = process.env.GMAIL_CALLBACK_URL;

  afterEach(() => {
    if (prevRedirect === undefined) Reflect.deleteProperty(process.env, "GMAIL_REDIRECT_URI");
    else process.env.GMAIL_REDIRECT_URI = prevRedirect;
    if (prevCallback === undefined) Reflect.deleteProperty(process.env, "GMAIL_CALLBACK_URL");
    else process.env.GMAIL_CALLBACK_URL = prevCallback;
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
});
