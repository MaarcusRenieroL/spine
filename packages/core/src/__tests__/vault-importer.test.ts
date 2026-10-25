import { describe, expect, it } from "vitest";
import { parseCsv, parseImportText } from "../vault/importer.js";

describe("vault importer", () => {
  it("parses quoted CSV fields, escaped quotes, and embedded commas", () => {
    const rows = parseCsv('name,url\n"Git, Hub","https://x.test"\n"Say ""hi""",\n');
    expect(rows).toEqual([
      ["name", "url"],
      ["Git, Hub", "https://x.test"],
      ['Say "hi"', ""],
    ]);
  });

  it("imports a Bitwarden JSON export", () => {
    const result = parseImportText(
      JSON.stringify({
        items: [
          {
            name: "GitHub",
            favorite: true,
            login: {
              username: "me",
              password: "secret",
              totp: "JBSWY3DPEHPK3PXP",
              uris: [{ uri: "https://github.com" }],
            },
            notes: "work",
          },
          { name: "Card", type: "card", card: { number: "4111" } },
        ],
      }),
    );

    expect(result.records).toEqual([
      {
        title: "GitHub",
        username: "me",
        password: "secret",
        urls: ["https://github.com"],
        totp: "JBSWY3DPEHPK3PXP",
        notes: "work",
        favorite: true,
      },
    ]);
    expect(result.skipped).toBe(1);
  });

  it("imports a Chrome browser CSV export", () => {
    const csv = "name,url,username,password,note\nGitHub,https://github.com,me,secret,\n";
    const result = parseImportText(csv);
    expect(result.records).toEqual([
      {
        title: "GitHub",
        username: "me",
        password: "secret",
        urls: ["https://github.com"],
        notes: "",
        favorite: false,
        totp: undefined,
      },
    ]);
  });

  it("imports a 1Password CSV export with OTPAuth", () => {
    const csv =
      "Title,Url,Username,Password,OTPAuth,Notes\n" +
      'GitHub,https://github.com,me,secret,"otpauth://totp/x?secret=ABC",work\n';
    const result = parseImportText(csv);
    expect(result.records[0]).toMatchObject({
      title: "GitHub",
      username: "me",
      password: "secret",
      totp: "otpauth://totp/x?secret=ABC",
    });
  });

  it("imports a Dashlane CSV export", () => {
    const csv =
      "username,username2,username3,title,password,note,url,category,otpSecret\n" +
      "me,,,GitHub,secret,,https://github.com,,ABC\n";
    const result = parseImportText(csv);
    expect(result.records[0]).toMatchObject({
      title: "GitHub",
      username: "me",
      password: "secret",
      urls: ["https://github.com"],
      totp: "ABC",
    });
  });

  it("skips Bitwarden non-login rows in CSV exports", () => {
    const csv =
      "folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp\n" +
      ",1,login,GitHub,,,0,https://github.com,me,secret,\n" +
      ",0,note,My Note,,,,,,,\n";
    const result = parseImportText(csv);
    expect(result.records).toHaveLength(1);
    expect(result.skipped).toBe(1);
  });

  it("returns nothing for an empty or unrecognized payload", () => {
    expect(parseImportText("   ")).toEqual({ records: [], skipped: 0 });
    expect(parseImportText("foo,bar")).toEqual({ records: [], skipped: 0 });
  });
});
