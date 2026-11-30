import type { NextRequest } from "next/server";

import { DUMMY_PASSWORD_HASH, verifyPassword } from "@/lib/auth/password";
import {
  clientIp,
  consumeRateLimit,
  loginIpKey,
  loginUsernameKey,
  LOGIN_ATTEMPTS_PER_IP,
  LOGIN_ATTEMPTS_PER_USERNAME,
  LOGIN_WINDOW_MS,
  retryAfterSeconds,
} from "@/lib/auth/rate-limit";
import { authRepo } from "@/lib/auth/repo";
import { jsonError, jsonNoStore } from "@/lib/http";
import { authConfig, createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const GENERIC_FAILURE = "That username and password do not match an account.";
const TOO_MANY = "Too many attempts. Please try again later.";

/**
 * Username + password sign-in.
 *
 * Unknown users are verified against a dummy hash so the response time does not
 * reveal whether the account exists, and every credential failure returns the
 * same message. Both the username and the IP are limited.
 */
export async function POST(request: NextRequest) {
  const config = authConfig();
  if (!config.secret || !config.password) {
    return jsonError("Password sign-in is not configured.", 503);
  }

  const body = (await request.json().catch(() => null)) as {
    username?: unknown;
    password?: unknown;
  } | null;
  const username = typeof body?.username === "string" ? body.username.trim() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!username || !password) {
    return jsonError("Enter your username and password.", 400);
  }

  const ip = clientIp(request.headers);
  const [byUsername, byIp] = await Promise.all([
    consumeRateLimit(loginUsernameKey(username), LOGIN_ATTEMPTS_PER_USERNAME, LOGIN_WINDOW_MS),
    consumeRateLimit(loginIpKey(ip), LOGIN_ATTEMPTS_PER_IP, LOGIN_WINDOW_MS),
  ]);
  if (!byUsername.ok || !byIp.ok) {
    const retryAfterMs = Math.max(byUsername.retryAfterMs, byIp.retryAfterMs);
    return jsonError(TOO_MANY, 429, {
      "Retry-After": String(retryAfterSeconds({ ok: false, retryAfterMs })),
    });
  }

  try {
    const user = await authRepo().findPasswordUser(username);
    const valid = await verifyPassword(user?.passwordHash ?? DUMMY_PASSWORD_HASH, password);
    if (!user || !valid) return jsonError(GENERIC_FAILURE, 401);

    const { token } = await createSessionToken(config.secret, {
      sub: user.id,
      username: user.identifier,
    });
    const response = jsonNoStore({ ok: true, username: user.identifier });
    response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
    return response;
  } catch (error) {
    console.error("[auth/login]", error instanceof Error ? error.name : "UnknownError");
    return jsonError("Sign-in is temporarily unavailable. Please try again.", 503);
  }
}
