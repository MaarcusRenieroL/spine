import {
  KnowledgeService,
  LocalDatabase,
  exportEncryptedSpineBackup,
  initLocalDatabase,
  restoreEncryptedSpineBackup,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { decryptDualLayer, encryptDualLayer, randomBytes } from "@spine/crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("SPINE-0.9.1 stress, FTS5 latency, and zero-knowledge crypto audit", () => {
  let exec: NodeSqliteExecutor;
  let execRestore: NodeSqliteExecutor;
  let db: LocalDatabase;
  let dbRestore: LocalDatabase;

  beforeEach(async () => {
    exec = new NodeSqliteExecutor(":memory:");
    execRestore = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(exec);
    await initLocalDatabase(execRestore);
    db = new LocalDatabase(exec);
    dbRestore = new LocalDatabase(execRestore);
  });

  afterEach(async () => {
    await exec.close();
    await execRestore.close();
  });

  it("handles 250+ entities with sub-200ms FTS5 search and full .spinebackup round-trip", async () => {
    const knowledge = new KnowledgeService(db);

    for (let i = 0; i < 250; i++) {
      await knowledge.createNote({
        title: `Architecture Note ${i}`,
        body_md:
          i === 199
            ? "Needle token: quantum_outbox_consensus_42"
            : `Standard local-first WAL note payload #${i}`,
        tags: ["stress", i % 2 === 0 ? "even" : "odd"],
      });
    }

    const t0 = performance.now();
    const hits = await knowledge.searchNotesFts("quantum_outbox_consensus_42");
    const elapsedMs = performance.now() - t0;

    expect(hits).toHaveLength(1);
    expect(elapsedMs).toBeLessThan(200);

    const dek = randomBytes(32);
    const { archiveText, totalRecords } = await exportEncryptedSpineBackup(db, dek);
    expect(totalRecords).toBe(250);

    const { restoredCount } = await restoreEncryptedSpineBackup(dbRestore, dek, archiveText);
    expect(restoredCount).toBe(250);
  });

  it("never indexes encrypted journal entries in plaintext FTS5 and rejects tampered ciphertext", async () => {
    const dek = randomBytes(32);
    const secretText = "ultra_secret_journal_phrase_991";
    const env = encryptDualLayer(dek, secretText, "spine:journal:2026-12-07");

    const knowledge = new KnowledgeService(db);
    await knowledge.upsertJournalEntry({
      entry_date: "2026-12-07",
      body_md: "",
      is_encrypted: true,
      encrypted_envelope_json: JSON.stringify(env),
    });

    const ftsHits = await db.searchFts(secretText);
    expect(ftsHits).toHaveLength(0);

    // Tamper AAD / ciphertext check
    expect(() => decryptDualLayer(dek, env, "spine:journal:2026-12-08")).toThrow();
    const tampered = { ...env, ciphertext_b64: `${env.ciphertext_b64.slice(0, -2)}AA` };
    expect(() => decryptDualLayer(dek, tampered, "spine:journal:2026-12-07")).toThrow();
  });
});
