import type { AiCompletionRequest } from "@spine/types";

export const ZERO_KNOWLEDGE_FORBIDDEN_ENTITY_TYPES = new Set(["vault_item", "vault_item_history"]);

const SECRET_MARKER_PATTERNS: readonly RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
  /"ciphertext_b64"\s*:/i,
  /"wrapped_dek"\s*:/i,
  /"argon2id"/i,
];

export class ZeroKnowledgeFirewallError extends Error {
  readonly code = "ZK_FIREWALL_BLOCKED" as const;

  constructor(message: string) {
    super(message);
    this.name = "ZeroKnowledgeFirewallError";
  }
}

function scanTextForSecretMarkers(text: string, location: string): void {
  for (const pattern of SECRET_MARKER_PATTERNS) {
    if (pattern.test(text)) {
      throw new ZeroKnowledgeFirewallError(
        `Zero-Knowledge Firewall blocked secret or ciphertext marker in ${location}`,
      );
    }
  }
}

/**
 * Fail-closed Zero-Knowledge Firewall: unconditionally rejects Vault records,
 * encrypted (or encryption-unspecified) Journal entries, and raw cryptographic
 * envelope/key markers before any AI provider request is built.
 */
export function assertZeroKnowledgeSafe(
  request: Pick<AiCompletionRequest, "userPrompt" | "systemPrompt" | "contextRecords">,
): void {
  if (request.systemPrompt) {
    scanTextForSecretMarkers(request.systemPrompt, "systemPrompt");
  }
  scanTextForSecretMarkers(request.userPrompt, "userPrompt");

  for (const record of request.contextRecords ?? []) {
    if (ZERO_KNOWLEDGE_FORBIDDEN_ENTITY_TYPES.has(record.entityType)) {
      throw new ZeroKnowledgeFirewallError(
        `Zero-Knowledge Firewall blocked forbidden entityType "${record.entityType}"`,
      );
    }
    if (record.entityType === "journal_entry" && record.encrypted !== false) {
      throw new ZeroKnowledgeFirewallError(
        "Zero-Knowledge Firewall blocked encrypted or unverified journal_entry",
      );
    }
    if (record.encrypted === true) {
      throw new ZeroKnowledgeFirewallError(
        `Zero-Knowledge Firewall blocked encrypted record "${record.id}"`,
      );
    }
    scanTextForSecretMarkers(record.content, `contextRecord(${record.id})`);
  }
}
