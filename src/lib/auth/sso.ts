/**
 * Best-effort persistence for Google identities.
 *
 * The session cookie is still the only thing an SSO login needs; the row exists
 * so invitations can reference the admin (`created_by_user_id`) and so
 * `is_admin` can be granted with SQL. A missing database must never block a
 * Google sign-in, so every failure is swallowed (and logged by name only).
 */

import { authRepo } from "@/lib/auth/repo";
import type { AuthUser } from "@/lib/auth/types";

export async function ensureSsoUserRow(email: string): Promise<AuthUser | null> {
  try {
    return await authRepo().ensureSsoUser(email);
  } catch (error) {
    console.error("[auth/sso]", error instanceof Error ? error.name : "UnknownError");
    return null;
  }
}
