import { describe, expect, it } from "vitest";
import { SpineApiClient } from "../index.js";
import { createSpineSessionStore } from "../state/index.js";

describe("@spine/api-client", () => {
  it("initializes API client and shared session store", () => {
    const client = new SpineApiClient("http://localhost:3000");
    expect(client).toBeDefined();

    const store = createSpineSessionStore();
    store.getState().setVaultUnlocked(true);
    expect(store.getState().isVaultUnlocked).toBe(true);
  });
});
