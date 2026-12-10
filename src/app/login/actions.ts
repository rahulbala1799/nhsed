"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { compare } from "bcryptjs";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { clearLoginFailures, loginBlocked, recordLoginFailure } from "@/lib/auth/rate-limit";
import { COOKIE_NAME, authConfigured, cookieOptions, signSession } from "@/lib/auth/token";

export interface LoginState {
  error: string;
}

function decodePasswordHash(raw: string): string {
  if (raw.startsWith("base64:")) return Buffer.from(raw.slice("base64:".length), "base64").toString("utf8");
  return raw;
}

function sameText(left: string, right: string): boolean {
  const a = createHash("sha256").update(left).digest();
  const b = createHash("sha256").update(right).digest();
  return timingSafeEqual(a, b);
}

export async function login(_state: LoginState, formData: FormData): Promise<LoginState> {
  if (!authConfigured()) {
    return { error: "Sign-in is not configured. Set the admin username, password hash, and session secret." };
  }

  const headerStore = await headers();
  const ip = headerStore.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (loginBlocked(ip)) {
    return { error: "Too many attempts. Wait a few minutes and try again." };
  }

  const username = String(formData.get("username") ?? "");
  const password = String(formData.get("password") ?? "");
  const expectedUser = process.env.ADMIN_USERNAME ?? "";
  const hash = decodePasswordHash(process.env.ADMIN_PASSWORD_HASH ?? "");
  if (!hash.startsWith("$2")) {
    return {
      error: "The password hash was not loaded. Set ADMIN_PASSWORD_HASH to the base64: line from npm run auth:hash.",
    };
  }

  let passwordOk = false;
  try {
    passwordOk = await compare(password, hash);
  } catch {
    passwordOk = false;
  }
  const userOk = sameText(username, expectedUser);

  if (!userOk || !passwordOk) {
    recordLoginFailure(ip);
    await new Promise((resolve) => setTimeout(resolve, 400));
    return { error: "Those details are not recognised." };
  }

  clearLoginFailures(ip);
  const token = await signSession();
  const jar = await cookies();
  jar.set(COOKIE_NAME, token, cookieOptions());
  redirect("/rota");
}

export async function logout(): Promise<void> {
  const jar = await cookies();
  jar.delete(COOKIE_NAME);
  redirect("/login");
}
