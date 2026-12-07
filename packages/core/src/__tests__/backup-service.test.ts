import {
  CareerCrmService,
  LocalDatabase,
  exportEncryptedSpineBackup,
  initLocalDatabase,
  restoreEncryptedSpineBackup,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { randomBytes } from "@spine/crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe(".spinebackup encrypted export & restore", () => {
  let exec1: NodeSqliteExecutor;
  let exec2: NodeSqliteExecutor;
  let db1: LocalDatabase;
  let db2: LocalDatabase;

  beforeEach(async () => {
    exec1 = new NodeSqliteExecutor(":memory:");
    exec2 = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(exec1);
    await initLocalDatabase(exec2);
    db1 = new LocalDatabase(exec1);
    db2 = new LocalDatabase(exec2);
  });

  afterEach(async () => {
    await exec1.close();
    await exec2.close();
  });

  it("round-trips encrypted backup into a fresh database and rejects wrong DEK", async () => {
    const dek = randomBytes(32);
    const wrongDek = randomBytes(32);
    const crm1 = new CareerCrmService(db1);
    await crm1.createContact({ name: "Maarcus" });
    await crm1.createJobApp({ company: "Google", role: "SWE" });

    const { archiveText, totalRecords } = await exportEncryptedSpineBackup(db1, dek);
    expect(totalRecords).toBe(2);

    await expect(restoreEncryptedSpineBackup(db2, wrongDek, archiveText)).rejects.toThrow();

    const { restoredCount } = await restoreEncryptedSpineBackup(db2, dek, archiveText);
    expect(restoredCount).toBe(2);

    const crm2 = new CareerCrmService(db2);
    expect(await crm2.listContacts()).toHaveLength(1);
    expect(await crm2.listJobApps()).toHaveLength(1);
  });
});
