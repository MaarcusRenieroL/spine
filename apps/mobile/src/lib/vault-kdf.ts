import type { Argon2idParams } from "@spine/crypto";
import { NativeModules } from "react-native";
import type { Argon2Options, Argon2Result } from "react-native-argon2";

interface NativeArgon2Module {
  argon2: (password: string, salt: string, options: Argon2Options) => Promise<Argon2Result>;
}

export class NativeVaultKdfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NativeVaultKdfError";
  }
}

function toHex(bytes: Uint8Array): string {
  let hex = "";
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, "0");
  }
  return hex;
}

function fromHex(hex: string, expectedBytes: number): Uint8Array {
  if (hex.length !== expectedBytes * 2 || !/^[0-9a-f]+$/i.test(hex)) {
    throw new NativeVaultKdfError("Native vault key derivation returned an invalid result");
  }

  const bytes = new Uint8Array(expectedBytes);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

const SAFE_KDF_LIMITS = {
  minMemoryKiB: 1_024,
  maxMemoryKiB: 262_144,
  maxIterations: 10,
  maxParallelism: 16,
  minKeyBytes: 32,
  maxKeyBytes: 64,
} as const;

export function assertSafeVaultKdfParams(params: Argon2idParams): void {
  if (
    !Number.isInteger(params.m) ||
    params.m < SAFE_KDF_LIMITS.minMemoryKiB ||
    params.m > SAFE_KDF_LIMITS.maxMemoryKiB
  ) {
    throw new NativeVaultKdfError("Vault KDF memory parameter is outside the safe range");
  }
  if (!Number.isInteger(params.t) || params.t < 1 || params.t > SAFE_KDF_LIMITS.maxIterations) {
    throw new NativeVaultKdfError("Vault KDF iteration parameter is outside the safe range");
  }
  if (!Number.isInteger(params.p) || params.p < 1 || params.p > SAFE_KDF_LIMITS.maxParallelism) {
    throw new NativeVaultKdfError("Vault KDF parallelism parameter is outside the safe range");
  }
  if (
    !Number.isInteger(params.dkLen) ||
    params.dkLen < SAFE_KDF_LIMITS.minKeyBytes ||
    params.dkLen > SAFE_KDF_LIMITS.maxKeyBytes
  ) {
    throw new NativeVaultKdfError("Vault KDF key length is outside the safe range");
  }
}

/**
 * Runs the vault's memory-hard KDF in native code instead of pure-JS Hermes.
 * No JavaScript fallback: silently doing so would reintroduce multi-second
 * unlocks and make a missing native build look like a wrong password.
 */
export async function deriveVaultKeyNative(
  secret: string | Uint8Array,
  salt: Uint8Array,
  params: Argon2idParams,
): Promise<Uint8Array> {
  if (typeof secret !== "string") {
    throw new NativeVaultKdfError("Native vault key derivation requires a text password");
  }
  assertSafeVaultKdfParams(params);

  const nativeModule = NativeModules.RNArgon2 as NativeArgon2Module | undefined;
  if (typeof nativeModule?.argon2 !== "function") {
    throw new NativeVaultKdfError(
      "Native Vault unlock is unavailable in Expo Go. Open Vault in a Spine development or production build.",
    );
  }

  try {
    const result = await nativeModule.argon2(secret, toHex(salt), {
      memory: params.m,
      iterations: params.t,
      parallelism: params.p,
      hashLength: params.dkLen,
      mode: "argon2id",
      saltEncoding: "hex",
    });
    return fromHex(result.rawHash, params.dkLen);
  } catch (error) {
    if (error instanceof NativeVaultKdfError) throw error;
    throw new NativeVaultKdfError(
      "Native Vault key derivation failed. Restart the app and try again.",
    );
  }
}
