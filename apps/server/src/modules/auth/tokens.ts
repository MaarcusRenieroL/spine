import { randomBytes, sha256Hex } from "@spine/crypto";
import { SignJWT, jwtVerify } from "jose";

export interface AccessTokenPayload {
  sub: string;
  sid: string;
}

export async function signAccessToken(
  payload: AccessTokenPayload,
  jwtSecret: string,
  ttlSecs = 900,
): Promise<string> {
  const key = new TextEncoder().encode(jwtSecret);
  return new SignJWT({ sid: payload.sid })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${ttlSecs}s`)
    .sign(key);
}

export async function verifyAccessToken(
  token: string,
  jwtSecret: string,
): Promise<AccessTokenPayload | null> {
  try {
    const key = new TextEncoder().encode(jwtSecret);
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    if (typeof payload.sub !== "string" || typeof payload.sid !== "string") {
      return null;
    }
    return { sub: payload.sub, sid: payload.sid };
  } catch {
    return null;
  }
}

export function generateOpaqueToken(byteLength = 32): string {
  return Buffer.from(randomBytes(byteLength)).toString("base64url");
}

export function hashToken(token: string): string {
  return sha256Hex(token);
}
