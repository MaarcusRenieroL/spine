/**
 * Tests for directory browsing.
 *
 * Must cover:
 * - Returns entries sorted dirs-first then name
 * - Each entry validates against FileEntrySchema
 * - Sensitive files appear in listings with isSensitive=true
 * - Path containment is enforced
 * - Symlink escapes are rejected
 */

import { mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { FileEntrySchema } from "@spine/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browseDirectory, getFileEntry } from "../browse.js";
import { PathContainmentError } from "../paths.js";

describe("browse.ts - directory listing", () => {
  const testRoot = "/tmp/spine-mac-daemon-browse-test";
  const allowedRoot = `${testRoot}/allowed`;
  const outsideRoot = `${testRoot}/outside`;

  const config = {
    port: 8787,
    bindHost: "127.0.0.1",
    projectRoots: [allowedRoot],
    fileReadRoots: [allowedRoot],
    sensitivePatterns: [
      /(^|\/)\.env($|\.)/i,
      /\.(pem|key|p12|pfx|keystore)$/i,
      /(^|\/)id_rsa/i,
      /(^|\/)\.ssh\//i,
      /(^|\/)\.aws\//i,
      /(^|\/)secrets?\.(json|ya?ml)$/i,
      /(^|\/)[Cc]redentials/i,
    ],
    ollamaBaseUrl: "http://127.0.0.1:11434",
    agentTimeoutMs: 120_000,
    unlockTtlSeconds: 300,
  };

  beforeEach(async () => {
    await rm(testRoot, { recursive: true, force: true });
    await mkdir(allowedRoot, { recursive: true });
    await mkdir(outsideRoot, { recursive: true });

    // Create test structure
    await mkdir(`${allowedRoot}/subdir`, { recursive: true });
    await writeFile(`${allowedRoot}/file.txt`, "hello world");
    await writeFile(`${allowedRoot}/script.ts`, "console.log('hi')");
    await writeFile(`${allowedRoot}/.env`, "SECRET=123");
    await writeFile(`${allowedRoot}/subdir/nested.txt`, "nested");
    await writeFile(`${allowedRoot}/subdir/.env.local`, "LOCAL=456");
    await writeFile(`${outsideRoot}/secret.txt`, "outside secret");
  });

  afterEach(async () => {
    await rm(testRoot, { recursive: true, force: true });
  });

  it("lists directory entries with correct structure", async () => {
    const result = await browseDirectory(allowedRoot, config);

    expect(result.currentDir).toBeDefined();
    expect(result.entries).toBeInstanceOf(Array);
    expect(result.entries.length).toBeGreaterThan(0);

    // Validate each entry against schema
    for (const entry of result.entries) {
      expect(() => FileEntrySchema.parse(entry)).not.toThrow();
    }
  });

  it("sorts directories first, then files alphabetically", async () => {
    const result = await browseDirectory(allowedRoot, config);

    const names = result.entries.map((e) => e.name);
    const dirs = result.entries.filter((e) => e.isDir).map((e) => e.name);
    const files = result.entries.filter((e) => !e.isDir).map((e) => e.name);

    // All dirs should come before all files
    const firstFileIndex = names.findIndex((n) => !result.entries.find((e) => e.name === n)!.isDir);
    expect(firstFileIndex).toBeGreaterThanOrEqual(0);
    if (dirs.length > 0) {
      const lastDirName = dirs[dirs.length - 1] as string;
      const lastDirIndex = names.lastIndexOf(lastDirName);
      expect(lastDirIndex).toBeLessThan(firstFileIndex);
    }

    // Dirs sorted alphabetically
    expect(dirs).toEqual(
      [...dirs].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })),
    );

    // Files sorted alphabetically
    expect(files).toEqual(
      [...files].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" })),
    );
  });

  it("includes sensitive files in listings with isSensitive=true", async () => {
    const result = await browseDirectory(allowedRoot, config);

    const envEntry = result.entries.find((e) => e.name === ".env");
    expect(envEntry).toBeDefined();
    expect(envEntry!.isSensitive).toBe(true);
    expect(envEntry!.isDir).toBe(false);
    expect(envEntry!.mimeType).toBe("text/plain");
  });

  it("marks nested sensitive files correctly", async () => {
    const result = await browseDirectory(`${allowedRoot}/subdir`, config);

    const envEntry = result.entries.find((e) => e.name === ".env.local");
    expect(envEntry).toBeDefined();
    expect(envEntry!.isSensitive).toBe(true);
  });

  it("marks non-sensitive files with isSensitive=false", async () => {
    const result = await browseDirectory(allowedRoot, config);

    const txtEntry = result.entries.find((e) => e.name === "file.txt");
    expect(txtEntry).toBeDefined();
    expect(txtEntry!.isSensitive).toBe(false);

    const tsEntry = result.entries.find((e) => e.name === "script.ts");
    expect(tsEntry).toBeDefined();
    expect(tsEntry!.isSensitive).toBe(false);
  });

  it("sets correct MIME types for known extensions", async () => {
    const result = await browseDirectory(allowedRoot, config);

    const tsEntry = result.entries.find((e) => e.name === "script.ts");
    expect(tsEntry!.mimeType).toBe("text/typescript");

    const txtEntry = result.entries.find((e) => e.name === "file.txt");
    expect(txtEntry!.mimeType).toBe("text/plain");
  });

  it("sets MIME type to inode/directory for directories", async () => {
    const result = await browseDirectory(allowedRoot, config);

    const dirEntry = result.entries.find((e) => e.name === "subdir");
    expect(dirEntry).toBeDefined();
    expect(dirEntry!.isDir).toBe(true);
    expect(dirEntry!.mimeType).toBe("inode/directory");
    expect(dirEntry!.size).toBe(0);
  });

  it("sets file size correctly", async () => {
    const result = await browseDirectory(allowedRoot, config);

    const txtEntry = result.entries.find((e) => e.name === "file.txt");
    expect(txtEntry!.size).toBe("hello world".length);
  });

  it("sets modifiedAt to ISO string", async () => {
    const result = await browseDirectory(allowedRoot, config);

    for (const entry of result.entries) {
      expect(() => new Date(entry.modifiedAt).toISOString()).not.toThrow();
      expect(entry.modifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    }
  });

  it("rejects paths outside allowed roots", async () => {
    await expect(browseDirectory(outsideRoot, config)).rejects.toThrow(PathContainmentError);
  });

  it("rejects traversal attempts", async () => {
    const traversalPath = `${allowedRoot}/../outside`;
    await expect(browseDirectory(traversalPath, config)).rejects.toThrow(PathContainmentError);
  });

  it("rejects symlink escapes", async () => {
    const linkPath = `${allowedRoot}/escape-link`;
    await symlink(outsideRoot, linkPath);

    await expect(browseDirectory(linkPath, config)).rejects.toThrow(PathContainmentError);
  });

  it("getFileEntry returns single file info", async () => {
    const entry = await getFileEntry(`${allowedRoot}/file.txt`, config);

    expect(entry.name).toBe("file.txt");
    expect(entry.path).toContain("file.txt");
    expect(entry.isDir).toBe(false);
    expect(entry.size).toBe("hello world".length);
    expect(entry.isSensitive).toBe(false);
    expect(() => FileEntrySchema.parse(entry)).not.toThrow();
  });

  it("getFileEntry marks sensitive files", async () => {
    const entry = await getFileEntry(`${allowedRoot}/.env`, config);

    expect(entry.name).toBe(".env");
    expect(entry.isSensitive).toBe(true);
  });

  it("getFileEntry works for directories", async () => {
    const entry = await getFileEntry(`${allowedRoot}/subdir`, config);

    expect(entry.name).toBe("subdir");
    expect(entry.isDir).toBe(true);
    expect(entry.mimeType).toBe("inode/directory");
    expect(entry.size).toBe(0);
  });

  it("getFileEntry rejects outside paths", async () => {
    await expect(getFileEntry(`${outsideRoot}/secret.txt`, config)).rejects.toThrow(
      PathContainmentError,
    );
  });
});
