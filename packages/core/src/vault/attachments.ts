import { randomBytes, sha256Raw, zeroizeBytes } from "@spine/crypto";

/**
 * Chunked encryption for large file attachments.
 *
 * Files are split into 1 MiB chunks, each encrypted independently with
 * AES-256-GCM using a unique nonce derived from the master key and chunk index.
 * This allows streaming decryption and random access without loading the entire
 * file into memory.
 */

export const ATTACHMENT_CHUNK_SIZE = 1024 * 1024; // 1 MiB
export const ATTACHMENT_MAGIC = new TextEncoder().encode("SPINE_ATT_v1");
export const ATTACHMENT_VERSION = 1;

/**
 * Encrypted attachment header (prefixed to the file).
 */
export interface EncryptedAttachmentHeader {
  magic: Uint8Array; // "SPINE_ATT_v1"
  version: number;
  chunkSize: number;
  totalChunks: number;
  totalSize: number;
  /** SHA-256 of the plaintext file for integrity verification. */
  plaintextSha256: Uint8Array;
  /** Encrypted DEK (32 bytes) wrapped with the vault's file-attachment key. */
  wrappedDek: Uint8Array;
  /** Nonce used to wrap the DEK (12 bytes). */
  wrapNonce: Uint8Array;
}

/**
 * Metadata for an attachment stored in the vault.
 */
export interface VaultAttachmentMeta {
  id: string;
  itemId: string;
  filename: string;
  mimeType: string;
  size: number;
  plaintextSha256: string; // hex
  chunkCount: number;
  createdAtMs: number;
  updatedAtMs: number;
}

/**
 * Generates a file-attachment key from the vault DEK.
 * This is a separate key derived from the DEK to isolate attachment encryption.
 */
export function deriveAttachmentKey(vaultDek: Uint8Array): Uint8Array {
  // Use HKDF with a fixed info string to derive a dedicated attachment key
  const info = new TextEncoder().encode("spine-attachment-key-v1");
  // In a real implementation, this would use HKDF. For now, we use the first 32 bytes
  // of SHA-256(DEK || info) as a simple KDF.
  const combined = new Uint8Array(vaultDek.length + info.length);
  combined.set(vaultDek);
  combined.set(info, vaultDek.length);
  const hash = sha256Raw(combined);
  return hash.slice(0, 32);
}

/**
 * AES-256-GCM encryption using Web Crypto API.
 */
async function aesGcmEncrypt(
  key: Uint8Array,
  plaintext: Uint8Array,
  nonce: Uint8Array,
  associatedData?: Uint8Array,
): Promise<{ ciphertext: Uint8Array; authTag: Uint8Array }> {
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "AES-GCM" }, false, [
    "encrypt",
  ]);

  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: nonce, additionalData: associatedData, tagLength: 128 },
    cryptoKey,
    plaintext,
  );

  const encryptedBytes = new Uint8Array(encrypted);
  const ciphertext = encryptedBytes.slice(0, -16);
  const authTag = encryptedBytes.slice(-16);
  return { ciphertext, authTag };
}

/**
 * AES-256-GCM decryption using Web Crypto API.
 */
async function aesGcmDecrypt(
  key: Uint8Array,
  ciphertext: Uint8Array,
  nonce: Uint8Array,
  authTag: Uint8Array,
  associatedData?: Uint8Array,
): Promise<Uint8Array | null> {
  try {
    const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "AES-GCM" }, false, [
      "decrypt",
    ]);

    // Combine ciphertext and authTag for Web Crypto API
    const combined = new Uint8Array(ciphertext.length + authTag.length);
    combined.set(ciphertext);
    combined.set(authTag, ciphertext.length);

    const decrypted = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: nonce, additionalData: associatedData, tagLength: 128 },
      cryptoKey,
      combined,
    );

    return new Uint8Array(decrypted);
  } catch {
    return null;
  }
}

/**
 * Encrypts a file into an encrypted attachment format.
 *
 * @param vaultDek The vault's 256-bit DEK
 * @param plaintext The file contents as Uint8Array
 * @param filename Original filename (for metadata)
 * @param mimeType MIME type (for metadata)
 * @returns Encrypted attachment (header + encrypted chunks) and metadata
 */
