/**
 * High-level command classification entry point.
 *
 * This module takes a raw natural-language or shell command input,
 * splits it into individual commands by shell operators, classifies
 * each one, and returns the most restrictive decision.
 */

import type { DaemonConfig } from "../core/config.js";
import {
  type ApprovalDecision,
  classifySingleCommand,
  normalizeCommand,
  splitCommands,
} from "./policy.js";

/**
 * Classify a full command string (may contain chained commands).
 *
 * Splits on shell operators (&&, ||, ;, |, &), classifies each part,
 * and returns the most restrictive decision (approval needed > no approval).
 * If any part needs approval, the whole command needs approval.
 */
export function classifyCommand(
  input: string,
  config: Pick<DaemonConfig, "projectRoots" | "sensitivePatterns">,
): ApprovalDecision {
  // Normalize the full input first
  const normalized = normalizeCommand(input);

  // Empty or whitespace-only
  if (!normalized || normalized.trim().length === 0) {
    return {
      needsApproval: true,
      category: "sudo_or_system",
      summary: "empty or unparseable command",
      detail: "Command is empty or could not be parsed; failing closed",
    };
  }

  // Split into individual commands
  const commands = splitCommands(normalized);

  // If no commands after splitting (shouldn't happen), fail closed
  if (commands.length === 0) {
    return {
      needsApproval: true,
      category: "sudo_or_system",
      summary: "empty or unparseable command",
      detail: "Command produced no executable parts after splitting; failing closed",
    };
  }

  // Classify each command
  const decisions = commands.map((cmd) => classifySingleCommand(cmd, config));

  // Check if any command needs approval
  const approvalNeeded = decisions.find((d) => d.needsApproval);
  if (approvalNeeded) {
    return approvalNeeded;
  }

  // All commands are safe
  return { needsApproval: false, category: null };
}
