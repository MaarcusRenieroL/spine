/**
 * INDEPENDENT security audit of the file layer.
 *
 * This file is deliberately NOT in `src/files/__tests__/` and was not written by
 * the author of that code. It attacks `resolveAndValidatePath`, `browseDirectory`
 * and the unlock tokens against a REAL on-disk tree — no mocks of the boundary
 * under test — because that boundary is the only thing standing between a phone
 * on the tailnet and the user's home directory (`fileReadRoots` includes `~`).
 */

import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { loadDaemonConfig } from "../core/config.js";
import { browseDirectory } from "../files/browse.js";
import { PathContainmentError, resolveAndValidatePath, validatePathSync } from "../files/paths.js";
import { classifySensitivity } from "../files/sensitive.js";
import { mintUnlockToken, peekUnlockToken, validateUnlockToken } from "../files/unlock.js";

let root: string;
let outside: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "spine-root-"));
  outside = await mkdtemp(join(tmpdir(), "spine-outside-"));

  await mkdir(join(root, "projects"), { recursive: true });
  await mkdir(join(root, "projects-public"), { recursive: true });
  await mkdir(join(root, "nested", "deep"), { recursive: true });
  await writeFile(join(outside, "secret.env"), "SECRET=leak");
  await writeFile(join(root, "projects-public", "public.ts"), "ok");
  await writeFile(join(root, "nested", "deep", "ok.txt"), "ok");
  await symlink(outside, join(root, "link-outside"));
  await symlink("/etc", join(root, "link-etc"));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
  await rm(outside, { recursive: true, force: true });
});

// A real DaemonConfig, not a Pick<> — `browseDirectory` requires the whole object.
const CFG = () =>
  loadDaemonConfig({
    fileReadRoots: [root],
    sensitivePatterns: [/(^|\/)\.env/i, /\.pem$/i],
  });

async function rejected(p: string): Promise<void> {
  await expect(resolveAndValidatePath(p, CFG())).rejects.toThrow(PathContainmentError);
}

function rejectedSync(p: string): boolean {
  try {
    validatePathSync(p, CFG());
    return false;
  } catch (err) {
    return err instanceof PathContainmentError;
  }
}

describe("traversal", () => {
  it("rejects .. escaping above the root", async () => {
    await rejected(join(root, "..", "..", "etc", "passwd"));
    await rejected(join(root, "nested", "..", "..", "outside"));
    await rejected(`${root}/../../../../etc/passwd`);
  });

  it("rejects an absolute path outside the root", async () => {
    await rejected("/etc/passwd");
    await rejected("/etc/ssh/sshd_config");
    await rejected(join(outside, "secret.env"));
    await rejected(tmpdir());
  });

  it("rejects the root's own parent", async () => {
    await rejected(join(root, ".."));
  });

  it("rejects a null byte", async () => {
    await rejected(`${root}/ok.txt\0.png`);
    await rejected(`${root}\0/../../etc/passwd`);
  });

  it("rejects a non-absolute path rather than resolving it against cwd", async () => {
    await rejected("relative/path");
    await rejected("./x");
  });
});

/** Config bound to exactly one root, built lazily so `strictRoot` is assigned. */
const cfgFor = (rootDir: string): ReturnType<typeof loadDaemonConfig> =>
  loadDaemonConfig({ fileReadRoots: [rootDir], sensitivePatterns: [] });

describe("prefix sharing — the classic boundary bug", () => {
  /**
   * The real attack: the ALLOWED ROOT is `<tmp>/…/projects`, and the attacker
   * asks for `<tmp>/…/projects-public/file` — a SIBLING directory whose name
   * merely starts with the root's name. A naive `startsWith(root)` check allows
   * it. (An earlier draft of this test used a *child* named projects-public,
   * which is legitimately inside the root and proved nothing.)
   */
  let strictRoot: string;
  let sibling: string;

  beforeAll(async () => {
    strictRoot = join(root, "projects");
    sibling = `${strictRoot}-public`;
    await mkdir(sibling, { recursive: true });
    await writeFile(join(sibling, "leak.txt"), "outside the root");
  });

  it("rejects the sibling directory", async () => {
    await expect(
      resolveAndValidatePath(join(sibling, "leak.txt"), cfgFor(strictRoot)),
    ).rejects.toThrow(PathContainmentError);
  });

  it("rejects the sibling as a bare directory too", async () => {
    await expect(resolveAndValidatePath(sibling, cfgFor(strictRoot))).rejects.toThrow(
      PathContainmentError,
    );
  });

  it("still allows the real root", async () => {
    const ok = await resolveAndValidatePath(strictRoot, cfgFor(strictRoot));
    expect(ok).toBe(join(await realpath(root), "projects"));
  });
});