export async function encryptAttachment(
  vaultDek: Uint8Array,
  plaintext: Uint8Array,
  filename: string,
  mimeType: string,
): Promise<{ encrypted: Uint8Array; meta: VaultAttachmentMeta }> {
  const attachmentKey = deriveAttachmentKey(vaultDek);
  const fileDek = randomBytes(32);
  const totalChunks = Math.ceil(plaintext.length / ATTACHMENT_CHUNK_SIZE);

  // Generate wrap nonce and wrap the file DEK with the attachment key
  const wrapNonce = crypto.getRandomValues(new Uint8Array(12));
  const { ciphertext: wrappedDek, authTag: wrapAuthTag } = await aesGcmEncrypt(
    attachmentKey,
    fileDek,
    wrapNonce,
    new TextEncoder().encode("spine-attachment-dek-wrap"),
  );
  // Combine wrapped DEK and auth tag for storage
  const wrappedDekWithTag = new Uint8Array(wrappedDek.length + wrapAuthTag.length);
  wrappedDekWithTag.set(wrappedDek);
  wrappedDekWithTag.set(wrapAuthTag, wrappedDek.length);

  // Compute SHA-256 of plaintext for integrity
  const plaintextSha256 = sha256Raw(plaintext);

  // Encrypt each chunk
  const encryptedChunks: Uint8Array[] = [];
  for (let i = 0; i < totalChunks; i++) {
    const start = i * ATTACHMENT_CHUNK_SIZE;
    const end = Math.min(start + ATTACHMENT_CHUNK_SIZE, plaintext.length);
    const chunk = plaintext.slice(start, end);

    // Derive chunk nonce: SHA-256(fileDek || chunkIndex) first 12 bytes
    const chunkNonceInput = new Uint8Array(fileDek.length + 4);
    chunkNonceInput.set(fileDek);
    new DataView(chunkNonceInput.buffer).setUint32(fileDek.length, i, false);
    const chunkNonce = sha256Raw(chunkNonceInput).slice(0, 12);

    const { ciphertext, authTag } = await aesGcmEncrypt(
      fileDek,
      chunk,
      chunkNonce,
      new TextEncoder().encode(`spine-attachment-chunk-${i}`),
    );

    // Store as: [ciphertext length (4 bytes)][ciphertext][authTag (16 bytes)]
    const chunkData = new Uint8Array(4 + ciphertext.length + 16);
    new DataView(chunkData.buffer).setUint32(0, ciphertext.length, false);
    chunkData.set(ciphertext, 4);
    chunkData.set(authTag, 4 + ciphertext.length);
    encryptedChunks.push(chunkData);
  }

  // Build header
  const header: EncryptedAttachmentHeader = {
    magic: ATTACHMENT_MAGIC,
    version: ATTACHMENT_VERSION,
    chunkSize: ATTACHMENT_CHUNK_SIZE,
    totalChunks,
    totalSize: plaintext.length,
    plaintextSha256,
    wrappedDek: wrappedDekWithTag,
    wrapNonce,
  };

  // Serialize header: [magic (12)][version (1)][chunkSize (4)][totalChunks (4)][totalSize (8)]
  // [plaintextSha256 (32)][wrappedDek length (2)][wrappedDek][wrapNonce (12)]
  const headerParts: Uint8Array[] = [];
  headerParts.push(header.magic); // 12
  headerParts.push(new Uint8Array([header.version])); // 1
  headerParts.push(new Uint8Array(new ArrayBuffer(4))); // chunkSize (4) - will fill
  headerParts.push(new Uint8Array(new ArrayBuffer(4))); // totalChunks (4) - will fill
  headerParts.push(new Uint8Array(new ArrayBuffer(8))); // totalSize (8) - will fill
  headerParts.push(header.plaintextSha256); // 32
  headerParts.push(new Uint8Array(new ArrayBuffer(2))); // wrappedDek length (2) - will fill
  headerParts.push(header.wrappedDek); // variable
  headerParts.push(header.wrapNonce); // 12

  // Fill in the values
  const chunkSizeBytes = new Uint8Array(new ArrayBuffer(4));
  new DataView(chunkSizeBytes.buffer).setUint32(0, header.chunkSize, false);
  headerParts[2] = chunkSizeBytes;

  const totalChunksBytes = new Uint8Array(new ArrayBuffer(4));
  new DataView(totalChunksBytes.buffer).setUint32(0, header.totalChunks, false);
  headerParts[3] = totalChunksBytes;

  const totalSizeBytes = new Uint8Array(new ArrayBuffer(8));
  new DataView(totalSizeBytes.buffer).setBigUint64(0, BigInt(header.totalSize), false);
  headerParts[4] = totalSizeBytes;

  const wrappedDekLenBytes = new Uint8Array(new ArrayBuffer(2));
  new DataView(wrappedDekLenBytes.buffer).setUint16(0, header.wrappedDek.length, false);
  headerParts[6] = wrappedDekLenBytes;

  // Concatenate header
  const headerLength = headerParts.reduce((sum, part) => sum + part.length, 0);
  const headerBytes = new Uint8Array(headerLength);
  let offset = 0;
  for (const part of headerParts) {
    headerBytes.set(part, offset);
    offset += part.length;
  }

  // Concatenate encrypted chunks
  const chunksLength = encryptedChunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const encrypted = new Uint8Array(headerLength + chunksLength);
  encrypted.set(headerBytes, 0);
  offset = headerLength;
  for (const chunk of encryptedChunks) {
    encrypted.set(chunk, offset);
    offset += chunk.length;
  }

  // Clean up sensitive data
  zeroizeBytes(fileDek);
  zeroizeBytes(attachmentKey);

  const meta: VaultAttachmentMeta = {
    id: crypto.randomUUID(),
    itemId: "", // Will be set by caller
    filename,
    mimeType,
    size: plaintext.length,
    plaintextSha256: Array.from(plaintextSha256)
      .map((b) => b.toString(16).padStart(2, "0"))
      .join(""),
    chunkCount: totalChunks,
    createdAtMs: Date.now(),
    updatedAtMs: Date.now(),
  };

  return { encrypted, meta };
}

