import { describe, expect, it } from "vitest";
import { localSyncOutboxSqlite, processedMutationsPg } from "../index.js";

describe("@spine/db", () => {
  it("defines SQLite and PostgreSQL sync tables", () => {
    expect(localSyncOutboxSqlite).toBeDefined();
    expect(processedMutationsPg).toBeDefined();
  });
});
