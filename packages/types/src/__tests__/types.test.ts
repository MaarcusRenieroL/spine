import { describe, expect, it } from "vitest";
import { SPINE_MODULES, SyncEntityTypeSchema } from "../index.js";

describe("@spine/types", () => {
  it("exports all core and domain modules and entity types", () => {
    expect(SPINE_MODULES).toHaveLength(18);
    expect(SyncEntityTypeSchema.safeParse("vault_item").success).toBe(true);
  });
});