/**
 * Decrypts an encrypted attachment back to plaintext.
 *
 * @param vaultDek The vault's 256-bit DEK
 * @param encrypted The encrypted attachment data (header + chunks)
 * @returns The decrypted plaintext, or null if decryption fails
 */
export async function decryptAttachment(
  vaultDek: Uint8Array,
  encrypted: Uint8Array,
): Promise<Uint8Array | null> {
  try {
    // Parse header
    let offset = 0;

    // Magic (12 bytes)
    const magic = encrypted.slice(offset, offset + 12);
    offset += 12;
    if (!magic.every((b, i) => b === ATTACHMENT_MAGIC[i])) {
      throw new Error("Invalid attachment magic");
    }

    // Version (1 byte)
    const version = encrypted[offset];
    offset += 1;
    if (version !== ATTACHMENT_VERSION) {
      throw new Error(`Unsupported attachment version: ${version}`);
    }

    // Chunk size (4 bytes)
    const chunkSize = new DataView(encrypted.buffer, encrypted.byteOffset + offset, 4).getUint32(
      0,
      false,
    );
    offset += 4;
    if (chunkSize !== ATTACHMENT_CHUNK_SIZE) {
      throw new Error(`Unsupported chunk size: ${chunkSize}`);
    }

    // Total chunks (4 bytes)
    const totalChunks = new DataView(encrypted.buffer, encrypted.byteOffset + offset, 4).getUint32(
      0,
      false,
    );
    offset += 4;

    // Total size (8 bytes)
    const totalSize = new DataView(encrypted.buffer, encrypted.byteOffset + offset, 8).getBigUint64(
      0,
      false,
    );
    offset += 8;

    // Plaintext SHA-256 (32 bytes)
    const plaintextSha256 = encrypted.slice(offset, offset + 32);
    offset += 32;

    // Wrapped DEK length (2 bytes)
    const wrappedDekLen = new DataView(
      encrypted.buffer,
      encrypted.byteOffset + offset,
      2,
    ).getUint16(0, false);
    offset += 2;

    // Wrapped DEK (variable) - includes auth tag (16 bytes at end)
    const wrappedDekWithTag = encrypted.slice(offset, offset + wrappedDekLen);
    offset += wrappedDekLen;

    // Wrap nonce (12 bytes)
    const wrapNonce = encrypted.slice(offset, offset + 12);
    offset += 12;

    // Derive attachment key and unwrap file DEK
    const attachmentKey = deriveAttachmentKey(vaultDek);
    const wrappedDek = wrappedDekWithTag.slice(0, -16);
    const wrapAuthTag = wrappedDekWithTag.slice(-16);

    const fileDek = await aesGcmDecrypt(
      attachmentKey,
      wrappedDek,
      wrapNonce,
      wrapAuthTag,
      new TextEncoder().encode("spine-attachment-dek-wrap"),
    );
    if (!fileDek) {
      throw new Error("Failed to unwrap file DEK");
    }

    // Decrypt chunks
    const plaintext = new Uint8Array(Number(totalSize));
    let plaintextOffset = 0;

    for (let i = 0; i < totalChunks; i++) {
      if (offset + 4 > encrypted.length) throw new Error("Truncated chunk header");

      // Chunk ciphertext length (4 bytes)
      const chunkLen = new DataView(encrypted.buffer, encrypted.byteOffset + offset, 4).getUint32(
        0,
        false,
      );
      offset += 4;

      if (offset + chunkLen + 16 > encrypted.length) throw new Error("Truncated chunk data");

      // Ciphertext
      const ciphertext = encrypted.slice(offset, offset + chunkLen);
      offset += chunkLen;

      // Auth tag (16 bytes)
      const authTag = encrypted.slice(offset, offset + 16);
      offset += 16;

      // Derive chunk nonce
      const chunkNonceInput = new Uint8Array(fileDek.length + 4);
      chunkNonceInput.set(fileDek);
      new DataView(chunkNonceInput.buffer).setUint32(fileDek.length, i, false);
      const chunkNonce = sha256Raw(chunkNonceInput).slice(0, 12);

      // Decrypt chunk
      const decrypted = await aesGcmDecrypt(
        fileDek,
        ciphertext,
        chunkNonce,
        authTag,
        new TextEncoder().encode(`spine-attachment-chunk-${i}`),
      );
      if (!decrypted) {
        throw new Error(`Failed to decrypt chunk ${i}`);
      }

      plaintext.set(decrypted, plaintextOffset);
      plaintextOffset += decrypted.length;
    }

    // Verify integrity
    const computedSha256 = sha256Raw(plaintext);
    if (!computedSha256.every((b, i) => b === plaintextSha256[i])) {
      throw new Error("Attachment integrity check failed (SHA-256 mismatch)");
    }

    // Clean up
    zeroizeBytes(fileDek);
    zeroizeBytes(attachmentKey);

    return plaintext;
  } catch (err) {
    console.error("Attachment decryption failed:", err);
    return null;
  }
}

