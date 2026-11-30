import { NextResponse, type NextRequest } from "next/server";

import {
  authConfig,
  safeNextPath,
  SESSION_COOKIE,
  sessionKey,
  verifySessionToken,
} from "./lib/session";

function redirect(request: NextRequest, path: string) {
  return NextResponse.redirect(new URL(path, request.url));
}

function nextQuery(value: string | null): string {
  const next = safeNextPath(value);
  return next !== "/" ? `?next=${encodeURIComponent(next)}` : "";
}

export async function middleware(request: NextRequest) {
  const config = authConfig();
  const { pathname, search } = request.nextUrl;

  // Public regardless of how the app is configured.
  if (pathname.startsWith("/api/auth/")) return NextResponse.next();
  if (pathname === "/offline" || pathname === "/privacy") return NextResponse.next();

  if (!config.required) {
    if (pathname.startsWith("/login") || pathname.startsWith("/register")) {
      return redirect(request, "/");
    }
    return NextResponse.next();
  }

  const session = await verifySessionToken(
    request.cookies.get(SESSION_COOKIE)?.value,
    config.secret,
  );
  // Password sessions carry a username instead of an email.
  const authenticated = Boolean(sessionKey(session));

  // An invitation link must stay reachable: signed-in visitors are sent home.
  if (pathname === "/register") {
    if (authenticated) return redirect(request, "/");
    return NextResponse.next();
  }

  // The admin page checks `is_admin` itself (and 404s); the gate here is auth only.
  if (pathname.startsWith("/admin") && !authenticated) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        { error: "Unauthorized" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    return redirect(request, `/login${nextQuery(`${pathname}${search}`)}`);
  }

  if (pathname === "/login" || pathname === "/login/google") {
    if (authenticated) return redirect(request, "/");
    if (pathname === "/login/google" && !config.sso) return redirect(request, "/login");
    return NextResponse.next();
  }

  if (authenticated) return NextResponse.next();

  if (pathname.startsWith("/api/")) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: { "Cache-Control": "no-store" } },
    );
  }

  return redirect(request, `/login${nextQuery(`${pathname}${search}`)}`);
}

export const config = {
  matcher: [
    // Everything except Next.js internals, static assets and the PWA manifest.
    "/((?!_next/static|_next/image|favicon.ico|favicon.svg|icon.png|icons/|manifest.webmanifest|sw.js|robots.txt).*)",
  ],
};
