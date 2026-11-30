import type { NextRequest } from "next/server";

import { hashPassword } from "@/lib/auth/password";
import {
  clientIp,
  consumeRateLimit,
  registerIpKey,
  REGISTER_ATTEMPTS_PER_IP,
  REGISTER_WINDOW_MS,
  retryAfterSeconds,
} from "@/lib/auth/rate-limit";
import { AuthStoreNotConfiguredError, authRepo } from "@/lib/auth/repo";
import { invitationStatus } from "@/lib/auth/invitations";
import { validatePassword, validateUsername } from "@/lib/auth/validation";
import { jsonError, jsonNoStore } from "@/lib/http";
import { authConfig, createSessionToken, SESSION_COOKIE, sessionCookieOptions } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const INVALID_INVITATION = "This invitation is no longer valid.";

/**
 * Creates a password account from a single-use invitation.
 *
 * The invitation is validated here *and* inside the store, where the lock,
 * insert and consume happen in one statement; the checks in this file exist so
 * the user gets a useful message instead of a generic failure.
 */
export async function POST(request: NextRequest) {
  const config = authConfig();
  if (!config.secret || !config.password) {
    return jsonError("Registration is not configured.", 503);
  }

  const ip = clientIp(request.headers);
  const limit = await consumeRateLimit(
    registerIpKey(ip),
    REGISTER_ATTEMPTS_PER_IP,
    REGISTER_WINDOW_MS,
  );
  if (!limit.ok) {
    return jsonError("Too many attempts. Please try again later.", 429, {
      "Retry-After": String(retryAfterSeconds(limit)),
    });
  }

  const body = (await request.json().catch(() => null)) as {
    token?: unknown;
    username?: unknown;
    password?: unknown;
  } | null;
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  const username = typeof body?.username === "string" ? body.username : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!token) return jsonError(INVALID_INVITATION, 404);

  try {
    const repo = authRepo();
    const invitation = await repo.findInvitationByToken(token);
    if (!invitation || invitationStatus(invitation) !== "active") {
      return jsonError(INVALID_INVITATION, 404);
    }

    const usernameCheck = validateUsername(username);
    if (!usernameCheck.ok) return jsonError(usernameCheck.message, 400);
    const trimmed = username.trim();

    const passwordCheck = validatePassword(password, trimmed);
    if (!passwordCheck.ok) return jsonError(passwordCheck.message, 400);

    if (await repo.usernameTaken(trimmed)) {
      return jsonError("That username is already taken.", 409);
    }

    const passwordHash = await hashPassword(password);
    const result = await repo.registerWithInvitation({ token, username: trimmed, passwordHash });
    if (!result.ok) {
      if (result.reason === "username_taken") {
        return jsonError("That username is already taken.", 409);
      }
      return jsonError(INVALID_INVITATION, 404);
    }

    const { token: sessionToken } = await createSessionToken(config.secret, {
      sub: result.user.id,
      username: result.user.identifier,
    });
    const response = jsonNoStore({ ok: true, username: result.user.identifier });
    response.cookies.set(SESSION_COOKIE, sessionToken, sessionCookieOptions());
    return response;
  } catch (error) {
    if (error instanceof AuthStoreNotConfiguredError) {
      return jsonError("Registration is not configured.", 503);
    }
    console.error("[auth/register]", error instanceof Error ? error.name : "UnknownError");
    return jsonError("Registration is temporarily unavailable. Please try again.", 503);
  }
}
