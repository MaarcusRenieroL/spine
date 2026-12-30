import { gcm } from "@noble/ciphers/aes.js";
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { fromBase64, hkdfSha512, randomBytes, toBase64 } from "./kdf.js";

export interface DualLayerEnvelope {
  v: 1;
  alg: "AES-256-GCM+XChaCha20-Poly1305";
  aad_context: string;
  salt_b64: string;
  iv_aes_b64: string;
  nonce_xchacha_b64: string;
  ciphertext_b64: string;
}

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder();

export function encryptDualLayer(
  rootKey: Uint8Array,
  plaintext: Uint8Array | string,
  aadContext: string,
): DualLayerEnvelope {
  if (rootKey.length < 32) {
    throw new Error("Root key must be at least 32 bytes (256 bits)");
  }

  const plaintextBytes = typeof plaintext === "string" ? utf8Encoder.encode(plaintext) : plaintext;
  const aadBytes = utf8Encoder.encode(aadContext);

  const itemSalt = randomBytes(32);
  const ivAes = randomBytes(12);
  const nonceXchacha = randomBytes(24);

  const aesKey = hkdfSha512(rootKey, itemSalt, `spine:aead:aes256gcm:v1:${aadContext}`, 32);
  const xchachaKey = hkdfSha512(
    rootKey,
    itemSalt,
    `spine:aead:xchacha20poly1305:v1:${aadContext}`,
    32,
  );
  let innerCiphertext: Uint8Array | null = null;

  try {
    innerCiphertext = gcm(aesKey, ivAes, aadBytes).encrypt(plaintextBytes);
    const outerCiphertext = xchacha20poly1305(xchachaKey, nonceXchacha, aadBytes).encrypt(
      innerCiphertext,
    );

    return {
      v: 1,
      alg: "AES-256-GCM+XChaCha20-Poly1305",
      aad_context: aadContext,
      salt_b64: toBase64(itemSalt),
      iv_aes_b64: toBase64(ivAes),
      nonce_xchacha_b64: toBase64(nonceXchacha),
      ciphertext_b64: toBase64(outerCiphertext),
    };
  } finally {
    aesKey.fill(0);
    xchachaKey.fill(0);
    innerCiphertext?.fill(0);
  }
}

export function decryptDualLayer(
  rootKey: Uint8Array,
  envelope: DualLayerEnvelope,
  expectedAadContext?: string,
): Uint8Array {
  if (rootKey.length < 32) {
    throw new Error("Root key must be at least 32 bytes (256 bits)");
  }
  if (envelope.v !== 1 || envelope.alg !== "AES-256-GCM+XChaCha20-Poly1305") {
    throw new Error(`Unsupported envelope version or algorithm: ${envelope.alg}`);
  }
  if (expectedAadContext !== undefined && envelope.aad_context !== expectedAadContext) {
    // The envelope carries its own AAD. Without this check an attacker who can
    // write rows could move a valid ciphertext into a different item's row.
    throw new Error("Envelope AAD does not match the expected context");
  }

  const itemSalt = fromBase64(envelope.salt_b64);
  const ivAes = fromBase64(envelope.iv_aes_b64);
  const nonceXchacha = fromBase64(envelope.nonce_xchacha_b64);
  const outerCiphertext = fromBase64(envelope.ciphertext_b64);
  const aadBytes = utf8Encoder.encode(envelope.aad_context);

  const aesKey = hkdfSha512(
    rootKey,
    itemSalt,
    `spine:aead:aes256gcm:v1:${envelope.aad_context}`,
    32,
  );
  const xchachaKey = hkdfSha512(
    rootKey,
    itemSalt,
    `spine:aead:xchacha20poly1305:v1:${envelope.aad_context}`,
    32,
  );
  let innerCiphertext: Uint8Array | null = null;

  try {
    innerCiphertext = xchacha20poly1305(xchachaKey, nonceXchacha, aadBytes).decrypt(
      outerCiphertext,
    );
    return gcm(aesKey, ivAes, aadBytes).decrypt(innerCiphertext);
  } finally {
    aesKey.fill(0);
    xchachaKey.fill(0);
    innerCiphertext?.fill(0);
  }
}

export function decryptDualLayerUtf8(
  rootKey: Uint8Array,
  envelope: DualLayerEnvelope,
  expectedAadContext?: string,
): string {
  return utf8Decoder.decode(decryptDualLayer(rootKey, envelope, expectedAadContext));
}
