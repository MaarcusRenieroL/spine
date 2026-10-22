import { describe, expect, it } from "vitest";
import { createAccountScopeId, normalizeServerUrl } from "../lib/account-scope";

describe("account-scoped local storage", () => {
  it("normalizes equivalent server URLs", () => {
    expect(normalizeServerUrl("https://spine.example/")).toBe("https://spine.example");
    expect(normalizeServerUrl(" https://spine.example/// ")).toBe("https://spine.example");
  });

  it("isolates the same user across different servers", () => {
    const first = createAccountScopeId({ serverUrl: "https://one.example", userId: "user-1" });
    const second = createAccountScopeId({ serverUrl: "https://two.example", userId: "user-1" });
    expect(first).not.toBe(second);
  });

  it("does not collapse case-sensitive server paths", () => {
    const first = createAccountScopeId({
      serverUrl: "https://spine.example/Api",
      userId: "user-1",
    });
    const second = createAccountScopeId({
      serverUrl: "https://spine.example/api",
      userId: "user-1",
    });
    expect(first).not.toBe(second);
  });

  it("isolates different users on the same server", () => {
    const first = createAccountScopeId({ serverUrl: "https://spine.example", userId: "user-1" });
    const second = createAccountScopeId({ serverUrl: "https://spine.example", userId: "user-2" });
    expect(first).not.toBe(second);
  });

  it("is stable for the same account and server", () => {
    const scope = { serverUrl: "https://spine.example/", userId: "user-1" };
    expect(createAccountScopeId(scope)).toBe(createAccountScopeId(scope));
    expect(createAccountScopeId(scope)).toMatch(/^[a-f0-9]{64}$/);
  });
});
