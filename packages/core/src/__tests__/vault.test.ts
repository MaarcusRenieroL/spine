import { encryptDualLayer, randomBytes } from "@spine/crypto";
import { describe, expect, it } from "vitest";
import { LocalDatabase, initLocalDatabase } from "../sqlite/index.js";
import { NodeSqliteExecutor } from "../testing/node-sqlite-executor.js";
import {
  VaultService,
  analyzeVaultHealth,
  buildWifiQrPayload,
  classifyPasswordStrength,
  computeLiveTotp,
  generatePassphrase,
  generatePassword,
  generatePin,
  parseTotpInput,
} from "../vault/index.js";

async function setupLocalDb(): Promise<LocalDatabase> {
  const executor = new NodeSqliteExecutor(":memory:");
  await initLocalDatabase(executor);
  return new LocalDatabase(executor);
}

describe("Vault Core Engine", () => {
  it("encrypts/decrypts items, keeps secrets out of FTS5, and tracks password history", async () => {
    const db = await setupLocalDb();
    const vault = new VaultService(db);
    const dek = randomBytes(32);

    const created = await vault.createItem(dek, {
      item_type: "LOGIN",
      travel_hidden: true,
      secret: {
        title: "Bank Portal",
        username: "maarcus",
        password: "InitialPassword#2026!",
        urls: ["https://bank.example.com"],
        notes: "SuperSecretNoteToken999",
      },
    });

    expect(created.secret.title).toBe("Bank Portal");
    expect(created.secret.password).toBe("InitialPassword#2026!");

    // Encrypted entities must never be indexed into local_search_fts.
    const ftsHits = await db.searchFts("Bank");
    expect(ftsHits).toHaveLength(0);
    const ftsSecretHits = await db.searchFts("SuperSecretNoteToken999");
    expect(ftsSecretHits).toHaveLength(0);

    // Travel Mode hides travel_hidden items.
    const visibleNormal = await vault.listItems(dek, { travelMode: false });
    expect(visibleNormal).toHaveLength(1);
    const visibleTravel = await vault.listItems(dek, { travelMode: true });
    expect(visibleTravel).toHaveLength(0);

    // Rotate password and verify history archival.
    const rotated = await vault.rotatePassword(dek, created.id, "RotatedStrong#2026!!", 90);
    expect(rotated.secret.password).toBe("RotatedStrong#2026!!");
    expect(rotated.rotation_due_at_ms).not.toBeNull();

    const history = await vault.getItemHistory(dek, created.id);
    expect(history).toHaveLength(1);
    expect(history[0]?.secret.previous_password).toBe("InitialPassword#2026!");
    expect(history[0]?.secret.reason).toBe("rotated");
  });

  it("imports Bitwarden-style and Spine JSON logins", async () => {
    const db = await setupLocalDb();
    const vault = new VaultService(db);
    const dek = randomBytes(32);

    const bitwardenExport = JSON.stringify({
      items: [
        {
          name: "GitHub",
          favorite: true,
          login: {
            username: "maarcus",
            password: "VeryStrongPassword!123",
            totp: "JBSWY3DPEHPK3PXP",
            uris: [{ uri: "https://github.com" }],
          },
        },
        {
          name: "EmptySkipped",
          login: {},
        },
      ],
    });

    const result = await vault.importLoginsJson(dek, bitwardenExport);
    expect(result).toEqual({ imported: 1, skipped: 1 });

    const items = await vault.listItems(dek);
    expect(items).toHaveLength(1);
    expect(items[0]?.secret.title).toBe("GitHub");
    expect(items[0]?.is_favorite).toBe(true);
    expect(items[0]?.secret.totp_secret).toBe("JBSWY3DPEHPK3PXP");
  });

  it("generates unbiased passwords, passphrases, and PINs", () => {
    const pw = generatePassword({
      length: 24,
      uppercase: true,
      lowercase: true,
      digits: true,
      symbols: true,
      excludeAmbiguous: true,
    });
    expect(pw).toHaveLength(24);
    expect(pw).not.toMatch(/[Il1O0]/);
    expect(classifyPasswordStrength(pw).bits).toBeGreaterThanOrEqual(80);

    const phrase = generatePassphrase({ wordCount: 5, separator: "-", capitalize: true });
    expect(phrase.split("-")).toHaveLength(5);

    const pin = generatePin(6);
    expect(pin).toMatch(/^\d{6}$/);
  });

  it("parses otpauth URIs, computes live TOTP, and formats Wi-Fi QR payloads", () => {
    const parsed = parseTotpInput(
      "otpauth://totp/Spine:owner@spine.local?secret=JBSWY3DPEHPK3PXP&issuer=Spine&period=30&digits=6",
    );
    expect(parsed.secret).toBe("JBSWY3DPEHPK3PXP");
    expect(parsed.issuer).toBe("Spine");
    expect(parsed.account).toBe("owner@spine.local");

    const live = computeLiveTotp("JBSWY3DPEHPK3PXP", 1_700_000_000_000);
    expect(live.code).toMatch(/^\d{6}$/);
    expect(live.remainingSecs).toBeGreaterThan(0);
    expect(live.remainingSecs).toBeLessThanOrEqual(30);

    const wifi = buildWifiQrPayload({ ssid: "SpineNet", password: "secret", security: "WPA" });
    expect(wifi).toBe("WIFI:T:WPA;S:SpineNet;P:secret;;");
  });

  it("computes Watchtower health score and findings", async () => {
    const db = await setupLocalDb();
    const vault = new VaultService(db);
    const dek = randomBytes(32);
    const now = Date.now();

    await vault.createItem(dek, {
      item_type: "LOGIN",
      secret: {
        title: "Site A",
        username: "u1",
        password: "123",
        urls: ["http://insecure.example.com"],
      },
    });
    await vault.createItem(dek, {
      item_type: "LOGIN",
      secret: {
        title: "Site B",
        username: "u2",
        password: "123",
      },
    });
    await vault.createItem(dek, {
      item_type: "DOCUMENT",
      expires_at_ms: now - 1000,
      secret: {
        title: "Expired Passport",
        document_kind: "Passport",
        document_number: "X12345",
      },
    });

    const items = await vault.listItems(dek);
    const report = analyzeVaultHealth(items, now);
    expect(report.score).toBeLessThan(50);
    expect(report.counts.critical).toBeGreaterThanOrEqual(4);
    expect(report.findings.some((f) => f.kind === "weak_password")).toBe(true);
    expect(report.findings.some((f) => f.kind === "reused_password")).toBe(true);
    expect(report.findings.some((f) => f.kind === "insecure_http")).toBe(true);
    expect(report.findings.some((f) => f.kind === "expired_item")).toBe(true);
    expect(report.findings.some((f) => f.kind === "missing_2fa")).toBe(true);

    // Sanity check: encryptDualLayer direct usage still works with AAD
    const env = encryptDualLayer(dek, "ok", "vault_item:test");
    expect(env.aad_context).toBe("vault_item:test");
  });
});
