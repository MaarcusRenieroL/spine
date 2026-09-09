import { generateTotpCode } from "@spine/crypto";

export interface ParsedTotpConfig {
  secret: string;
  issuer?: string;
  account?: string;
  period: number;
  digits: number;
}

export function parseTotpInput(input: string): ParsedTotpConfig {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error("TOTP secret is empty");
  }

  if (trimmed.toLowerCase().startsWith("otpauth://")) {
    const parsed = new URL(trimmed);
    const secret = parsed.searchParams.get("secret")?.replace(/\s+/g, "").toUpperCase() ?? "";
    if (!secret) {
      throw new Error("otpauth URI is missing secret parameter");
    }
    const periodRaw = Number(parsed.searchParams.get("period") ?? "30");
    const digitsRaw = Number(parsed.searchParams.get("digits") ?? "6");
    const period = Number.isFinite(periodRaw) && periodRaw > 0 ? Math.floor(periodRaw) : 30;
    const digits = digitsRaw === 8 ? 8 : 6;

    const rawLabel = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
    let issuer = parsed.searchParams.get("issuer") ?? undefined;
    let account: string | undefined = rawLabel || undefined;
    if (rawLabel.includes(":")) {
      const [labelIssuer, ...rest] = rawLabel.split(":");
      if (!issuer && labelIssuer) issuer = labelIssuer;
      account = rest.join(":").trim() || undefined;
    }

    return { secret, issuer, account, period, digits };
  }

  return {
    secret: trimmed.replace(/\s+/g, "").toUpperCase(),
    period: 30,
    digits: 6,
  };
}

export function computeLiveTotp(
  input: string,
  nowMs = Date.now(),
): { code: string; remainingSecs: number; period: number } {
  const cfg = parseTotpInput(input);
  const code = generateTotpCode(cfg.secret, nowMs, cfg.period, cfg.digits);
  const elapsedInWindow = Math.floor(nowMs / 1000) % cfg.period;
  const remainingSecs = cfg.period - elapsedInWindow;
  return { code, remainingSecs, period: cfg.period };
}

function escapeWifiField(value: string): string {
  return value.replace(/([\\;,:"])/g, "\\$1");
}

export function buildWifiQrPayload(params: {
  ssid: string;
  password?: string;
  security?: "WPA" | "WEP" | "nopass";
  hidden?: boolean;
}): string {
  const security = params.security ?? (params.password ? "WPA" : "nopass");
  const ssid = escapeWifiField(params.ssid);
  const password = security === "nopass" ? "" : escapeWifiField(params.password ?? "");
  const hidden = params.hidden ? "H:true;" : "";
  return `WIFI:T:${security};S:${ssid};P:${password};${hidden};`;
}
