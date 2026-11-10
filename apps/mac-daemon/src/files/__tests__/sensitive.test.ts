/**
 * Tests for sensitivity classification.
 *
 * Must cover:
 * - .env and id_rsa are flagged sensitive
 * - Ordinary .ts files are not flagged
 * - Various sensitive patterns from config
 */

import { describe, expect, it } from "vitest";
import { classifySensitivity } from "../sensitive.js";

describe("sensitive.ts - sensitivity classification", () => {
  const config = {
    sensitivePatterns: [
      /(^|\/)\.env($|\.)/i,
      /\.(pem|key|p12|pfx|keystore)$/i,
      /(^|\/)id_rsa/i,
      /(^|\/)\.ssh\//i,
      /(^|\/)\.aws\//i,
      /(^|\/)secrets?\.(json|ya?ml)$/i,
      /(^|\/)[Cc]redentials/i,
    ],
  };

  it("flags .env files as sensitive", () => {
    const result = classifySensitivity("/home/user/project/.env", config);
    expect(result.isSensitive).toBe(true);
    expect(result.matchedReason).toBe("Environment file");
  });

  it("flags .env.local as sensitive", () => {
    const result = classifySensitivity("/home/user/project/.env.local", config);
    expect(result.isSensitive).toBe(true);
  });

  it("flags .env.production as sensitive", () => {
    const result = classifySensitivity("/home/user/project/.env.production", config);
    expect(result.isSensitive).toBe(true);
  });

  it("flags id_rsa as sensitive", () => {
    const result = classifySensitivity("/home/user/.ssh/id_rsa", config);
    expect(result.isSensitive).toBe(true);
    expect(result.matchedReason).toBe("SSH private key");
  });

  it("flags id_rsa in any path as sensitive", () => {
    const result = classifySensitivity("/home/user/backups/id_rsa_backup", config);
    expect(result.isSensitive).toBe(true);
  });

  it("flags .ssh directory as sensitive", () => {
    const result = classifySensitivity("/home/user/.ssh/config", config);
    expect(result.isSensitive).toBe(true);
    expect(result.matchedReason).toBe("SSH directory");
  });

  it("flags .aws directory as sensitive", () => {
    const result = classifySensitivity("/home/user/.aws/credentials", config);
    expect(result.isSensitive).toBe(true);
    expect(result.matchedReason).toBe("AWS credentials directory");
  });

  it("flags secrets.json as sensitive", () => {
    const result = classifySensitivity("/home/user/project/secrets.json", config);
    expect(result.isSensitive).toBe(true);
    expect(result.matchedReason).toBe("Secrets file");
  });

  it("flags secrets.yaml as sensitive", () => {
    const result = classifySensitivity("/home/user/project/secrets.yaml", config);
    expect(result.isSensitive).toBe(true);
  });

  it("flags secrets.yml as sensitive", () => {
    const result = classifySensitivity("/home/user/project/secrets.yml", config);
    expect(result.isSensitive).toBe(true);
  });

  it("flags secret.json as sensitive", () => {
    const result = classifySensitivity("/home/user/project/secret.json", config);
    expect(result.isSensitive).toBe(true);
  });

  it("flags Credentials files as sensitive", () => {
    const result = classifySensitivity("/home/user/project/Credentials.plist", config);
    expect(result.isSensitive).toBe(true);
    expect(result.matchedReason).toBe("Credentials file");
  });

  it("flags credentials files as sensitive (lowercase)", () => {
    const result = classifySensitivity("/home/user/project/credentials.json", config);
    expect(result.isSensitive).toBe(true);
  });

  it("flags .pem files as sensitive", () => {
    const result = classifySensitivity("/home/user/certs/cert.pem", config);
    expect(result.isSensitive).toBe(true);
    expect(result.matchedReason).toBe("Certificate/key file");
  });

  it("flags .key files as sensitive", () => {
    const result = classifySensitivity("/home/user/keys/private.key", config);
    expect(result.isSensitive).toBe(true);
  });

  it("flags .p12 files as sensitive", () => {
    const result = classifySensitivity("/home/user/certs/identity.p12", config);
    expect(result.isSensitive).toBe(true);
  });

  it("flags .pfx files as sensitive", () => {
    const result = classifySensitivity("/home/user/certs/identity.pfx", config);
    expect(result.isSensitive).toBe(true);
  });

  it("flags .keystore files as sensitive", () => {
    const result = classifySensitivity("/home/user/keys/file.keystore", config);
    expect(result.isSensitive).toBe(true);
  });

  it("does NOT flag ordinary .ts files as sensitive", () => {
    const result = classifySensitivity("/home/user/project/src/main.ts", config);
    expect(result.isSensitive).toBe(false);
  });

  it("does NOT flag ordinary .js files as sensitive", () => {
    const result = classifySensitivity("/home/user/project/src/main.js", config);
    expect(result.isSensitive).toBe(false);
  });

  it("does NOT flag ordinary .json files as sensitive", () => {
    const result = classifySensitivity("/home/user/project/package.json", config);
    expect(result.isSensitive).toBe(false);
  });

  it("does NOT flag ordinary .txt files as sensitive", () => {
    const result = classifySensitivity("/home/user/project/README.txt", config);
    expect(result.isSensitive).toBe(false);
  });

  it("does NOT flag files with 'env' in the middle of name", () => {
    const result = classifySensitivity("/home/user/project/myenvfile.txt", config);
    expect(result.isSensitive).toBe(false);
  });

  it("does NOT flag files with 'ssh' in the middle of name", () => {
    const result = classifySensitivity("/home/user/project/mysshconfig.txt", config);
    expect(result.isSensitive).toBe(false);
  });

  it("returns matched pattern source", () => {
    const result = classifySensitivity("/home/user/.env", config);
    expect(result.matchedPattern).toBeDefined();
    expect(result.matchedPattern).toContain("\\.env");
  });
});
