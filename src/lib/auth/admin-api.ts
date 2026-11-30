import type { NextResponse } from "next/server";

import { adminSession } from "@/lib/auth/admin";
import { AuthStoreNotConfiguredError } from "@/lib/auth/repo";
import { jsonError } from "@/lib/http";
import type { SessionData } from "@/lib/session";

export type AdminApiResult =
  | { ok: true; session: SessionData }
  | { ok: false; response: NextResponse };

/**
 * Resolves the admin behind an API request.
 *
 * Non-admins get the same 404 as a missing resource, so the invitation API
 * cannot be used to probe for admin accounts.
 */
export async function requireAdminApi(request: Request): Promise<AdminApiResult> {
  try {
    const session = await adminSession(request);
    if (!session) return { ok: false, response: jsonError("Not found.", 404) };
    return { ok: true, session };
  } catch (error) {
    if (error instanceof AuthStoreNotConfiguredError) {
      return { ok: false, response: jsonError("Invitations are not configured.", 503) };
    }
    console.error("[admin/invitations]", error instanceof Error ? error.name : "UnknownError");
    return {
      ok: false,
      response: jsonError("Invitations are temporarily unavailable.", 503),
    };
  }
}
