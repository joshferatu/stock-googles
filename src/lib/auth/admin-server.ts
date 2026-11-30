import { cookies } from "next/headers";

import { authRepo } from "@/lib/auth/repo";
import { authConfig, SESSION_COOKIE, verifySessionToken } from "@/lib/session";

/**
 * Admin check for server components.
 *
 * Kept apart from `adminSession(request)` because pages read the cookie through
 * `next/headers`, while route handlers and middleware take a `Request`.
 */
export async function adminSessionFromCookies() {
  const config = authConfig();
  const store = await cookies();
  const session = await verifySessionToken(store.get(SESSION_COOKIE)?.value, config.secret);
  if (!session?.sub) return null;
  const admin = await authRepo().isAdmin(session.sub);
  return admin ? session : null;
}
