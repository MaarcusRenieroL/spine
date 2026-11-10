/**
 * Recursive name/substring search across the allowed read roots.
 *
 * Bounded on purpose: a runaway recursive walk of `~/Desktop/projects` with
 * `node_modules` inside it is a denial of service on the daemon, so the walk is
 * depth- and count-limited and skips heavy directories by name. The limit is a
 * hard stop, not a hint.
 */

import { readdir, stat } from "node:fs/promises";
import { join, relative } from "node:path";
import type { FileEntry } from "@spine/types";
import type { DaemonConfig } from "../core/config.js";
import { getFileEntry } from "./browse.js";

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  ".next",
  ".turbo",
  "coverage",
  ".venv",
  "venv",
  "__pycache__",
  "Pods",
  "DerivedData",
]);

export interface SearchLimits {
  maxDepth: number;
  maxEntriesScanned: number;
  maxResults: number;
}

export const DEFAULT_LIMITS: SearchLimits = {
  maxDepth: 6,
  maxEntriesScanned: 5000,
  maxResults: 50,
};

export interface SearchOptions {
  limits?: Partial<SearchLimits>;
}

export async function searchFiles(
  query: string,
  config: DaemonConfig,
  options: SearchOptions = {},
): Promise<FileEntry[]> {
  const limits = { ...DEFAULT_LIMITS, ...options.limits };
  const needle = query.trim().toLowerCase();
  if (!needle) return [];

  const results: FileEntry[] = [];
  let scanned = 0;
  let truncated = false;

  const walk = async (dir: string, depth: number): Promise<void> => {
    if (truncated || results.length >= limits.maxResults) return;
    if (depth > limits.maxDepth) return;

    let names: string[];
    try {
      names = await readdir(dir);
    } catch {
      return;
    }

    for (const name of names) {
      if (truncated || results.length >= limits.maxResults) return;
      scanned += 1;
      if (scanned > limits.maxEntriesScanned) {
        truncated = true;
        return;
      }

      const full = join(dir, name);
      let isDir = false;
      try {
        isDir = (await stat(full)).isDirectory();
      } catch {
        continue;
      }
      if (isDir) {
        if (SKIP_DIRS.has(name)) continue;
        await walk(full, depth + 1);
      } else if (name.toLowerCase().includes(needle)) {
        const entry = await getFileEntry(full, config);
        if (entry) results.push(entry);
      }
    }
  };

  for (const root of config.fileReadRoots) {
    if (results.length >= limits.maxResults) break;
    await walk(root, 0);
  }

  return results.slice(0, limits.maxResults);
}

/** Human-readable note when the walk was cut short, so the UI can say so. */
export function describeSearchCoverage(scanned: number, limits: SearchLimits): string {
  return scanned > limits.maxEntriesScanned
    ? `Search stopped after ${limits.maxEntriesScanned} entries — results are partial.`
    : `Searched ${scanned} entries.`;
}

export { relative };
