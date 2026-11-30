import { describe, expect, it, vi } from "vitest";
import type { AppRelease } from "./app-update";
import {
  type AppUpdaterDeps,
  type UpdateInstallState,
  createAppUpdater,
  isValidApkDownloadUrl,
} from "./app-updater";

const SAMPLE_RELEASE: AppRelease = {
  versionName: "1.2.0",
  build: 15,
  tag: "v1.2.0-build15",
  htmlUrl: "https://github.com/MaarcusRenieroL/spine/releases/tag/v1.2.0-build15",
  downloadUrl:
    "https://github.com/MaarcusRenieroL/spine/releases/download/v1.2.0-build15/spine-v1.2.0-build15.apk",
  notes: "",
  publishedAtMs: 0,
};

function makeDeps(overrides?: Partial<AppUpdaterDeps>): AppUpdaterDeps {
  return {
    platform: "android",
    cacheDirectory: "file:///cache/",
    hasNativeApkInstaller: () => true,
    canRequestPackageInstalls: () => true,
    openUnknownSourcesSettings: vi.fn(async () => true),
    installApk: vi.fn(async () => true),
    openUrl: vi.fn(async () => undefined),
    getInfoAsync: vi.fn(async () => ({ exists: false })),
    makeDirectoryAsync: vi.fn(async () => undefined),
    readDirectoryAsync: vi.fn(async () => []),
    deleteAsync: vi.fn(async () => undefined),
    getContentUriAsync: vi.fn(async (uri) => `content://com.spine.app.fileprovider/${uri}`),
    downloadFile: vi.fn(async (_url, fileUri, onProgress) => {
      onProgress({ totalBytesWritten: 50, totalBytesExpectedToWrite: 100 });
      onProgress({ totalBytesWritten: 100, totalBytesExpectedToWrite: 100 });
      return { uri: fileUri, status: 200 };
    }),
    ...overrides,
  };
}

describe("isValidApkDownloadUrl", () => {
  it("accepts HTTPS APK URLs and rejects others", () => {
    expect(isValidApkDownloadUrl(SAMPLE_RELEASE.downloadUrl)).toBe(true);
    expect(isValidApkDownloadUrl("https://example.com/app.apk?token=1")).toBe(true);
    expect(isValidApkDownloadUrl("http://example.com/app.apk")).toBe(false);
    expect(isValidApkDownloadUrl("https://example.com/release")).toBe(false);
    expect(isValidApkDownloadUrl(null)).toBe(false);
  });
});

describe("createAppUpdater", () => {
  it("downloads APK, cleans older cached APKs, and launches native installer", async () => {
    let existsAfterDownload = false;
    const deleteAsync = vi.fn(async () => undefined);
    const installApk = vi.fn(async () => true);

    const deps = makeDeps({
      readDirectoryAsync: vi.fn(async () => [
        "spine-v1.1.0-build10.apk",
        "spine-v1.2.0-build15.apk",
      ]),
      deleteAsync,
      installApk,
      getInfoAsync: vi.fn(async () =>
        existsAfterDownload ? { exists: true, size: 1024 } : { exists: false },
      ),
      downloadFile: vi.fn(async (_url, fileUri, onProgress) => {
        onProgress({ totalBytesWritten: 512, totalBytesExpectedToWrite: 1024 });
        existsAfterDownload = true;
        return { uri: fileUri, status: 200 };
      }),
    });

    const states: UpdateInstallState[] = [];
    const updater = createAppUpdater(deps);
    const outcome = await updater.downloadAndInstallRelease(SAMPLE_RELEASE, (s) => states.push(s));

    expect(outcome).toBe("installing");
    expect(deleteAsync).toHaveBeenCalledWith(
      "file:///cache/spine-updates/spine-v1.1.0-build10.apk",
      {
        idempotent: true,
      },
    );
    expect(installApk).toHaveBeenCalledWith(
      "content://com.spine.app.fileprovider/file:///cache/spine-updates/spine-v1.2.0-build15.apk",
    );
    expect(states.some((s) => s.status === "downloading" && s.progress === 50)).toBe(true);
    expect(states.at(-1)?.status).toBe("installing");
  });

  it("reuses already-downloaded APK without re-downloading", async () => {
    const downloadFile = vi.fn(async () => null);
    const installApk = vi.fn(async () => true);
    const deps = makeDeps({
      getInfoAsync: vi.fn(async () => ({ exists: true, size: 2048 })),
      downloadFile,
      installApk,
    });

    const updater = createAppUpdater(deps);
    const outcome = await updater.downloadAndInstallRelease(SAMPLE_RELEASE, () => undefined);

    expect(outcome).toBe("installing");
    expect(downloadFile).not.toHaveBeenCalled();
    expect(installApk).toHaveBeenCalledTimes(1);
  });

  it("opens Unknown Sources settings when permission is missing and resumes install afterward", async () => {
    let permissionGranted = false;
    const openUnknownSourcesSettings = vi.fn(async () => true);
    const installApk = vi.fn(async () => true);

    const deps = makeDeps({
      getInfoAsync: vi.fn(async () => ({ exists: true, size: 2048 })),
      canRequestPackageInstalls: () => permissionGranted,
      openUnknownSourcesSettings,
      installApk,
    });

    const states: UpdateInstallState[] = [];
    const updater = createAppUpdater(deps);
    const outcome = await updater.downloadAndInstallRelease(SAMPLE_RELEASE, (s) => states.push(s));

    expect(outcome).toBe("awaiting_permission");
    expect(openUnknownSourcesSettings).toHaveBeenCalledTimes(1);
    expect(installApk).not.toHaveBeenCalled();

    const last = states.at(-1);
    expect(last?.status).toBe("awaiting_permission");
    if (last?.status !== "awaiting_permission") return;

    permissionGranted = true;
    const resumeOutcome = await updater.resumePendingApkInstall(last.localUri, (s) =>
      states.push(s),
    );
    expect(resumeOutcome).toBe("installing");
    expect(installApk).toHaveBeenCalledTimes(1);
  });

  it("cleans up partial file and emits error when download fails", async () => {
    const deleteAsync = vi.fn(async () => undefined);
    const deps = makeDeps({
      deleteAsync,
      downloadFile: vi.fn(async (_url, fileUri) => ({ uri: fileUri, status: 502 })),
    });

    const states: UpdateInstallState[] = [];
    const updater = createAppUpdater(deps);
    const outcome = await updater.downloadAndInstallRelease(SAMPLE_RELEASE, (s) => states.push(s));

    expect(outcome).toBe("error");
    expect(deleteAsync).toHaveBeenCalledWith(
      "file:///cache/spine-updates/spine-v1.2.0-build15.apk",
      {
        idempotent: true,
      },
    );
    expect(states.at(-1)).toEqual({
      status: "error",
      message: "Download failed (HTTP 502).",
    });
  });

  it("falls back to opening the release URL on non-Android platforms", async () => {
    const openUrl = vi.fn(async () => undefined);
    const deps = makeDeps({
      platform: "ios",
      openUrl,
    });

    const updater = createAppUpdater(deps);
    const outcome = await updater.downloadAndInstallRelease(SAMPLE_RELEASE, () => undefined);

    expect(outcome).toBe("fallback");
    expect(openUrl).toHaveBeenCalledWith(SAMPLE_RELEASE.downloadUrl);
  });
});
