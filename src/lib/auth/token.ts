import { SignJWT, jwtVerify } from "jose";

export const COOKIE_NAME = "rota_session";
const IDLE_MS = 30 * 60 * 1000;
const ABSOLUTE_SECONDS = 60 * 60 * 8;

function secretKey(): Uint8Array | null {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32) return null;
  return new TextEncoder().encode(secret);
}

export function authConfigured(): boolean {
  return Boolean(process.env.ADMIN_USERNAME && process.env.ADMIN_PASSWORD_HASH && secretKey());
}

export function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict" as const,
    path: "/",
    maxAge: ABSOLUTE_SECONDS,
  };
}

export async function signSession(): Promise<string> {
  const key = secretKey();
  if (!key) throw new Error("Session secret is not configured");
  return new SignJWT({ role: "admin", la: Date.now() })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("admin")
    .setIssuedAt()
    .setExpirationTime(`${ABSOLUTE_SECONDS}s`)
    .sign(key);
}

/** Returns a token to keep, a replacement token, or null when the session is dead. */
export async function refreshSession(token: string): Promise<string | null> {
  const key = secretKey();
  if (!key) return null;
  try {
    const { payload } = await jwtVerify(token, key);
    if (payload.role !== "admin" || payload.sub !== "admin") return null;
    const lastActive = Number(payload.la);
    if (!Number.isFinite(lastActive) || Date.now() - lastActive > IDLE_MS) return null;
    if (Date.now() - lastActive < 5 * 60 * 1000) return token;
    const exp = Number(payload.exp);
    return new SignJWT({ role: "admin", la: Date.now() })
      .setProtectedHeader({ alg: "HS256" })
      .setSubject("admin")
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(key);
  } catch {
    return null;
  }
}
