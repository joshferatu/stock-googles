import type { NextRequest } from "next/server";

import { invitationStatus } from "@/lib/auth/invitations";
import {
  clientIp,
  consumeRateLimit,
  inviteValidateIpKey,
  INVITE_VALIDATE_ATTEMPTS_PER_IP,
  INVITE_VALIDATE_WINDOW_MS,
  retryAfterSeconds,
} from "@/lib/auth/rate-limit";
import { authRepo } from "@/lib/auth/repo";
import { jsonError, jsonNoStore } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Cheap "is this link still usable?" check for the registration screen.
 *
 * The page validates server-side before rendering anyway; this endpoint exists
 * so a stale tab can refresh its state without submitting the form. It only
 * answers yes/no and never echoes the token.
 */
export async function GET(request: NextRequest) {
  const limit = await consumeRateLimit(
    inviteValidateIpKey(clientIp(request.headers)),
    INVITE_VALIDATE_ATTEMPTS_PER_IP,
    INVITE_VALIDATE_WINDOW_MS,
  );
  if (!limit.ok) {
    return jsonError("Too many requests. Please try again later.", 429, {
      "Retry-After": String(retryAfterSeconds(limit)),
    });
  }

  const token = new URL(request.url).searchParams.get("token")?.trim() ?? "";
  if (!token) return jsonError("Invitation token is required.", 400);

  try {
    const invitation = await authRepo().findInvitationByToken(token);
    return jsonNoStore({ valid: Boolean(invitation && invitationStatus(invitation) === "active") });
  } catch (error) {
    console.error("[auth/invite]", error instanceof Error ? error.name : "UnknownError");
    return jsonError("Invitations are temporarily unavailable.", 503);
  }
}
