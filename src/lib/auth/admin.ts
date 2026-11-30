/**
 * Admin gate for the invitation screen and its API.
 *
 * Auth only proves *who* someone is; `is_admin` is read from the database on
 * every request so revoking it takes effect immediately. Callers translate a
 * null result into a 404 (never "403"), so the screen's existence is not
 * advertised to non-admins.
 */

import { authRepo } from "@/lib/auth/repo";
import { currentSession } from "@/lib/current-user";
import type { SessionData } from "@/lib/session";

/** Throws `AuthStoreNotConfiguredError` only when no store is configured. */
export async function adminSession(request: Request): Promise<SessionData | null> {
  const session = await currentSession(request);
  if (!session?.sub) return null;
  const admin = await authRepo().isAdmin(session.sub);
  return admin ? session : null;
}
