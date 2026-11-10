/**
 * Pins the daemon's DEFAULT exposure.
 *
 * These exist because a live probe of the running daemon revealed that the
 * default `fileReadRoots` included `~`, which made `GET /api/v1/files/browse`
 * on `~/.ssh` return 200 with real contents. The containment check was working
 * correctly — the default was the bug. These tests make that regression loud.
 */

import { homedir } from "node:os";
import { describe, expect, it } from "vitest";
import { loadDaemonConfig } from "../core/config.js";

describe("daemon defaults", () => {
  it("does NOT expose the home directory by default", () => {
    const roots = loadDaemonConfig().fileReadRoots;
    const home = homedir();
    expect(roots).not.toContain(home);
    // No root may be a parent of home either.
    for (const root of roots) {
      const normalized = root.replace(/\/+$/, "");
      const homeNorm = home.replace(/\/+$/, "");
      expect(normalized === homeNorm || homeNorm.startsWith(`${normalized}/`)).toBe(false);
    }
  });

  it("still grants a project root by default", () => {
    const roots = loadDaemonConfig().fileReadRoots;
    expect(roots.length).toBeGreaterThan(0);
    expect(roots.every((r) => r.startsWith("/"))).toBe(true);
  });

  it("honours an explicit override", () => {
    const roots = loadDaemonConfig({ fileReadRoots: ["/tmp/somewhere"] }).fileReadRoots;
    expect(roots).toEqual(["/tmp/somewhere"]);
  });

  it("defaults the bind host to loopback, not the network", () => {
    expect(loadDaemonConfig().bindHost).toBe("127.0.0.1");
  });

  it("marks .env, keys and credential stores sensitive by default", () => {
    const patterns = loadDaemonConfig().sensitivePatterns;
    const matches = (p: string) => patterns.some((re) => re.test(p));
    expect(matches("/x/.env")).toBe(true);
    expect(matches("/x/id_rsa")).toBe(true);
    expect(matches("/Users/x/.aws/credentials")).toBe(true);
    expect(matches("/x/server.pem")).toBe(true);
    expect(matches("/x/index.ts")).toBe(false);
  });
});
