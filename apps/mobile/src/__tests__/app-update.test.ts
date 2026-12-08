import { describe, expect, it } from "vitest";
import {
  compareBuilds,
  fetchLatestRelease,
  isUpdateAvailable,
  parseLatestRelease,
  parseReleaseAssetName,
} from "../lib/app-update";

describe("app update discovery", () => {
  it("parses the asset name the build script produces", () => {
    expect(parseReleaseAssetName("spine-v1.0.0-build1.apk")).toEqual({
      versionName: "1.0.0",
      build: 1,
    });
    expect(parseReleaseAssetName("spine-v1.2.10-build37.apk")).toEqual({
      versionName: "1.2.10",
      build: 37,
    });
  });

  it("ignores assets that are not release APKs", () => {
    expect(parseReleaseAssetName("spine-v1.0.0-build1.apk.sha256")).toBeNull();
    expect(parseReleaseAssetName("notes.md")).toBeNull();
    expect(parseReleaseAssetName("spine-debug.apk")).toBeNull();
  });

  it("orders builds by version then build number", () => {
    const current = { versionName: "1.0.0", build: 1 };
    expect(compareBuilds({ versionName: "1.0.0", build: 1 }, current)).toBe(0);
    expect(compareBuilds({ versionName: "1.0.0", build: 2 }, current)).toBeGreaterThan(0);
    expect(compareBuilds({ versionName: "1.0.1", build: 0 }, current)).toBeGreaterThan(0);
    expect(compareBuilds({ versionName: "0.9.9", build: 99 }, current)).toBeLessThan(0);
    expect(isUpdateAvailable({ versionName: "1.0.0", build: 1 }, current)).toBe(false);
    expect(isUpdateAvailable({ versionName: "1.0.0", build: 2 }, current)).toBe(true);
  });

  it("reads the release from its APK asset", () => {
    const release = parseLatestRelease({
      tag_name: "v1.0.0-build2",
      html_url: "https://github.com/x/y/releases/tag/v1.0.0-build2",
      body: "fixes",
      published_at: "2026-12-08T03:00:00Z",
      assets: [
        {
          name: "spine-v1.0.0-build2.apk.sha256",
          browser_download_url: "https://example.test/sha",
        },
        { name: "spine-v1.0.0-build2.apk", browser_download_url: "https://example.test/apk" },
      ],
    });

    expect(release).toMatchObject({
      versionName: "1.0.0",
      build: 2,
      tag: "v1.0.0-build2",
      downloadUrl: "https://example.test/apk",
      notes: "fixes",
    });
  });

  it("returns null when the release has no APK asset", () => {
    expect(parseLatestRelease({ tag_name: "v1.0.0-build2", assets: [] })).toBeNull();
  });

  it("treats a missing release as no update instead of throwing", async () => {
    const notFound = (async () => new Response("{}", { status: 404 })) as unknown as typeof fetch;
    await expect(fetchLatestRelease(notFound)).resolves.toBeNull();
  });

  it("parses a successful GitHub response", async () => {
    const ok = (async () =>
      new Response(
        JSON.stringify({
          tag_name: "v1.0.0-build3",
          html_url: "https://example.test/rel",
          assets: [{ name: "spine-v1.0.0-build3.apk", browser_download_url: "https://a.test/b" }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as unknown as typeof fetch;

    const release = await fetchLatestRelease(ok);
    expect(release?.build).toBe(3);
    expect(release?.downloadUrl).toBe("https://a.test/b");
  });
});
