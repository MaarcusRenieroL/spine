import { describe, expect, it } from "vitest";
import {
  compareBuilds,
  isUpdateAvailable,
  parseLatestRelease,
  parseReleaseAssetName,
} from "./app-update";

describe("app-update", () => {
  it("parses valid release APK asset names", () => {
    expect(parseReleaseAssetName("spine-v1.2.3-build42.apk")).toEqual({
      versionName: "1.2.3",
      build: 42,
    });
    expect(parseReleaseAssetName("spine-v1.2.3.apk")).toBeNull();
    expect(parseReleaseAssetName("checksums.txt")).toBeNull();
  });

  it("compares semantic versions and build numbers", () => {
    expect(
      compareBuilds({ versionName: "1.1.0", build: 1 }, { versionName: "1.0.9", build: 99 }),
    ).toBeGreaterThan(0);
    expect(
      compareBuilds({ versionName: "1.0.0", build: 12 }, { versionName: "1.0.0", build: 11 }),
    ).toBe(1);
    expect(
      compareBuilds({ versionName: "1.0.0", build: 11 }, { versionName: "1.0.0", build: 11 }),
    ).toBe(0);
    expect(
      isUpdateAvailable({ versionName: "1.0.1", build: 1 }, { versionName: "1.0.0", build: 50 }),
    ).toBe(true);
    expect(
      isUpdateAvailable({ versionName: "1.0.0", build: 5 }, { versionName: "1.0.0", build: 5 }),
    ).toBe(false);
  });

  it("extracts the matching APK asset from a GitHub release payload", () => {
    const release = parseLatestRelease({
      tag_name: "v1.2.0-build15",
      html_url: "https://github.com/MaarcusRenieroL/spine/releases/tag/v1.2.0-build15",
      body: "Bug fixes",
      published_at: "2026-12-17T00:00:00Z",
      assets: [
        {
          name: "spine-v1.2.0-build15.apk.sha256",
          browser_download_url: "https://example.com/a.sha256",
        },
        {
          name: "spine-v1.2.0-build15.apk",
          browser_download_url:
            "https://github.com/MaarcusRenieroL/spine/releases/download/v1.2.0-build15/spine-v1.2.0-build15.apk",
        },
      ],
    });

    expect(release).toEqual({
      versionName: "1.2.0",
      build: 15,
      tag: "v1.2.0-build15",
      htmlUrl: "https://github.com/MaarcusRenieroL/spine/releases/tag/v1.2.0-build15",
      downloadUrl:
        "https://github.com/MaarcusRenieroL/spine/releases/download/v1.2.0-build15/spine-v1.2.0-build15.apk",
      notes: "Bug fixes",
      publishedAtMs: Date.parse("2026-12-17T00:00:00Z"),
    });
  });
});
