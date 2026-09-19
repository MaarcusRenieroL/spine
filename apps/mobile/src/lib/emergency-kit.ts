export interface EmergencyKitInput {
  accountEmail: string;
  serverUrl: string;
  /** Empty when the user did not provide the 24-word Vault Recovery Key. */
  recoveryWords: string[];
  generatedAtMs: number;
}

const RECOVERY_WORD_COUNT = 24;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function normalizeRecoveryWords(raw: string): string[] {
  return raw
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length > 0);
}

export function isValidRecoveryWordList(words: string[]): boolean {
  return words.length === RECOVERY_WORD_COUNT && words.every((word) => /^[a-z]+$/.test(word));
}

function formatGeneratedAt(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function recoverySection(input: EmergencyKitInput): string {
  if (input.recoveryWords.length === 0) {
    return `
      <div class="notice">
        <strong>Recovery Key not included.</strong>
        Spine does not keep your 24-word Vault Recovery Key after you acknowledge it.
        Add it by hand only if you have it stored somewhere safe.
      </div>`;
  }
  const words = input.recoveryWords
    .map(
      (word, index) =>
        `<div class="word"><span class="index">${String(index + 1).padStart(2, "0")}</span>${escapeHtml(word)}</div>`,
    )
    .join("");
  return `<div class="words">${words}</div>`;
}

export function buildEmergencyKitText(input: EmergencyKitInput): string {
  const lines = [
    "SPINE EMERGENCY KIT",
    `Generated: ${formatGeneratedAt(input.generatedAtMs)}`,
    "",
    `Server: ${input.serverUrl}`,
    `Account: ${input.accountEmail}`,
    "",
  ];
  if (input.recoveryWords.length > 0) {
    lines.push("VAULT RECOVERY KEY (24 WORDS)", input.recoveryWords.join(" "), "");
  } else {
    lines.push(
      "VAULT RECOVERY KEY: not included. Spine does not store it after acknowledgement.",
      "",
    );
  }
  lines.push(
    "HOW TO RESTORE",
    "1. Install Spine and connect to the server above.",
    "2. Sign in with your account email, account password, and TOTP or a backup code.",
    "3. Choose 'Forgot Vault Master Password? Use 24-Word Key'.",
    "4. Enter the 24-word Recovery Key and set a new Vault Master Password.",
    "",
    "The Vault Master Password is never stored in Spine and is not in this document.",
    "If you lose both the Master Password and the Recovery Key, the Vault cannot be decrypted.",
    "",
    "CONFIDENTIAL: anyone with this document can unlock your Vault.",
  );
  return lines.join("\n");
}

export function buildEmergencyKitHtml(input: EmergencyKitInput): string {
  const hasRecoveryKey = input.recoveryWords.length > 0;
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Spine Emergency Kit</title>
    <style>
      @page { margin: 28px; }
      body { font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif; color: #111; line-height: 1.45; }
      h1 { font-size: 26px; margin: 0 0 4px; letter-spacing: -0.4px; }
      h2 { font-size: 15px; margin: 26px 0 8px; text-transform: uppercase; letter-spacing: 1px; color: #444; }
      .meta { color: #555; font-size: 12px; }
      .box { border: 1px solid #d4d4d4; border-radius: 10px; padding: 12px 14px; margin-top: 8px; }
      .notice { border: 1px solid #b45309; background: #fff7ed; border-radius: 10px; padding: 12px 14px; margin-top: 8px; font-size: 13px; }
      .words { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin-top: 8px; }
      .word { border: 1px solid #d4d4d4; border-radius: 8px; padding: 7px 9px; font-family: "SFMono-Regular", Menlo, Courier, monospace; font-size: 13px; }
      .index { color: #777; font-size: 10px; margin-right: 6px; }
      ol { padding-left: 20px; }
      li { margin-bottom: 4px; }
      .danger { color: #991b1b; font-weight: 600; }
      .footer { margin-top: 28px; border-top: 1px solid #e5e5e5; padding-top: 10px; color: #666; font-size: 11px; }
    </style>
  </head>
  <body>
    <h1>Spine Emergency Kit</h1>
    <div class="meta">Generated ${escapeHtml(formatGeneratedAt(input.generatedAtMs))}</div>

    <h2>Account</h2>
    <div class="box">
      <div><strong>Server:</strong> ${escapeHtml(input.serverUrl)}</div>
      <div><strong>Account email:</strong> ${escapeHtml(input.accountEmail)}</div>
    </div>

    <h2>Vault Recovery Key</h2>
    ${recoverySection(input)}

    <h2>How to restore your Vault</h2>
    <ol>
      <li>Install Spine and connect to the server above.</li>
      <li>Sign in with your account email, account password, and TOTP or a backup code.</li>
      <li>Choose “Forgot Vault Master Password? Use 24-Word Key”.</li>
      <li>Enter the 24-word Recovery Key and set a new Vault Master Password.</li>
    </ol>

    <h2>What this document does not contain</h2>
    <p>The Vault Master Password is never stored in Spine and is not in this document.
    If you lose both the Master Password and the Recovery Key, the Vault cannot be decrypted.</p>

    <p class="danger">Confidential: anyone with this document${
      hasRecoveryKey ? " and the Recovery Key" : ""
    } can access your Vault.</p>

    <div class="footer">Spine is self-hosted and zero-knowledge. Store this file offline, not in the Vault itself.</div>
  </body>
</html>`;
}
