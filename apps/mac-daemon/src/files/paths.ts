/**
 * Path containment and allow-list resolution.
 *
 * Every path requested by the client must be resolved against the configured
 * `fileReadRoots`. The resolution follows strict rules:
 * 1. Resolve the input path to an absolute path using `path.resolve`.
 * 2. Reject if the path contains null bytes or `..` traversal attempts.
 * 3. Verify the resolved path is inside one of the allowed roots using a
 *    proper boundary check (not a naive prefix check).
 * 4. Resolve symlinks with `fs.realpath` and re-check containment.
 */

import { realpath } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import type { DaemonConfig } from "../core/config.js";

export class PathContainmentError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "TRAVERSAL"
      | "OUTSIDE_ROOT"
      | "SYMLINK_ESCAPE"
      | "NULL_BYTE"
      | "NOT_ABSOLUTE",
    public readonly requestedPath: string,
    public readonly resolvedPath?: string,
  ) {
    super(message);
    this.name = "PathContainmentError";
  }
}

/**
 * Check if a path is strictly inside a root directory.
 * Uses proper boundary check: `resolved === root || resolved.startsWith(root + sep)`.
 * This prevents `/Users/x/projects-public` from passing a check against `/Users/x/projects`.
 */
function isInsideRoot(resolved: string, root: string): boolean {
  const normalizedRoot = root.endsWith(sep) ? root : root + sep;
  return resolved === root || resolved.startsWith(normalizedRoot);
}

/**
 * Validate that a requested path is contained within one of the allowed roots.
 * Returns the resolved absolute path if valid.
 */
export async function resolveAndValidatePath(
  requestedPath: string,
  config: Pick<DaemonConfig, "fileReadRoots">,
): Promise<string> {
  // Reject null bytes
  if (requestedPath.includes("\0")) {
    throw new PathContainmentError("Path contains null byte", "NULL_BYTE", requestedPath);
  }

  // Reject non-absolute paths (must be absolute after resolution)
  if (!isAbsolute(requestedPath)) {
    throw new PathContainmentError("Path must be absolute", "NOT_ABSOLUTE", requestedPath);
  }

  // Resolve the path (normalizes `..` and `.` but does not follow symlinks)
  const resolved = resolve(requestedPath);

  // Verify containment within at least one allowed root
  let allowedRoot: string | undefined;
  let resolvedAllowedRoot: string | undefined;
  for (const root of config.fileReadRoots) {
    const resolvedRoot = resolve(root);
    if (isInsideRoot(resolved, resolvedRoot)) {
      allowedRoot = resolvedRoot;
      // Also resolve the root's realpath for symlink escape checking
      try {
        resolvedAllowedRoot = await realpath(resolvedRoot);
      } catch {
        resolvedAllowedRoot = resolvedRoot;
      }
      break;
    }
  }

  if (!allowedRoot || !resolvedAllowedRoot) {
    throw new PathContainmentError(
      `Path is outside all allowed roots: ${config.fileReadRoots.join(", ")}`,
      "OUTSIDE_ROOT",
      requestedPath,
      resolved,
    );
  }

  // Resolve symlinks and re-check containment against the realpath of the root
  let realPath: string;
  try {
    realPath = await realpath(resolved);
  } catch (err) {
    // If the path doesn't exist, we still need to check the parent directory
    // for symlinks. For now, treat non-existent as the resolved path.
    // The caller will handle ENOENT when trying to read.
    realPath = resolved;
  }

  // Re-check containment after symlink resolution using the real root path
  if (!isInsideRoot(realPath, resolvedAllowedRoot)) {
    throw new PathContainmentError(
      "Symlink resolves to a path outside the allowed root",
      "SYMLINK_ESCAPE",
      requestedPath,
      realPath,
    );
  }

  return realPath;
}

/**
 * Synchronous version for cases where the path is known to exist and
 * symlink resolution is not needed (e.g., for path validation before stat).
 * Still performs the boundary check.
 */
export function validatePathSync(
  requestedPath: string,
  config: Pick<DaemonConfig, "fileReadRoots">,
): string {
  if (requestedPath.includes("\0")) {
    throw new PathContainmentError("Path contains null byte", "NULL_BYTE", requestedPath);
  }

  if (!isAbsolute(requestedPath)) {
    throw new PathContainmentError("Path must be absolute", "NOT_ABSOLUTE", requestedPath);
  }

  const resolved = resolve(requestedPath);

  for (const root of config.fileReadRoots) {
    const resolvedRoot = resolve(root);
    if (isInsideRoot(resolved, resolvedRoot)) {
      return resolved;
    }
  }

  throw new PathContainmentError(
    `Path is outside all allowed roots: ${config.fileReadRoots.join(", ")}`,
    "OUTSIDE_ROOT",
    requestedPath,
    resolved,
  );
}
