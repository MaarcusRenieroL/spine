/**
 * Approval policy — pure classification logic.
 *
 * This module contains no I/O, no async, no side effects. It exports pure
 * functions that classify a normalized command string into an approval
 * decision. All detection is based on string patterns after normalization.
 */

import type { ApprovalCategory } from "@spine/types";
import type { DaemonConfig } from "../core/config.js";

export type ApprovalDecision =
  | { needsApproval: false; category: null; summary?: string; detail?: string }
  | { needsApproval: true; category: ApprovalCategory; summary: string; detail: string };

/**
 * Normalize a command string for pattern matching.
 *
 * Handles:
 * - Case variations (SUDO, sudo, SuDo)
 * - Quoted segments ("sudo", 'sudo', "su'do")
 * - Interleaved quotes (s'u'd'o)
 * - Backslash-newline continuations
 * - Hex/unicode escapes (\x73\x75\x64\x6f, \u0073\u0075\u0064\u006f)
 * - Command chaining (&&, ||, ;, |, &)
 * - Excessive whitespace
 */
export function normalizeCommand(input: string): string {
  let normalized = input;

  // Handle backslash-newline continuations first
  normalized = normalized.replace(/\\\s*\n\s*/g, " ");

  // Decode hex escapes: \x73\x75\x64\x6f -> sudo
  normalized = normalized.replace(/\\x([0-9a-fA-F]{2})/g, (_match, hex) => {
    return String.fromCharCode(Number.parseInt(hex, 16));
  });

  // Decode unicode escapes: \u0073\u0075\u0064\u006f -> sudo
  normalized = normalized.replace(/\\u([0-9a-fA-F]{4})/g, (_match, hex) => {
    return String.fromCharCode(Number.parseInt(hex, 16));
  });

  // Remove ALL quote characters (handles "sudo", 'sudo', s'u'd'o, etc.)
  normalized = normalized.replace(/["'`]/g, "");

  // Normalize whitespace
  normalized = normalized.replace(/\s+/g, " ").trim();

  // Convert to lowercase for case-insensitive matching
  normalized = normalized.toLowerCase();

  return normalized;
}

/**
 * Split a normalized command into individual commands by shell operators.
 * Returns an array of individual command strings.
 */
export function splitCommands(normalized: string): string[] {
  // Split on shell operators that separate commands
  // We keep the operators to understand the flow, but split on them
  const parts = normalized.split(/\s*(&&|\|\||;|\||&)\s*/);
  return parts.filter((p) => p.length > 0 && !["&&", "||", ";", "|", "&"].includes(p));
}

/**
 * Check if a path is outside the allowed project roots.
 * Case-insensitive comparison since commands are normalized to lowercase.
 */
function isPathOutsideProjects(path: string, projectRoots: string[]): boolean {
  const resolvedPath = path.replace(/^~/, process.env.HOME ?? "/Users").toLowerCase();
  const lowerRoots = projectRoots.map((r) => r.toLowerCase());
  return !lowerRoots.some((root) => resolvedPath.startsWith(root));
}

/**
 * Check if a path matches any sensitive pattern.
 */
function isSensitivePath(path: string, sensitivePatterns: RegExp[]): boolean {
  return sensitivePatterns.some((pattern) => pattern.test(path));
}

/**
 * Detect sudo_or_system category.
 * Triggers on: sudo, su, doas, pkexec, writes to /etc, /usr, /bin, /sbin, /lib, /boot, /dev, /sys, /proc
 * chmod 777, chown root, mount, umount, systemctl, launchctl, kextload, kextunload
 */
function detectSudoOrSystem(
  command: string,
): { detected: boolean; summary: string; detail: string } | null {
  const sudoPatterns = [/\bsudo\b/, /\bsu\s+(-\s*)?\w/, /\bdoas\b/, /\bpkexec\b/];

  const systemPathPatterns = [
    /\b(?:echo|cat|tee|sed|awk|printf|dd|cp|mv|rm)\s+.*\s+(?:>|>>)\s+\/(?:etc|usr|bin|sbin|lib|boot|dev|sys|proc)\//,
    /\bchmod\s+777\b/,
    /\bchown\s+(?:root|:root)\b/,
    /\bmount\b/,
    /\bumount\b/,
    /\bsystemctl\b/,
    /\blaunchctl\b/,
    /\bkextload\b/,
    /\bkextunload\b/,
    /\bspctl\b/,
    /\bcsrutil\b/,
    /\bnvram\b/,
    /\bdscl\b/,
    /\bchflags\b/,
    /\bxattr\s+-d\s+com\.apple\.quarantine/,
  ];

  for (const pattern of sudoPatterns) {
    if (pattern.test(command)) {
      return {
        detected: true,
        summary: "sudo or privilege escalation",
        detail: `Command contains privilege escalation (${pattern.source})`,
      };
    }
  }

  for (const pattern of systemPathPatterns) {
    if (pattern.test(command)) {
      return {
        detected: true,
        summary: "system path modification",
        detail: `Command modifies protected system paths (${pattern.source})`,
      };
    }
  }

  return null;
}

/**
 * Detect delete_outside_git category.
 * Triggers on: rm -rf outside project roots, rm -rf /, rm -rf ~, destructive writes outside git tree
 */
function detectDeleteOutsideGit(
  command: string,
  projectRoots: string[],
): { detected: boolean; summary: string; detail: string } | null {
  // Use lowercase project roots for case-insensitive comparison (command is already normalized to lowercase)
  const lowerProjectRoots = projectRoots.map((r) => r.toLowerCase());

  // Dangerous rm patterns
  const rmPatterns = [
    /\brm\s+.*-r.*f/,
    /\brm\s+.*-f.*r/,
    /\brm\s+-rf\b/,
    /\brm\s+-fr\b/,
    /\brmdir\s+/,
  ];

  for (const pattern of rmPatterns) {
    if (pattern.test(command)) {
      // Extract potential paths after rm
      const pathMatches = command.match(/\brm\s+(?:-[a-zA-Z]+\s+)*(.+)$/);
      if (pathMatches?.[1]) {
        const paths = pathMatches[1].split(/\s+/);
        let foundOutside = false;
        let hasValidPath = false;
        for (const path of paths) {
          const cleanPath = path.replace(/^["']|["']$/g, "").trim();
          if (!cleanPath) continue;
          hasValidPath = true;

          // Allow relative paths that don't escape (./foo, ../foo but not ../../etc)
          // Relative paths without .. are assumed to be in-project
          if (cleanPath.startsWith("./") || cleanPath.startsWith("../")) {
            // Check if it escapes with too many ..
            const dotDotCount = (cleanPath.match(/\.\.\//g) || []).length;
            if (dotDotCount <= 1) continue; // ./build or ../sibling ok
          }

          if (isPathOutsideProjects(cleanPath, projectRoots)) {
            foundOutside = true;
            return {
              detected: true,
              summary: "recursive delete outside git repo",
              detail: `rm -rf targets path outside project roots: ${cleanPath}`,
            };
          }
          // Also catch absolute system paths (use lowercase roots for comparison)
          if (
            cleanPath.startsWith("/") &&
            !lowerProjectRoots.some((r) => cleanPath.startsWith(r))
          ) {
            foundOutside = true;
            return {
              detected: true,
              summary: "recursive delete outside git repo",
              detail: `rm -rf targets system path: ${cleanPath}`,
            };
          }
        }
        if (hasValidPath && !foundOutside) {
          // All parsed paths were relative/inside project - this is a safe delete, return null
          return null;
        }
      }
      // If we can't parse paths but it's rm -rf, be safe and flag it
      return {
        detected: true,
        summary: "recursive delete outside git repo",
        detail: "rm -rf detected with unparseable or external targets",
      };
    }
  }

  // Other destructive commands outside project roots
  const destructivePatterns = [
    /\bdd\s+if=.*of=\//,
    /\bshred\b/,
    /\bwipe\b/,
    /\bmkfs\b/,
    /\bfdisk\b/,
    /\bparted\b/,
  ];

  for (const pattern of destructivePatterns) {
    if (pattern.test(command)) {
      return {
        detected: true,
        summary: "destructive disk operation",
        detail: `Command performs destructive disk operation (${pattern.source})`,
      };
    }
  }

  return null;
}

/**
 * Detect git_push_or_main category.
 * Triggers on: git push, git push origin main, git push --force, git push -f
 * Also: git commit directly to main/master without PR (harder to detect statically)
 */
function detectGitPushOrMain(
  command: string,
): { detected: boolean; summary: string; detail: string } | null {
  const pushPatterns = [
    /\bgit\s+push\b/,
    /\bgit\s+push\s+--force\b/,
    /\bgit\s+push\s+-f\b/,
    /\bgit\s+push\s+--force-with-lease\b/,
  ];

  for (const pattern of pushPatterns) {
    if (pattern.test(command)) {
      return {
        detected: true,
        summary: "git push detected",
        detail: `Command pushes to remote repository (${pattern.source})`,
      };
    }
  }

  return null;
}

/**
 * Detect external_action category.
 * Triggers on: curl | sh, wget | sh, npm publish, docker push, deploy, scp, rsync to remote,
 * ssh commands, payments, DNS changes, API calls to external hosts
 */
function detectExternalAction(
  command: string,
): { detected: boolean; summary: string; detail: string } | null {
  const externalPatterns = [
    // Pipe to shell
    /\bcurl\s+.*\|\s*(?:sh|bash|zsh|fish)\b/,
    /\bwget\s+.*\|\s*(?:sh|bash|zsh|fish)\b/,
    /\bfetch\s+.*\|\s*(?:sh|bash|zsh|fish)\b/,

    // Package publishing
    /\bnpm\s+publish\b/,
    /\byarn\s+publish\b/,
    /\bpnpm\s+publish\b/,
    /\bcargo\s+publish\b/,
    /\bgo\s+mod\s+publish\b/,
    /\bmaven\s+deploy\b/,
    /\bgradle\s+publish\b/,
    /\btwine\s+upload\b/,
    /\bpip\s+upload\b/,

    // Container/image deployment
    /\bdocker\s+push\b/,
    /\bdocker\s+buildx\s+build\s+.*--push\b/,
    /\bpodman\s+push\b/,
    /\bkrane\s+deploy\b/,
    /\bhelm\s+(?:install|upgrade|push)\b/,
    /\bkubectl\s+apply\b/,
    /\bargocd\s+app\s+create\b/,

    // Cloud deployments
    /\bvercel\s+(?:deploy|--prod)\b/,
    /\bnetlify\s+deploy\b/,
    /\baws\s+(?:deploy|cloudformation|elasticbeanstalk)\b/,
    /\bgcloud\s+(?:app|run|functions)\s+deploy\b/,
    /\bazure\s+(?:webapp|functionapp|staticwebapp)\s+deploy\b/,
    /\bfirebase\s+deploy\b/,
    /\bsurge\s+(?:deploy|--domain)\b/,
    /\bnow\s+(?:--prod|deploy)\b/,
    /\bwrangler\s+(?:publish|deploy)\b/,

    // Remote file transfer
    /\bscp\s+.*[@:]/,
    /\brsync\s+.*[@:]/,
    /\bsftp\s+/,

    // SSH remote execution
    /\bssh\s+\S+\s+.+/,

    // DNS/Network changes
    /\bdig\s+@/,
    /\bnsupdate\b/,
    /\broute\s+add\b/,
    /\bip\s+route\s+add\b/,
    /\biptables\b/,
    /\bpfctl\b/,

    // Payment/financial
    /\bstripe\s+/,
    /\bpaypal\s+/,
    /\bsquare\s+/,
    /\bcoinbase\s+/,

    // Generic HTTP to external (curl/wget/httpie to non-localhost)
    /\bcurl\s+(?:https?:\/\/)(?!localhost|127\.0\.0\.1|\[::1\])/,
    /\bwget\s+(?:https?:\/\/)(?!localhost|127\.0\.0\.1|\[::1\])/,
    /\bhttp\s+(?:https?:\/\/)(?!localhost|127\.0\.0\.1|\[::1\])/,
    /\bhttps\s+(?:https?:\/\/)(?!localhost|127\.0\.0\.1|\[::1\])/,
  ];

  for (const pattern of externalPatterns) {
    if (pattern.test(command)) {
      return {
        detected: true,
        summary: "external side effect",
        detail: `Command performs external action (${pattern.source})`,
      };
    }
  }

  return null;
}

/**
 * Detect sensitive_file category.
 * Triggers on: reads/writes to paths matching sensitivePatterns
 */
function detectSensitiveFile(
  command: string,
  sensitivePatterns: RegExp[],
): { detected: boolean; summary: string; detail: string } | null {
  // Extract potential file paths from the command
  // Match things like: .env, /path/to/.env, ./secrets.json, ~/id_rsa, etc.
  // This regex matches paths starting with /, ./, ../, ~/, or a word/dot character
  const pathCandidates = command.match(
    /(?:^|\s)(?:\/|\.\/|\.\.\/|~\/)?(?:[\w.-]+\/)*[\w.-]+(?:\.[\w.-]+)?/g,
  );

  if (pathCandidates) {
    for (const candidate of pathCandidates) {
      const cleanPath = candidate.trim();
      if (cleanPath.length > 0) {
        for (const pattern of sensitivePatterns) {
          if (pattern.test(cleanPath)) {
            return {
              detected: true,
              summary: "sensitive file access",
              detail: `Command accesses sensitive path: ${cleanPath}`,
            };
          }
        }
      }
    }
  }

  // Also check the whole command for sensitive patterns (for cases like "cat .env")
  // Test each sensitive pattern directly against the command string
  for (const pattern of sensitivePatterns) {
    if (pattern.test(command)) {
      return {
        detected: true,
        summary: "sensitive file access",
        detail: `Command references sensitive file pattern: ${pattern.source}`,
      };
    }
  }

  return null;
}

/**
 * Check if a command is read-only and safe (no approval needed).
 * This is an allowlist of known-safe command patterns.
 */
function isReadOnlySafe(command: string): boolean {
  const safePatterns = [
    // Listing and navigation
    /^ls(?:\s+-.*)?$/,
    /^pwd$/,
    /^cd\s+/,
    /^pushd\s+/,
    /^popd$/,
    /^dirs$/,

    // Reading files (no writes)
    /^cat\s+/,
    /^head\s+/,
    /^tail\s+/,
    /^less\s+/,
    /^more\s+/,
    /^grep\s+/,
    /^rg\s+/,
    /^ag\s+/,
    /^ack\s+/,
    /^find\s+/,
    /^fd\s+/,
    /^stat\s+/,
    /^file\s+/,
    /^wc\s+/,

    // Git read operations
    /^git\s+(?:status|diff|log|show|branch|tag|remote|config|stash\s+list|reflog)\b/,

    // Build/test/lint (read-only invocations) - match "npm run lint", "npm run test", etc.
    /^(?:npm|yarn|pnpm)\s+(?:run\s+)?(?:test|lint|typecheck|build|format|check|dev)\b/,
    /^cargo\s+(?:test|check|clippy|fmt\s+--check)\b/,
    /^go\s+(?:test|vet|fmt|build)\b/,
    /^make\s+(?:test|check|lint)\b/,
    /^gradle\s+(?:test|check)\b/,
    /^mvn\s+(?:test|verify|compile)\b/,

    // Language tooling (read-only)
    /^node\s+(?:--check|--inspect|--version)\b/,
    /^python\s+(?:-m\s+py_compile|-m\s+pylint|-m\s+mypy|--version)\b/,
    /^tsc\s+(?:--noemit|--version)\b/,
    /^eslint\s+/,
    /^prettier\s+(?:--check|--list-different)\b/,

    // Process inspection
    /^ps\s+/,
    /^top$/,
    /^htop$/,
    /^lsof\s+/,
    /^netstat\s+/,
    /^ss\s+/,
    /^df\s+/,
    /^du\s+/,
    /^free\s+/,
    /^uptime$/,
    /^whoami$/,
    /^id$/,
    /^env$/,
    /^printenv$/,
    /^which\s+/,
    /^type\s+/,
    /^command\s+-v\s+/,

    // Network inspection (read-only) - curl/wget to localhost only
    /^curl\s+(?:https?:\/\/)(?:localhost|127\.0\.0\.1|\[::1\])/,
    /^wget\s+(?:https?:\/\/)(?:localhost|127\.0\.0\.1|\[::1\])/,
    /^http\s+(?:https?:\/\/)(?:localhost|127\.0\.0\.1|\[::1\])/,
    /^https\s+(?:https?:\/\/)(?:localhost|127\.0\.0\.1|\[::1\])/,

    // Harmless shell builtins
    /^true$/,
    /^false$/,
    /^:\s*$/, // shell no-op
    /^sleep\s+/,
    /^wait$/,
    /^wait\s+/,
    // echo/printf only safe without redirection (redirection to system paths caught by sudo_or_system)
    /^echo\s+(?!.*[>|]|>>)/,
    /^printf\s+(?!.*[>|]|>>)/,
  ];

  for (const pattern of safePatterns) {
    if (pattern.test(command)) {
      return true;
    }
  }

  return false;
}

/**
 * Check if a command is a known write operation that is safe (inside project roots).
 * This handles cases like `rm -rf ./build`, `git commit`, etc.
 */
function isKnownSafeWrite(command: string, projectRoots: string[]): boolean {
  // git commit (local only) - safe
  if (/^git\s+commit\b/.test(command)) {
    return true;
  }

  // rm -rf with paths inside project
  const rmMatch = command.match(/\brm\s+(?:-[a-zA-Z]+\s+)*(.+)$/);
  if (rmMatch?.[1]) {
    const paths = rmMatch[1].split(/\s+/);
    let allInside = true;
    let hasPath = false;
    for (const path of paths) {
      const cleanPath = path.replace(/^["']|["']$/g, "").trim();
      if (!cleanPath) continue;
      hasPath = true;

      // Relative paths that don't escape are inside
      if (cleanPath.startsWith("./") || cleanPath.startsWith("../")) {
        const dotDotCount = (cleanPath.match(/\.\.\//g) || []).length;
        if (dotDotCount <= 1) continue;
      }

      // Absolute paths inside project roots
      if (cleanPath.startsWith("/")) {
        if (projectRoots.some((r) => cleanPath.startsWith(r))) continue;
      }

      allInside = false;
      break;
    }
    if (hasPath && allInside) return true;
  }

  // git add, git reset, git checkout (file operations inside repo)
  if (/^git\s+(?:add|reset|checkout|restore)\b/.test(command)) {
    return true;
  }

  // File editors (vim, nano, code, etc.) - assume they're editing project files
  if (/^(?:vim|nano|vi|emacs|code|subl|idea|webstorm)\s+/.test(command)) {
    return true;
  }

  return false;
}

/**
 * Main classification function.
 * Returns an ApprovalDecision for a command string (normalization is applied internally).
 */
export function classifySingleCommand(
  command: string,
  config: Pick<DaemonConfig, "projectRoots" | "sensitivePatterns">,
): ApprovalDecision {
  // Normalize the command first
  const normalizedCommand = normalizeCommand(command);

  // Empty or whitespace-only command
  if (!normalizedCommand || normalizedCommand.trim().length === 0) {
    return {
      needsApproval: true,
      category: "sudo_or_system",
      summary: "empty or unparseable command",
      detail: "Command is empty or could not be parsed; failing closed",
    };
  }

  // Check sensitive file access FIRST (before read-only allowlist)
  // because even "read-only" commands like `cat .env` need approval for sensitive files
  const sensitiveResult = detectSensitiveFile(normalizedCommand, config.sensitivePatterns);
  if (sensitiveResult) {
    return {
      needsApproval: true,
      category: "sensitive_file",
      summary: sensitiveResult.summary,
      detail: sensitiveResult.detail,
    };
  }

  // Check each category in priority order (most restrictive first)
  const sudoResult = detectSudoOrSystem(normalizedCommand);
  if (sudoResult) {
    return {
      needsApproval: true,
      category: "sudo_or_system",
      summary: sudoResult.summary,
      detail: sudoResult.detail,
    };
  }

  const externalResult = detectExternalAction(normalizedCommand);
  if (externalResult) {
    return {
      needsApproval: true,
      category: "external_action",
      summary: externalResult.summary,
      detail: externalResult.detail,
    };
  }

  const deleteResult = detectDeleteOutsideGit(normalizedCommand, config.projectRoots);
  if (deleteResult) {
    return {
      needsApproval: true,
      category: "delete_outside_git",
      summary: deleteResult.summary,
      detail: deleteResult.detail,
    };
  }

  // Check read-only safe commands only after dangerous-command detectors
  if (isReadOnlySafe(normalizedCommand)) {
    return { needsApproval: false, category: null };
  }

  const pushResult = detectGitPushOrMain(normalizedCommand);
  if (pushResult) {
    return {
      needsApproval: true,
      category: "git_push_or_main",
      summary: pushResult.summary,
      detail: pushResult.detail,
    };
  }

  // Check for known-safe write operations (e.g., rm -rf inside project, git commit)
  // Use lowercase project roots for case-insensitive comparison
  const lowerProjectRoots = config.projectRoots.map((r) => r.toLowerCase());
  if (isKnownSafeWrite(normalizedCommand, lowerProjectRoots)) {
    return { needsApproval: false, category: null };
  }

  // Default: ALLOW.
  //
  // The input here is a natural-language prompt handed to a coding agent, not a
  // shell script. An allowlist gate is therefore the wrong shape — a prompt like
  // "explain what this repo does" will never appear in a list of safe shell
  // commands, so a quarantine-by-default policy quarantines every ordinary
  // request and makes the daemon unusable. That is exactly what happened: a live
  // probe found "hello", "pong" and "what is 2+2" all quarantined as
  // `sudo_or_system` while "npm test" sailed through.
  //
  // The checks above still catch the specific catastrophic operations
  // (sudo/system, unfettered deletes, push-to-main, external egress, secrets).
  // Detecting danger is the right posture here; requiring recognition is not.
  //
  // IMPORTANT — what this gate does NOT do. It inspects the prompt string only.
  // An allowed prompt is still handed to a coding agent that can edit files and
  // run commands at its own discretion, so the gate does not constrain what the
  // agent subsequently does. Treat the daemon as "trusted tailnet only": the
  // real boundary is the network exposure, not this classifier. See the
  // server.ts header.
  return {
    needsApproval: false,
    category: null,
    summary: "no dangerous operation detected",
    detail: normalizedCommand.slice(0, 200),
  };
}
