/**
 * Directory listing for the file browser.
 *
 * Returns `{ currentDir, entries }` with entries sorted dirs-first then name,
 * each validated against `FileEntrySchema`.
 */

import { readdir, stat } from "node:fs/promises";
import { basename } from "node:path";
import { type FileEntry, FileEntrySchema } from "@spine/types";
import type { DaemonConfig } from "../core/config.js";
import { getMimeType } from "./mime.js";
import { resolveAndValidatePath } from "./paths.js";
import { classifySensitivity } from "./sensitive.js";

export interface BrowseResult {
  currentDir: string;
  entries: FileEntry[];
}

/**
 * List directory contents with sensitivity classification and MIME types.
 * Entries are sorted: directories first, then files, both alphabetically.
 */
export async function browseDirectory(
  requestedPath: string,
  config: DaemonConfig,
): Promise<BrowseResult> {
  // Validate and resolve the path
  const resolvedPath = await resolveAndValidatePath(requestedPath, config);

  // Read directory entries
  const dirents = await readdir(resolvedPath, { withFileTypes: true });

  // Build FileEntry for each entry
  const entries: FileEntry[] = await Promise.all(
    dirents.map(async (dirent) => {
      const fullPath = `${resolvedPath}/${dirent.name}`;
      let size = 0;
      let modifiedAt = new Date(0).toISOString();
      try {
        const stats = await stat(fullPath);
        if (!dirent.isDirectory()) size = stats.size;
        modifiedAt = stats.mtime.toISOString();
      } catch {
        // Broken symlink or unreadable entry should not crash directory listing
      }

      const sensitivity = classifySensitivity(fullPath, config);
      const mimeType = dirent.isDirectory() ? "inode/directory" : getMimeType(dirent.name);

      return {
        path: fullPath,
        name: dirent.name,
        size,
        isDir: dirent.isDirectory(),
        mimeType,
        isSensitive: sensitivity.isSensitive,
        modifiedAt,
      };
    }),
  );

  // Sort: directories first, then by name (case-insensitive)
  entries.sort((a, b) => {
    if (a.isDir !== b.isDir) {
      return a.isDir ? -1 : 1;
    }
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

  // Validate against schema
  const validatedEntries = entries.map((e) => FileEntrySchema.parse(e));

  return {
    currentDir: resolvedPath,
    entries: validatedEntries,
  };
}

/**
 * Get a single file entry (for file info endpoint).
 */
export async function getFileEntry(
  requestedPath: string,
  config: DaemonConfig,
): Promise<FileEntry> {
  const resolvedPath = await resolveAndValidatePath(requestedPath, config);
  const stats = await stat(resolvedPath);

  const sensitivity = classifySensitivity(resolvedPath, config);
  const mimeType = stats.isDirectory() ? "inode/directory" : getMimeType(basename(resolvedPath));

  const entry = {
    path: resolvedPath,
    name: basename(resolvedPath),
    size: stats.isDirectory() ? 0 : stats.size,
    isDir: stats.isDirectory(),
    mimeType,
    isSensitive: sensitivity.isSensitive,
    modifiedAt: stats.mtime.toISOString(),
  };

  return FileEntrySchema.parse(entry);
}
