import Constants from "expo-constants";

const FALLBACK_SERVER_URL = "http://127.0.0.1:3000";
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export function isLoopbackUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Resolves the default Spine server URL. When running in Expo Go / Metro on a
 * physical device, `hostUri` carries the dev machine's LAN IP (e.g.
 * `"192.168.1.12:8081"`), so we point port 3000 at that same LAN host.
 */
export function resolveDefaultServerUrl(hostUri?: string | null): string {
  const rawHostUri =
    hostUri !== undefined
      ? hostUri
      : (Constants.expoConfig?.hostUri ?? Constants.expoGoConfig?.debuggerHost ?? null);

  if (!rawHostUri) return FALLBACK_SERVER_URL;

  // Strip scheme if present, then extract hostname before port.
  const withoutScheme = rawHostUri.replace(/^[a-zA-Z]+:\/\//, "");
  const host = withoutScheme.split("/")[0]?.split(":")[0]?.trim() ?? "";

  if (!host || LOOPBACK_HOSTS.has(host.toLowerCase())) {
    return FALLBACK_SERVER_URL;
  }

  return `http://${host}:3000`;
}

export { normalizeServerUrl } from "./normalize-server-url";
