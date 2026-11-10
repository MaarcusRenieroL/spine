/**
 * Tests for path containment and allow-list resolution.
 *
 * These are security-critical tests. They must cover:
 * - Traversal rejection (`/Users/x/projects/../../etc/passwd`)
 * - Prefix-sharing rejection (`projects` vs `projects-public`)
 * - Symlink escape rejection
 * - Null byte rejection
 * - Non-absolute path rejection
 */

import { mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PathContainmentError, resolveAndValidatePath, validatePathSync } from "../paths.js";

describe("paths.ts - path containment", () => {
  // Create a temporary test directory structure
  // Use realpath to handle /tmp -> /private/tmp on macOS
  let testRootReal: string;
  let allowedRoot: string;
  let allowedRootReal: string;
  let outsideRoot: string;
  let projectsRoot: string;
  let projectsPublicRoot: string;

  const config = {
    fileReadRoots: [] as string[],
  };

  beforeEach(async () => {
    const testRoot = "/tmp/spine-mac-daemon-test";

    // Clean up and create fresh test directories FIRST
    await rm(testRoot, { recursive: true, force: true });
    await mkdir(testRoot, { recursive: true });

    // Now get the realpath
    testRootReal = await realpath(testRoot);
    allowedRoot = `${testRoot}/allowed`;
    allowedRootReal = `${testRootReal}/allowed`;
    outsideRoot = `${testRoot}/outside`;
    projectsRoot = `${testRoot}/projects`;
    projectsPublicRoot = `${testRoot}/projects-public`;

    config.fileReadRoots = [allowedRoot, projectsRoot];

    await mkdir(allowedRoot, { recursive: true });
    await mkdir(outsideRoot, { recursive: true });
    await mkdir(projectsRoot, { recursive: true });
    await mkdir(projectsPublicRoot, { recursive: true });

    // Create some test files
    await writeFile(`${allowedRoot}/file.txt`, "hello");
    await writeFile(`${projectsRoot}/project.ts`, "code");
    await writeFile(`${outsideRoot}/secret.txt`, "secret");
    await writeFile(`${projectsPublicRoot}/public.txt`, "public");
  });

  afterEach(async () => {
    await rm("/tmp/spine-mac-daemon-test", { recursive: true, force: true });
  });

  describe("resolveAndValidatePath", () => {
    it("accepts a path directly inside an allowed root", async () => {
      const result = await resolveAndValidatePath(`${allowedRoot}/file.txt`, config);
      expect(result).toBe(`${allowedRootReal}/file.txt`);
    });

    it("accepts a path nested inside an allowed root", async () => {
      await mkdir(`${allowedRoot}/subdir`, { recursive: true });
      await writeFile(`${allowedRoot}/subdir/nested.txt`, "nested");
      const result = await resolveAndValidatePath(`${allowedRoot}/subdir/nested.txt`, config);
      expect(result).toBe(`${allowedRootReal}/subdir/nested.txt`);
    });

    it("rejects traversal that escapes the root (../../etc/passwd style)", async () => {
      // This path tries to escape from projectsRoot to outside
      const escapePath = `${projectsRoot}/../../etc/passwd`;
      await expect(resolveAndValidatePath(escapePath, config)).rejects.toThrow(
        PathContainmentError,
      );
    });

    it("rejects a path that shares a prefix but is not inside a root (projects vs projects-public)", async () => {
      // projects-public shares the prefix "projects" but is a sibling, not a child
      const prefixEscapePath = `${projectsPublicRoot}/public.txt`;
      await expect(resolveAndValidatePath(prefixEscapePath, config)).rejects.toThrow(
        PathContainmentError,
      );
    });

    it("rejects paths with null bytes", async () => {
      const nullBytePath = `${allowedRoot}/file.txt\0`;
      await expect(resolveAndValidatePath(nullBytePath, config)).rejects.toThrow(
        PathContainmentError,
      );
      try {
        await resolveAndValidatePath(nullBytePath, config);
      } catch (err) {
        expect(err).toBeInstanceOf(PathContainmentError);
        expect((err as PathContainmentError).code).toBe("NULL_BYTE");
      }
    });

    it("rejects non-absolute paths", async () => {
      const relativePath = "file.txt";
      await expect(resolveAndValidatePath(relativePath, config)).rejects.toThrow(
        PathContainmentError,
      );
      try {
        await resolveAndValidatePath(relativePath, config);
      } catch (err) {
        expect(err).toBeInstanceOf(PathContainmentError);
        expect((err as PathContainmentError).code).toBe("NOT_ABSOLUTE");
      }
    });

    it("rejects symlink that points outside the allowed root", async () => {
      // Create a symlink inside allowedRoot that points to outsideRoot
      const linkPath = `${allowedRoot}/escape-link`;
      await symlink(`${outsideRoot}/secret.txt`, linkPath);

      await expect(resolveAndValidatePath(linkPath, config)).rejects.toThrow(PathContainmentError);
      try {
        await resolveAndValidatePath(linkPath, config);
      } catch (err) {
        expect(err).toBeInstanceOf(PathContainmentError);
        expect((err as PathContainmentError).code).toBe("SYMLINK_ESCAPE");
      }
    });

    it("accepts symlink that points within the same allowed root", async () => {
      const targetPath = `${allowedRoot}/file.txt`;
      const linkPath = `${allowedRoot}/link-to-file.txt`;
      await symlink(targetPath, linkPath);

      const result = await resolveAndValidatePath(linkPath, config);
      expect(result).toBe(`${allowedRootReal}/file.txt`);
    });

    it("accepts symlink to a nested path within the same root", async () => {
      await mkdir(`${allowedRoot}/subdir`, { recursive: true });
      await writeFile(`${allowedRoot}/subdir/target.txt`, "target");
      const linkPath = `${allowedRoot}/link-to-nested`;
      await symlink(`${allowedRoot}/subdir/target.txt`, linkPath);

      const result = await resolveAndValidatePath(linkPath, config);
      expect(result).toBe(`${allowedRootReal}/subdir/target.txt`);
    });
  });

  describe("validatePathSync", () => {
    it("accepts valid paths synchronously", () => {
      const result = validatePathSync(`${allowedRoot}/file.txt`, config);
      expect(result).toBe(`${allowedRoot}/file.txt`);
    });

    it("rejects traversal synchronously", () => {
      const escapePath = `${projectsRoot}/../../etc/passwd`;
      expect(() => validatePathSync(escapePath, config)).toThrow(PathContainmentError);
    });

    it("rejects prefix-sharing paths synchronously", () => {
      const prefixEscapePath = `${projectsPublicRoot}/public.txt`;
      expect(() => validatePathSync(prefixEscapePath, config)).toThrow(PathContainmentError);
    });

    it("rejects null bytes synchronously", () => {
      const nullBytePath = `${allowedRoot}/file.txt\0`;
      expect(() => validatePathSync(nullBytePath, config)).toThrow(PathContainmentError);
    });

    it("rejects non-absolute paths synchronously", () => {
      expect(() => validatePathSync("file.txt", config)).toThrow(PathContainmentError);
    });
  });

  describe("boundary check correctness", () => {
    it("does not allow /Users/x/projects-public to pass for /Users/x/projects", () => {
      const strictConfig = {
        fileReadRoots: ["/Users/x/projects"],
      };
      const maliciousPath = "/Users/x/projects-public/file.txt";
      expect(() => validatePathSync(maliciousPath, strictConfig)).toThrow(PathContainmentError);
    });

    it("does not allow /home/user/.ssh to pass for /home/user/.ssh2", () => {
      const strictConfig = {
        fileReadRoots: ["/home/user/.ssh2"],
      };
      const maliciousPath = "/home/user/.ssh/id_rsa";
      expect(() => validatePathSync(maliciousPath, strictConfig)).toThrow(PathContainmentError);
    });

    it("allows exact root match", () => {
      const strictConfig = {
        fileReadRoots: ["/Users/x/projects"],
      };
      const result = validatePathSync("/Users/x/projects", strictConfig);
      expect(result).toBe("/Users/x/projects");
    });

    it("allows trailing separator on root", () => {
      const strictConfig = {
        fileReadRoots: ["/Users/x/projects/"],
      };
      const result = validatePathSync("/Users/x/projects/file.txt", strictConfig);
      expect(result).toBe("/Users/x/projects/file.txt");
    });
  });
});
