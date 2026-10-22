import { type AuthTokens, type AuthUser, AuthUserSchema } from "@spine/types";
import * as SecureStore from "expo-secure-store";

const TOKENS_KEY = "spine.auth.tokens";
const AUTH_USER_KEY = "spine.auth.user";
const SERVER_URL_KEY = "spine.auth.server_url";

export async function saveTokens(tokens: AuthTokens): Promise<void> {
  try {
    await SecureStore.setItemAsync(TOKENS_KEY, JSON.stringify(tokens));
  } catch {
    // Ignore storage failures in non-native environments.
  }
}

export async function loadTokens(): Promise<AuthTokens | null> {
  try {
    const raw = await SecureStore.getItemAsync(TOKENS_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthTokens;
  } catch {
    return null;
  }
}

export async function clearTokens(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(TOKENS_KEY);
  } catch {
    // Ignore storage failures in non-native environments.
  }
}

/**
 * Caches the last authenticated identity so a cold start can open the
 * account-scoped local Vault while the server is unreachable. This metadata
 * grants no decryption capability by itself; the Vault DEK and Master Password
 * remain separate.
 */
export async function saveAuthUser(user: AuthUser): Promise<void> {
  try {
    await SecureStore.setItemAsync(AUTH_USER_KEY, JSON.stringify(user));
  } catch {
    // Ignore storage failures in non-native environments.
  }
}

export async function loadAuthUser(): Promise<AuthUser | null> {
  try {
    const raw = await SecureStore.getItemAsync(AUTH_USER_KEY);
    if (!raw) return null;
    const parsed = AuthUserSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function clearAuthUser(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(AUTH_USER_KEY);
  } catch {
    // Ignore storage failures in non-native environments.
  }
}

export async function saveServerUrl(url: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(SERVER_URL_KEY, url);
  } catch {
    // Ignore storage failures in non-native environments.
  }
}

export async function loadServerUrl(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(SERVER_URL_KEY);
  } catch {
    return null;
  }
}
