/**
 * Shared types for the user/invitation store.
 *
 * `AuthRepo` is implemented by Postgres for real deployments and by an
 * in-memory fake for Playwright runs (see `memory.ts`). Keeping the interface
 * small means the routes never care which one is in use.
 */

import type { InvitationStatus } from "@/lib/auth/invitations";

export type AuthMethod = "sso" | "password";

export interface AuthUser {
  id: string;
  /** Google email for SSO accounts, username for password accounts. */
  identifier: string;
  authMethod: AuthMethod;
  isAdmin: boolean;
}

export interface PasswordUser extends AuthUser {
  passwordHash: string;
}

export interface Invitation {
  id: string;
  token: string;
  createdByUserId: string;
  /** Identifier of the admin who created it. */
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  consumedAt: string | null;
  consumedByUserId: string | null;
  /** Identifier of the account that used it. */
  consumedBy: string | null;
}

export interface InvitationView extends Invitation {
  status: InvitationStatus;
}

export type RegistrationResult =
  | { ok: true; user: AuthUser }
  /** `invitation`: missing, expired, consumed or lost a race; `username_taken`: unique index. */
  | { ok: false; reason: "invitation" | "username_taken" };

export interface AuthRepo {
  /**
   * Best-effort SSO identity upsert. Returns the row, or null when the database
   * rejected the write (callers must still let the user in; the cookie is the
   * session, the row only carries `is_admin` and FK identity).
   */
  ensureSsoUser(email: string): Promise<AuthUser | null>;
  findPasswordUser(username: string): Promise<PasswordUser | null>;
  isAdmin(userId: string): Promise<boolean>;
  usernameTaken(username: string): Promise<boolean>;
  /** Consumes the invitation and creates the user atomically. */
  registerWithInvitation(input: {
    token: string;
    username: string;
    passwordHash: string;
  }): Promise<RegistrationResult>;
  findInvitationByToken(token: string): Promise<InvitationView | null>;
  listInvitations(): Promise<InvitationView[]>;
  createInvitation(createdByUserId: string): Promise<InvitationView>;
  /** Expired and unconsumed only; resets expiry to now + 24h. */
  reactivateInvitation(id: string): Promise<boolean>;
  /** Unconsumed only. */
  deleteInvitation(id: string): Promise<boolean>;
}
