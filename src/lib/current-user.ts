/**
 * Resolves the signed-in identity for user-owned data.
 *
 * The session cookie is the only source of identity: it is HMAC-signed and
 * carries either a Google-verified email or a password account's username, so
 * routes never trust client-supplied ids.
 */

import {
  authConfig,
  readCookie,
  SESSION_COOKIE,
  sessionKey,
  type SessionData,
  verifySessionToken,
} from "@/lib/session";

/** The verified session, or null when the request is not authenticated. */
export async function currentSession(request: Request): Promise<SessionData | null> {
  const { secret } = authConfig();
  const token = readCookie(request, SESSION_COOKIE);
  return verifySessionToken(token, secret);
}

/**
 * The stable identity used to key per-user data.
 *
 * SSO users are keyed by their verified email, password users by the stored
 * username. Both go through `sessionKey`, so they share one case-insensitive
 * namespace; the identifier unique index makes collisions impossible.
 */
export async function currentUserKey(request: Request): Promise<string | null> {
  return sessionKey(await currentSession(request));
}

/** Returns the verified email, or null for password users / anonymous requests. */
export async function currentUserEmail(request: Request): Promise<string | null> {
  return (await currentSession(request))?.email ?? null;
}
