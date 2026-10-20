import type { VaultKeyBundle } from "@spine/types";
import { decryptDualLayer, encryptDualLayer } from "./aead.js";
import {
  ARGON2ID_VAULT_PARAMS,
  type Argon2idParams,
  type AsyncArgon2idDeriver,
  deriveKeyArgon2id,
  deriveKeyArgon2idAsync,
  fromBase64,
  hkdfSha512,
  randomBytes,
  toBase64,
} from "./kdf.js";
import { generateRecoveryKey, normalizeRecoveryKey, parseRecoveryKey } from "./recovery-key.js";

export const VAULT_DEK_MASTER_AAD = "spine:vault:dek:master:v1";
export const VAULT_DEK_RECOVERY_AAD = "spine:vault:dek:recovery:v1";
export const VAULT_RECOVERY_KEK_INFO = "spine:vault:recovery-kek:v1";

export function zeroizeBytes(bytes: Uint8Array | null | undefined): void {
  if (!bytes) return;
  bytes.fill(0);
}

export function createVaultKeyBundle(options: {
  masterPassword: string;
  recoveryKey?: string;
  kdfParams?: Argon2idParams;
}): { bundle: VaultKeyBundle; dek: Uint8Array; recoveryKey: string } {
  if (options.masterPassword.length < 8) {
    throw new Error("Vault Master Password must be at least 8 characters");
  }

  const kdfParams = options.kdfParams ?? ARGON2ID_VAULT_PARAMS;
  const dek = randomBytes(32);
  const masterSalt = randomBytes(16);
  const recoverySalt = randomBytes(16);
  const recoveryKey = options.recoveryKey
    ? normalizeRecoveryKey(options.recoveryKey)
    : generateRecoveryKey();

  const masterKek = deriveKeyArgon2id(options.masterPassword, masterSalt, kdfParams);
  const recoveryEntropy = parseRecoveryKey(recoveryKey);
  const recoveryKek = hkdfSha512(recoveryEntropy, recoverySalt, VAULT_RECOVERY_KEK_INFO, 32);

  try {
    const wrappedDekMaster = encryptDualLayer(masterKek, dek, VAULT_DEK_MASTER_AAD);
    const wrappedDekRecovery = encryptDualLayer(recoveryKek, dek, VAULT_DEK_RECOVERY_AAD);

    return {
      bundle: {
        v: 1,
        kdf_alg: "argon2id",
        kdf_params: { ...kdfParams },
        master_salt_b64: toBase64(masterSalt),
        recovery_salt_b64: toBase64(recoverySalt),
        wrapped_dek_master: wrappedDekMaster,
        wrapped_dek_recovery: wrappedDekRecovery,
      },
      dek,
      recoveryKey,
    };
  } finally {
    zeroizeBytes(masterKek);
    zeroizeBytes(recoveryEntropy);
    zeroizeBytes(recoveryKek);
  }
}

export function unwrapDekWithMasterPassword(
  bundle: VaultKeyBundle,
  masterPassword: string,
): Uint8Array {
  const masterSalt = fromBase64(bundle.master_salt_b64);
  const masterKek = deriveKeyArgon2id(masterPassword, masterSalt, bundle.kdf_params);
  try {
    const dek = decryptDualLayer(masterKek, bundle.wrapped_dek_master, VAULT_DEK_MASTER_AAD);
    if (dek.length !== 32) {
      throw new Error("Invalid unwrapped DEK length");
    }
    return dek;
  } finally {
    zeroizeBytes(masterKek);
  }
}

export function unwrapDekWithRecoveryKey(bundle: VaultKeyBundle, recoveryKey: string): Uint8Array {
  const recoveryEntropy = parseRecoveryKey(recoveryKey);
  const recoverySalt = fromBase64(bundle.recovery_salt_b64);
  const recoveryKek = hkdfSha512(recoveryEntropy, recoverySalt, VAULT_RECOVERY_KEK_INFO, 32);
  try {
    const dek = decryptDualLayer(recoveryKek, bundle.wrapped_dek_recovery, VAULT_DEK_RECOVERY_AAD);
    if (dek.length !== 32) {
      throw new Error("Invalid unwrapped DEK length");
    }
    return dek;
  } finally {
    zeroizeBytes(recoveryEntropy);
    zeroizeBytes(recoveryKek);
  }
}

