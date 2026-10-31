import { describe, expect, it } from "vitest";
import {
  ATTACHMENT_CHUNK_SIZE,
  ATTACHMENT_MAGIC,
  ATTACHMENT_VERSION,
  decryptAttachment,
  encryptAttachment,
  parseAttachmentHeader,
} from "../vault/attachments.js";

const testDek = new Uint8Array(32).fill(0x42);

describe("encrypted attachments", () => {
  it("encrypts and decrypts a small file (< 1 chunk)", async () => {
    const plaintext = new TextEncoder().encode("Hello, Spine! This is a small test file.");
    const { encrypted, meta } = await encryptAttachment(
      testDek,
      plaintext,
      "test.txt",
      "text/plain",
    );

    expect(meta.filename).toBe("test.txt");
    expect(meta.mimeType).toBe("text/plain");
    expect(meta.size).toBe(plaintext.length);
    expect(meta.chunkCount).toBe(1);

    const header = parseAttachmentHeader(encrypted);
    expect(header).not.toBeNull();
    expect(header?.version).toBe(ATTACHMENT_VERSION);
    expect(header?.chunkSize).toBe(ATTACHMENT_CHUNK_SIZE);
    expect(header?.totalChunks).toBe(1);
    expect(header?.totalSize).toBe(plaintext.length);
    expect(header?.magic).toEqual(ATTACHMENT_MAGIC);

    const decrypted = await decryptAttachment(testDek, encrypted);
    expect(decrypted).toEqual(plaintext);
  });

  it("encrypts and decrypts a file spanning multiple chunks", async () => {
    const chunkCount = 3;
    const plaintext = new Uint8Array(ATTACHMENT_CHUNK_SIZE * chunkCount + 100);
    // Fill with random data in chunks (crypto.getRandomValues has a 64KB limit)
    for (let i = 0; i < plaintext.length; i += 65536) {
      const chunkSize = Math.min(65536, plaintext.length - i);
      const chunk = new Uint8Array(chunkSize);
      crypto.getRandomValues(chunk);
      plaintext.set(chunk, i);
    }

    const { encrypted, meta } = await encryptAttachment(
      testDek,
      plaintext,
      "large.bin",
      "application/octet-stream",
    );

    expect(meta.chunkCount).toBe(chunkCount + 1);
    expect(meta.size).toBe(plaintext.length);

    const header = parseAttachmentHeader(encrypted);
    expect(header?.totalChunks).toBe(chunkCount + 1);

    const decrypted = await decryptAttachment(testDek, encrypted);
    expect(decrypted).toEqual(plaintext);
  });

  it("fails decryption with wrong DEK", async () => {
    const plaintext = new TextEncoder().encode("Secret content");
    const { encrypted } = await encryptAttachment(testDek, plaintext, "test.txt", "text/plain");

    const wrongDek = new Uint8Array(32).fill(0x99);
    const decrypted = await decryptAttachment(wrongDek, encrypted);
    expect(decrypted).toBeNull();
  });

  it("fails decryption when data is corrupted", async () => {
    const plaintext = new TextEncoder().encode("Secret content");
    const { encrypted } = await encryptAttachment(testDek, plaintext, "test.txt", "text/plain");

    // Corrupt the encrypted data
    const corrupted = new Uint8Array(encrypted);
    const lastByte = corrupted[corrupted.length - 1]!;
    corrupted[corrupted.length - 1] = lastByte ^ 0xff;

    const decrypted = await decryptAttachment(testDek, corrupted);
    expect(decrypted).toBeNull();
  });

  it("fails decryption when header magic is wrong", async () => {
    const plaintext = new TextEncoder().encode("Secret content");
    const { encrypted } = await encryptAttachment(testDek, plaintext, "test.txt", "text/plain");

    const corrupted = new Uint8Array(encrypted);
    const firstByte = corrupted[0]!;
    corrupted[0] = firstByte ^ 0xff; // Flip first byte of magic

    const decrypted = await decryptAttachment(testDek, corrupted);
    expect(decrypted).toBeNull();
  });

  it("parseAttachmentHeader returns null for invalid data", () => {
    expect(parseAttachmentHeader(new Uint8Array())).toBeNull();
    expect(parseAttachmentHeader(new TextEncoder().encode("not an attachment"))).toBeNull();
  });

  it("different files produce different ciphertexts", async () => {
    const plaintext1 = new TextEncoder().encode("File 1");
    const plaintext2 = new TextEncoder().encode("File 2");

    const { encrypted: enc1 } = await encryptAttachment(testDek, plaintext1, "a.txt", "text/plain");
    const { encrypted: enc2 } = await encryptAttachment(testDek, plaintext2, "b.txt", "text/plain");

    expect(enc1).not.toEqual(enc2);
  });

  it("same file produces different ciphertexts each time (random nonces)", async () => {
    const plaintext = new TextEncoder().encode("Same content");

    const { encrypted: enc1 } = await encryptAttachment(testDek, plaintext, "a.txt", "text/plain");
    const { encrypted: enc2 } = await encryptAttachment(testDek, plaintext, "a.txt", "text/plain");

    expect(enc1).not.toEqual(enc2);
  });
});
