import {
  canRequestPackageInstalls,
  hasNativeApkInstaller,
  installApk,
  openUnknownSourcesSettings,
} from "../../modules/spine-system-hooks";
import type { AppRelease } from "./app-update";

export type UpdateInstallState =
  | { status: "idle" }
  | { status: "downloading"; progress: number; downloadedBytes: number; totalBytes: number }
  | { status: "awaiting_permission"; localUri: string }
  | { status: "installing"; localUri: string }
  | { status: "error"; message: string };

export type UpdateInstallOutcome = "fallback" | "awaiting_permission" | "installing" | "error";

export interface UpdaterFileInfo {
  exists: boolean;
  size?: number;
}

export interface UpdaterDownloadProgress {
  totalBytesWritten: number;
  totalBytesExpectedToWrite: number;
}

export interface UpdaterDownloadResult {
  uri: string;
  status: number;
}

export interface AppUpdaterDeps {
  platform: string;
  cacheDirectory: string | null;
  hasNativeApkInstaller: () => boolean;
  canRequestPackageInstalls: () => boolean;
  openUnknownSourcesSettings: () => Promise<boolean>;
  installApk: (contentUri: string) => Promise<boolean>;
  openUrl: (url: string) => Promise<unknown>;
  getInfoAsync: (uri: string) => Promise<UpdaterFileInfo>;
  makeDirectoryAsync: (uri: string, options?: { intermediates?: boolean }) => Promise<void>;
  readDirectoryAsync: (uri: string) => Promise<string[]>;
  deleteAsync: (uri: string, options?: { idempotent?: boolean }) => Promise<void>;
  getContentUriAsync: (uri: string) => Promise<string>;
  downloadFile: (
    url: string,
    fileUri: string,
    onProgress: (progress: UpdaterDownloadProgress) => void,
  ) => Promise<UpdaterDownloadResult | null>;
}

const APK_URL_PATTERN = /^https:\/\/[^\s?#]+\.apk(?:[?#].*)?$/i;

export function isValidApkDownloadUrl(url: string | null): url is string {
  return typeof url === "string" && APK_URL_PATTERN.test(url);
}

function getDefaultDeps(): AppUpdaterDeps {
  // Lazy-require native-coupled packages so Node/Vitest tests stay isolated from RN Flow syntax.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { Linking, Platform } = require("react-native") as typeof import("react-native");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const FileSystem = require("expo-file-system") as typeof import("expo-file-system");

  return {
    platform: Platform.OS,
    cacheDirectory: FileSystem.cacheDirectory ?? null,
    hasNativeApkInstaller,
    canRequestPackageInstalls,
    openUnknownSourcesSettings,
    installApk,
    openUrl: (url) => Linking.openURL(url),
    getInfoAsync: (uri) => FileSystem.getInfoAsync(uri),
    makeDirectoryAsync: (uri, options) => FileSystem.makeDirectoryAsync(uri, options),
    readDirectoryAsync: (uri) => FileSystem.readDirectoryAsync(uri),
    deleteAsync: (uri, options) => FileSystem.deleteAsync(uri, options),
    getContentUriAsync: (uri) => FileSystem.getContentUriAsync(uri),
    downloadFile: async (url, fileUri, onProgress) => {
      const resumable = FileSystem.createDownloadResumable(url, fileUri, {}, (data) => {
        onProgress({
          totalBytesWritten: data.totalBytesWritten,
          totalBytesExpectedToWrite: data.totalBytesExpectedToWrite,
        });
      });
      const result = await resumable.downloadAsync();
      if (!result) return null;
      return { uri: result.uri, status: result.status };
    },
  };
}

function computeProgress(written: number, expected: number): number {
  if (expected <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((written / expected) * 100)));
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  return fallback;
}

function isCompleteDeps(deps: Partial<AppUpdaterDeps> | undefined): deps is AppUpdaterDeps {
  return Boolean(
    deps &&
      deps.platform !== undefined &&
      deps.cacheDirectory !== undefined &&
      deps.hasNativeApkInstaller &&
      deps.canRequestPackageInstalls &&
      deps.openUnknownSourcesSettings &&
      deps.installApk &&
      deps.openUrl &&
      deps.getInfoAsync &&
      deps.makeDirectoryAsync &&
      deps.readDirectoryAsync &&
      deps.deleteAsync &&
      deps.getContentUriAsync &&
      deps.downloadFile,
  );
}