export function rewrapDekWithNewMasterPassword(
  bundle: VaultKeyBundle,
  dek: Uint8Array,
  newMasterPassword: string,
  kdfParams?: Argon2idParams,
): VaultKeyBundle {
  if (dek.length !== 32) {
    throw new Error("DEK must be 32 bytes (256 bits)");
  }
  if (newMasterPassword.length < 8) {
    throw new Error("Vault Master Password must be at least 8 characters");
  }

  const nextKdfParams = kdfParams ?? bundle.kdf_params;
  const nextMasterSalt = randomBytes(16);
  const nextMasterKek = deriveKeyArgon2id(newMasterPassword, nextMasterSalt, nextKdfParams);
  try {
    const wrappedDekMaster = encryptDualLayer(nextMasterKek, dek, VAULT_DEK_MASTER_AAD);
    return {
      ...bundle,
      kdf_params: { ...nextKdfParams },
      master_salt_b64: toBase64(nextMasterSalt),
      wrapped_dek_master: wrappedDekMaster,
    };
  } finally {
    zeroizeBytes(nextMasterKek);
  }
}

export async function createVaultKeyBundleAsync(options: {
  masterPassword: string;
  recoveryKey?: string;
  kdfParams?: Argon2idParams;
  deriveKey?: AsyncArgon2idDeriver;
}): Promise<{ bundle: VaultKeyBundle; dek: Uint8Array; recoveryKey: string }> {
  if (options.masterPassword.length < 8) {
    throw new Error("Vault Master Password must be at least 8 characters");
  }

  const kdfParams = options.kdfParams ?? ARGON2ID_VAULT_PARAMS;
  const dek = randomBytes(32);
  const masterSalt = randomBytes(16);
  const recoverySalt = randomBytes(16);
  const recoveryKey = options.recoveryKey
    ? normalizeRecoveryKey(options.recoveryKey)
    : generateRecoveryKey();

  const deriveKey = options.deriveKey ?? deriveKeyArgon2idAsync;
  const masterKek = await deriveKey(options.masterPassword, masterSalt, kdfParams);
  const recoveryEntropy = parseRecoveryKey(recoveryKey);
  const recoveryKek = hkdfSha512(recoveryEntropy, recoverySalt, VAULT_RECOVERY_KEK_INFO, 32);

  try {
    const wrappedDekMaster = encryptDualLayer(masterKek, dek, VAULT_DEK_MASTER_AAD);
    const wrappedDekRecovery = encryptDualLayer(recoveryKek, dek, VAULT_DEK_RECOVERY_AAD);

    return {
      bundle: {
        v: 1,
        kdf_alg: "argon2id",
        kdf_params: { ...kdfParams },
        master_salt_b64: toBase64(masterSalt),
        recovery_salt_b64: toBase64(recoverySalt),
        wrapped_dek_master: wrappedDekMaster,
        wrapped_dek_recovery: wrappedDekRecovery,
      },
      dek,
      recoveryKey,
    };
  } finally {
    zeroizeBytes(masterKek);
    zeroizeBytes(recoveryEntropy);
    zeroizeBytes(recoveryKek);
  }
}

export async function unwrapDekWithMasterPasswordAsync(
  bundle: VaultKeyBundle,
  masterPassword: string,
  deriveKey: AsyncArgon2idDeriver = deriveKeyArgon2idAsync,
): Promise<Uint8Array> {
  const masterSalt = fromBase64(bundle.master_salt_b64);
  const masterKek = await deriveKey(masterPassword, masterSalt, bundle.kdf_params);
  try {
    const dek = decryptDualLayer(masterKek, bundle.wrapped_dek_master, VAULT_DEK_MASTER_AAD);
    if (dek.length !== 32) {
      throw new Error("Invalid unwrapped DEK length");
    }
    return dek;
  } finally {
    zeroizeBytes(masterKek);
  }
}

export async function rewrapDekWithNewMasterPasswordAsync(
  bundle: VaultKeyBundle,
  dek: Uint8Array,
  newMasterPassword: string,
  kdfParams?: Argon2idParams,
  deriveKey: AsyncArgon2idDeriver = deriveKeyArgon2idAsync,
): Promise<VaultKeyBundle> {
  if (dek.length !== 32) {
    throw new Error("DEK must be 32 bytes (256 bits)");
  }
  if (newMasterPassword.length < 8) {
    throw new Error("Vault Master Password must be at least 8 characters");
  }

  const nextKdfParams = kdfParams ?? bundle.kdf_params;
  const nextMasterSalt = randomBytes(16);
  const nextMasterKek = await deriveKey(newMasterPassword, nextMasterSalt, nextKdfParams);
  try {
    const wrappedDekMaster = encryptDualLayer(nextMasterKek, dek, VAULT_DEK_MASTER_AAD);
    return {
      ...bundle,
      kdf_params: { ...nextKdfParams },
      master_salt_b64: toBase64(nextMasterSalt),
      wrapped_dek_master: wrappedDekMaster,
    };
  } finally {
    zeroizeBytes(nextMasterKek);
  }
}
