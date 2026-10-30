/**
 * Update discovery. The repository is public, so the app reads the latest
 * GitHub release anonymously — no token ships in the APK, and nothing about
 * the device is sent. A failed check is silent: updates are never required.
 */
const RELEASE_REPO = "MaarcusRenieroL/spine";
const GITHUB_API = "https://api.github.com";

/** Release assets are named by `scripts/build-android-apk.sh`. */
const ASSET_PATTERN = /^spine-v(\d+\.\d+\.\d+)-build(\d+)\.apk$/;

export interface AppBuild {
  /** Human-readable version, e.g. "1.0.0". */
  versionName: string;
  /** Android versionCode. */
  build: number;
}

export interface AppRelease extends AppBuild {
  tag: string;
  htmlUrl: string;
  downloadUrl: string | null;
  notes: string;
  publishedAtMs: number;
}

export function parseReleaseAssetName(name: string): AppBuild | null {
  const match = ASSET_PATTERN.exec(name);
  if (!match) return null;
  return { versionName: match[1] as string, build: Number(match[2]) };
}

/** Positive when `candidate` is newer than `current`. */
export function compareBuilds(candidate: AppBuild, current: AppBuild): number {
  const next = candidate.versionName.split(".").map(Number);
  const now = current.versionName.split(".").map(Number);
  for (let index = 0; index < 3; index += 1) {
    const diff = (next[index] ?? 0) - (now[index] ?? 0);
    if (diff !== 0) return diff;
  }
  return candidate.build - current.build;
}

export function isUpdateAvailable(latest: AppBuild, current: AppBuild): boolean {
  return compareBuilds(latest, current) > 0;
}

interface GithubReleaseJson {
  tag_name?: string;
  html_url?: string;
  body?: string | null;
  published_at?: string | null;
  assets?: { name?: string; browser_download_url?: string }[];
}

export function parseLatestRelease(json: GithubReleaseJson): AppRelease | null {
  for (const asset of json.assets ?? []) {
    const parsed = parseReleaseAssetName(asset.name ?? "");
    if (!parsed) continue;
    return {
      ...parsed,
      tag: json.tag_name ?? `v${parsed.versionName}-build${parsed.build}`,
      htmlUrl: json.html_url ?? "",
      downloadUrl: asset.browser_download_url ?? null,
      notes: json.body ?? "",
      publishedAtMs: json.published_at ? Date.parse(json.published_at) : 0,
    };
  }
  return null;
}

export async function fetchLatestRelease(
  fetchImpl: typeof fetch = fetch,
): Promise<AppRelease | null> {
  const res = await fetchImpl(`${GITHUB_API}/repos/${RELEASE_REPO}/releases/latest`, {
    headers: { accept: "application/vnd.github+json" },
  });
  if (!res.ok) return null;
  return parseLatestRelease((await res.json()) as GithubReleaseJson);
}
