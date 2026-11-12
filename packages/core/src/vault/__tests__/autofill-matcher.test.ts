import { describe, expect, it } from "vitest";
import {
  isStrictDomainMatch,
  matchVaultItemsForAutofill,
  normalizeAutofillDomain,
} from "../autofill-matcher.js";
import type { DecryptedVaultItem } from "../vault-service.js";

function makeItem(
  id: string,
  item_type: DecryptedVaultItem["item_type"],
  secret: Partial<DecryptedVaultItem["secret"]> & { title: string },
): DecryptedVaultItem {
  return {
    id,
    item_type,
    is_favorite: false,
    travel_hidden: false,
    expires_at_ms: null,
    rotation_due_at_ms: null,
    created_at_ms: 1,
    updated_at_ms: 1,
    secret: {
      vault_name: "Personal",
      tags: [],
      notes: "",
      custom_fields: [],
      rotation_interval_days: null,
      password_updated_at_ms: null,
      ...secret,
    },
  };
}

describe("autofill-matcher", () => {
  it("normalizes domains and rejects userinfo phishing or bare suffixes", () => {
    expect(normalizeAutofillDomain("https://www.GitHub.com:443/login")).toBe("github.com");
    expect(normalizeAutofillDomain("app.example.com/path")).toBe("app.example.com");
    expect(normalizeAutofillDomain("https://github.com@evil.com")).toBeNull();
    expect(normalizeAutofillDomain("co.in")).toBeNull();
    expect(normalizeAutofillDomain("localhost")).toBeNull();
  });

  it("enforces strict anti-phishing domain boundaries", () => {
    expect(isStrictDomainMatch("https://github.com", "github.com")).toBe(true);
    expect(isStrictDomainMatch("https://github.com", "gist.github.com")).toBe(true);
    expect(isStrictDomainMatch("https://github.com", "evil-github.com")).toBe(false);
    expect(isStrictDomainMatch("https://github.com", "github.com.attacker.net")).toBe(false);
    expect(isStrictDomainMatch("https://app.github.com", "github.com")).toBe(false);
  });

  it("matches LOGIN by exact package, exact domain, subdomain, plus CARD and IDENTITY", () => {
    const items: DecryptedVaultItem[] = [
      makeItem("login-sub", "LOGIN", {
        title: "GitHub",
        username: "octocat",
        password: "pw1",
        urls: ["https://github.com"],
        totp_secret: "JBSWY3DPEHPK3PXP",
      }),
      makeItem("login-pkg", "LOGIN", {
        title: "GitHub App",
        email: "dev@example.com",
        password: "pw2",
        app_ids: ["com.github.android"],
      }),
      makeItem("login-evil", "LOGIN", {
        title: "Phish",
        username: "bad",
        password: "pw3",
        urls: ["https://evil-github.com"],
      }),
      makeItem("card-1", "CARD", {
        title: "HDFC Millennia",
        card_number: "4111111111111111",
        exp_month: "4",
        exp_year: "2029",
        cvv: "123",
      }),
      makeItem("id-1", "IDENTITY", {
        title: "Primary ID",
        full_name: "Asha Rao",
        email: "asha@example.com",
        phone: "+919876543210",
      }),
    ];

    const results = matchVaultItemsForAutofill(items, {
      domain: "gist.github.com",
      androidPackage: "com.github.android",
    });

    expect(results.map((r) => [r.id, r.matchStrength])).toEqual([
      ["login-pkg", "exact_package"],
      ["login-sub", "subdomain"],
      ["card-1", "generic"],
      ["id-1", "generic"],
    ]);
    expect(results[1]?.totpSecret).toBe("JBSWY3DPEHPK3PXP");
    expect(results[2]?.cardExpiry).toBe("04/29");
    expect(results[3]?.identityName).toBe("Asha Rao");
  });
});
