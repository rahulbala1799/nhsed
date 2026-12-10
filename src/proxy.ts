import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { COOKIE_NAME, cookieOptions, refreshSession } from "@/lib/auth/token";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const token = request.cookies.get(COOKIE_NAME)?.value;
  const refreshed = token ? await refreshSession(token) : null;

  if (pathname === "/login") {
    if (refreshed) return NextResponse.redirect(new URL("/rota", request.url));
    return NextResponse.next();
  }

  if (!refreshed) {
    const response = NextResponse.redirect(new URL("/login", request.url));
    if (token) response.cookies.delete(COOKIE_NAME);
    return response;
  }

  const response = NextResponse.next();
  if (refreshed !== token) {
    response.cookies.set(COOKIE_NAME, refreshed, cookieOptions());
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