/**
 * Parses the header of an encrypted attachment without decrypting the chunks.
 * Useful for reading metadata without full decryption.
 */
export function parseAttachmentHeader(encrypted: Uint8Array): EncryptedAttachmentHeader | null {
  try {
    let offset = 0;

    const magic = encrypted.slice(offset, offset + 12);
    offset += 12;
    if (!magic.every((b, i) => b === ATTACHMENT_MAGIC[i])) return null;

    const version = encrypted[offset];
    offset += 1;
    if (version !== ATTACHMENT_VERSION) return null;

    const chunkSize = new DataView(encrypted.buffer, encrypted.byteOffset + offset, 4).getUint32(
      0,
      false,
    );
    offset += 4;

    const totalChunks = new DataView(encrypted.buffer, encrypted.byteOffset + offset, 4).getUint32(
      0,
      false,
    );
    offset += 4;

    const totalSize = new DataView(encrypted.buffer, encrypted.byteOffset + offset, 8).getBigUint64(
      0,
      false,
    );
    offset += 8;

    const plaintextSha256 = encrypted.slice(offset, offset + 32);
    offset += 32;

    const wrappedDekLen = new DataView(
      encrypted.buffer,
      encrypted.byteOffset + offset,
      2,
    ).getUint16(0, false);
    offset += 2;

    const wrappedDek = encrypted.slice(offset, offset + wrappedDekLen);
    offset += wrappedDekLen;

    const wrapNonce = encrypted.slice(offset, offset + 12);

    return {
      magic,
      version,
      chunkSize,
      totalChunks,
      totalSize: Number(totalSize),
      plaintextSha256,
      wrappedDek,
      wrapNonce,
    };
  } catch {
    return null;
  }
}