export function createAppUpdater(depsOverride?: Partial<AppUpdaterDeps>) {
  const resolveDeps = (): AppUpdaterDeps => {
    if (isCompleteDeps(depsOverride)) return depsOverride;
    return {
      ...getDefaultDeps(),
      ...depsOverride,
    };
  };

  async function launchInstaller(
    deps: AppUpdaterDeps,
    localUri: string,
    onState: (state: UpdateInstallState) => void,
  ): Promise<UpdateInstallOutcome> {
    if (!deps.canRequestPackageInstalls()) {
      onState({ status: "awaiting_permission", localUri });
      await deps.openUnknownSourcesSettings();
      return "awaiting_permission";
    }

    onState({ status: "installing", localUri });
    try {
      const contentUri = await deps.getContentUriAsync(localUri);
      const launched = await deps.installApk(contentUri);
      if (!launched) {
        onState({
          status: "error",
          message: "Could not open Android package installer.",
        });
        return "error";
      }
      return "installing";
    } catch (error) {
      onState({
        status: "error",
        message: errorMessage(error, "Could not open Android package installer."),
      });
      return "error";
    }
  }

  async function downloadAndInstallRelease(
    release: AppRelease,
    onState: (state: UpdateInstallState) => void,
  ): Promise<UpdateInstallOutcome> {
    const deps = resolveDeps();

    if (
      deps.platform !== "android" ||
      !deps.hasNativeApkInstaller() ||
      !isValidApkDownloadUrl(release.downloadUrl) ||
      !deps.cacheDirectory
    ) {
      await deps.openUrl(release.downloadUrl ?? release.htmlUrl);
      onState({ status: "idle" });
      return "fallback";
    }

    const baseDir = deps.cacheDirectory.endsWith("/")
      ? deps.cacheDirectory
      : `${deps.cacheDirectory}/`;
    const updatesDir = `${baseDir}spine-updates/`;
    const targetFileName = `spine-v${release.versionName}-build${release.build}.apk`;
    const targetUri = `${updatesDir}${targetFileName}`;

    try {
      await deps.makeDirectoryAsync(updatesDir, { intermediates: true });
      const existingEntries = await deps.readDirectoryAsync(updatesDir);
      await Promise.all(
        existingEntries
          .filter((name) => name.endsWith(".apk") && name !== targetFileName)
          .map((name) => deps.deleteAsync(`${updatesDir}${name}`, { idempotent: true })),
      );
    } catch {
      // Directory cleanup is best-effort; proceed with download/install.
    }

    try {
      const cached = await deps.getInfoAsync(targetUri);
      const hasCachedApk = cached.exists && (cached.size ?? 0) > 0;

      if (!hasCachedApk) {
        onState({ status: "downloading", progress: 0, downloadedBytes: 0, totalBytes: 0 });
        const result = await deps.downloadFile(release.downloadUrl, targetUri, (progressData) => {
          onState({
            status: "downloading",
            progress: computeProgress(
              progressData.totalBytesWritten,
              progressData.totalBytesExpectedToWrite,
            ),
            downloadedBytes: progressData.totalBytesWritten,
            totalBytes: progressData.totalBytesExpectedToWrite,
          });
        });

        const downloadedInfo = await deps.getInfoAsync(targetUri);
        const validFile =
          result !== null &&
          result.status === 200 &&
          downloadedInfo.exists &&
          (downloadedInfo.size ?? 0) > 0;

        if (!validFile) {
          await deps.deleteAsync(targetUri, { idempotent: true }).catch(() => undefined);
          onState({
            status: "error",
            message:
              result && result.status !== 200
                ? `Download failed (HTTP ${result.status}).`
                : "Downloaded APK was empty or incomplete.",
          });
          return "error";
        }
      }
    } catch (error) {
      await deps.deleteAsync(targetUri, { idempotent: true }).catch(() => undefined);
      onState({
        status: "error",
        message: errorMessage(error, "Failed to download update."),
      });
      return "error";
    }

    return launchInstaller(deps, targetUri, onState);
  }

  async function resumePendingApkInstall(
    localUri: string,
    onState: (state: UpdateInstallState) => void,
  ): Promise<UpdateInstallOutcome> {
    const deps = resolveDeps();
    if (!deps.canRequestPackageInstalls()) {
      onState({ status: "awaiting_permission", localUri });
      return "awaiting_permission";
    }
    return launchInstaller(deps, localUri, onState);
  }

  return {
    downloadAndInstallRelease,
    resumePendingApkInstall,
  };
}

let defaultUpdater: ReturnType<typeof createAppUpdater> | null = null;

function getDefaultUpdater() {
  if (!defaultUpdater) {
    defaultUpdater = createAppUpdater();
  }
  return defaultUpdater;
}

export function downloadAndInstallRelease(
  release: AppRelease,
  onState: (state: UpdateInstallState) => void,
): Promise<UpdateInstallOutcome> {
  return getDefaultUpdater().downloadAndInstallRelease(release, onState);
}

export function resumePendingApkInstall(
  localUri: string,
  onState: (state: UpdateInstallState) => void,
): Promise<UpdateInstallOutcome> {
  return getDefaultUpdater().resumePendingApkInstall(localUri, onState);
}
