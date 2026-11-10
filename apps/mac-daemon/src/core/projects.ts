/**
 * Project discovery: which directories under the configured roots are git repos,
 * and their current state.
 *
 * Uses `git` as a subprocess with args passed as an array (never a shell string).
 */

import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import type { ProjectInfo } from "@spine/types";

/** Injectable so tests never touch the real filesystem or git. */
export interface GitRunner {
  run(args: string[], cwd: string): Promise<{ stdout: string; stderr: string; code: number }>;
}

export function createGitRunner(timeoutMs = 10_000): GitRunner {
  return {
    run(args, cwd) {
      return new Promise((resolve) => {
        execFile(
          "git",
          args,
          { cwd, timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 },
          (error, stdout, stderr) => {
            const code =
              error && typeof (error as { code?: unknown }).code === "number"
                ? ((error as { code: number }).code as number)
                : error
                  ? 1
                  : 0;
            resolve({ stdout, stderr, code });
          },
        );
      });
    },
  };
}

export function isGitRepoDir(name: string): boolean {
  return name !== "node_modules" && !name.startsWith(".");
}

/** Directories under `root` that contain a `.git` entry. */
export async function discoverRepoDirs(
  root: string,
  listDir: (path: string) => Promise<string[]> = (p) => readdir(p),
  statIsDir: (path: string) => Promise<boolean> = async (p) => {
    const { stat } = await import("node:fs/promises");
    try {
      return (await stat(p)).isDirectory();
    } catch {
      return false;
    }
  },
): Promise<string[]> {
  let entries: string[];
  try {
    entries = await listDir(root);
  } catch {
    return [];
  }
  const repos: string[] = [];
  for (const entry of entries) {
    if (!isGitRepoDir(entry)) continue;
    const candidate = join(root, entry);
    if ((await statIsDir(candidate)) && (await statIsDir(join(candidate, ".git")))) {
      repos.push(candidate);
    }
  }
  return repos.sort();
}

export async function readProjectState(
  path: string,
  git: GitRunner,
): Promise<Omit<ProjectInfo, "activeTaskId"> | null> {
  const id = encodeURIComponent(path);
  const name = path.split("/").filter(Boolean).pop() ?? path;

  const branch = await git.run(["rev-parse", "--abbrev-ref", "HEAD"], path);
  if (branch.code !== 0) return null;

  const status = await git.run(["status", "--porcelain"], path);
  const dirty = status.stdout.trim().length > 0;

  const log = await git.run(["log", "-1", "--format=%s"], path);
  const lastCommit = log.code === 0 ? log.stdout.trim() : "";

  return {
    id,
    name,
    path,
    branch: branch.stdout.trim(),
    dirty,
    lastCommit,
  };
}

export async function listProjects(
  roots: readonly string[],
  git: GitRunner = createGitRunner(),
): Promise<ProjectInfo[]> {
  const out: ProjectInfo[] = [];
  for (const root of roots) {
    for (const dir of await discoverRepoDirs(root)) {
      const state = await readProjectState(dir, git);
      if (state) out.push({ ...state, activeTaskId: null });
    }
  }
  return out;
}