describe("symlink escapes", () => {
  it("rejects a symlink inside the root pointing outside it", async () => {
    await rejected(join(root, "link-outside", "secret.env"));
  });

  it("rejects a symlink pointing at a system directory", async () => {
    await rejected(join(root, "link-etc", "passwd"));
  });

  it("rejects the symlink directory itself when it resolves outside", async () => {
    await rejected(join(root, "link-outside"));
  });

  it("rejects a traversal that lands on a symlink to outside", async () => {
    await rejected(join(root, "nested", "..", "link-outside", "secret.env"));
  });
});

describe("the allowed root itself", () => {
  it("accepts the root", async () => {
    expect(await resolveAndValidatePath(root, CFG())).toBe(await realpath(root));
  });

  it("accepts a real nested file", async () => {
    const ok = await resolveAndValidatePath(join(root, "nested", "deep", "ok.txt"), CFG());
    expect(ok).toContain("nested");
    expect(ok).not.toContain("..");
  });
});

describe("browseDirectory does not leak outside the root", () => {
  it("refuses to list a path that escaped containment", async () => {
    await expect(browseDirectory(join(outside, "secret.env"), CFG())).rejects.toThrow();
  });

  it("lists the real directory, and a symlink is visible but NOT traversable", async () => {
    const result = await browseDirectory(root, CFG());
    const names = result.entries.map((e) => e.name);
    // Visibility is not the boundary — the symlink is inside the root and the
    // user is entitled to see it. What must hold is that entering it is refused.
    expect(names).toContain("link-outside");
    await expect(browseDirectory(join(root, "link-outside"), CFG())).rejects.toThrow();
  });

  it("sorts directories before files", async () => {
    const result = await browseDirectory(root, CFG());
    const flags = result.entries.map((e) => e.isDir);
    const lastDir = flags.lastIndexOf(true);
    const firstFile = flags.indexOf(false);
    if (lastDir >= 0 && firstFile >= 0) expect(lastDir).toBeLessThan(firstFile);
  });
});

describe("sensitive classification", () => {
  it("flags .env and .pem, and not ordinary source files", () => {
    const cfg = CFG();
    expect(classifySensitivity(join(root, ".env"), cfg).isSensitive).toBe(true);
    expect(classifySensitivity("/etc/ssl/private/cert.pem", cfg).isSensitive).toBe(true);
    expect(classifySensitivity(join(root, "index.ts"), cfg).isSensitive).toBe(false);
  });
});

describe("unlock tokens", () => {
  // Computed lazily: describe bodies run at collection time, before beforeAll.
  const secretPath = () => join(root, "nested", "deep", "ok.txt");
  const ttl = () => ({ unlockTtlSeconds: 300 });

  it("mints a token that redeems for its own path", () => {
    const { token } = mintUnlockToken(secretPath(), ttl());
    expect(validateUnlockToken(token, secretPath())).toBe(true);
  });

  it("cannot be redeemed for a DIFFERENT path", () => {
    const { token } = mintUnlockToken(secretPath(), ttl());
    expect(validateUnlockToken(token, join(root, "nested", "deep", "other.txt"))).toBe(false);
    expect(validateUnlockToken(token, join(root, "projects"))).toBe(false);
    // The adversarial direction: a token for a safe file used to unlock a secret.
    expect(validateUnlockToken(token, join(outside, "secret.env"))).toBe(false);
  });

  it("rejects an empty, malformed or foreign token", () => {
    const { token } = mintUnlockToken(secretPath(), ttl());
    expect(validateUnlockToken("", secretPath())).toBe(false);
    expect(validateUnlockToken("not-a-token", secretPath())).toBe(false);
    expect(validateUnlockToken("../../etc/passwd", secretPath())).toBe(false);
    expect(validateUnlockToken(`${token}x`, secretPath())).toBe(false);
    expect(validateUnlockToken(token.slice(0, -1), secretPath())).toBe(false);
  });

  it("expires", () => {
    const { token } = mintUnlockToken(secretPath(), { unlockTtlSeconds: -1 });
    expect(validateUnlockToken(token, secretPath())).toBe(false);
    expect(peekUnlockToken(token, secretPath())).toBe(false);
  });

  it("is single-use: a second redemption fails", () => {
    const { token } = mintUnlockToken(secretPath(), ttl());
    expect(validateUnlockToken(token, secretPath())).toBe(true);
    expect(validateUnlockToken(token, secretPath())).toBe(false);
  });

  it("lets a caller check validity without consuming it", () => {
    const { token } = mintUnlockToken(secretPath(), ttl());
    expect(peekUnlockToken(token, secretPath())).toBe(true);
    expect(validateUnlockToken(token, secretPath())).toBe(true);
  });
});

describe("validatePathSync — the non-async sibling", () => {
  it("applies the same boundary rules as the async version", () => {
    expect(rejectedSync(join(root, "nested", "deep", "ok.txt"))).toBe(false);
    expect(rejectedSync("/etc/passwd")).toBe(true);
    expect(rejectedSync(join(root, "..", "etc"))).toBe(true);
    // A child whose name merely extends the root's must stay allowed — the sync
    // and async paths must not disagree about this.
    expect(rejectedSync(join(root, "projects-public"))).toBe(false);
  });
});
