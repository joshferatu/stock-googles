/**
 * Invitation domain rules: token shape, lifetime and derived status.
 *
 * Status is never stored: a row is consumed if it was used, otherwise expired
 * if its expiry has passed, otherwise active. Keeping the derivation in one
 * place is what keeps the page, the API and the SQL filter in agreement.
 */

import { randomToken } from "@/lib/session";

export const INVITATION_TTL_HOURS = 24;
export const INVITATION_TTL_MS = INVITATION_TTL_HOURS * 60 * 60 * 1000;
export const INVITATION_TOKEN_BYTES = 32;

export type InvitationStatus = "active" | "expired" | "consumed";

/** 32 random bytes, base64url (43 characters, URL-safe, no padding). */
export function createInvitationToken(): string {
  return randomToken(INVITATION_TOKEN_BYTES);
}

export function invitationStatus(
  invitation: { consumedAt: string | null; expiresAt: string },
  now: number = Date.now(),
): InvitationStatus {
  if (invitation.consumedAt) return "consumed";
  const expiresAt = Date.parse(invitation.expiresAt);
  if (!Number.isFinite(expiresAt) || expiresAt <= now) return "expired";
  return "active";
}
