/**
 * In-memory auth store for Playwright and local development.
 *
 * Enabled only with `AUTH_DB_MOCK=1` outside production. State lives on
 * `globalThis` because Next bundles each route and page separately: a
 * module-level Map would give the login route a different store than the
 * admin page, which is exactly the bug this store exists to avoid.
 */

import { randomUUID } from "node:crypto";
import { createInvitationToken, invitationStatus, INVITATION_TTL_MS } from "@/lib/auth/invitations";
import type {
  AuthRepo,
  AuthUser,
  Invitation,
  InvitationView,
  PasswordUser,
  RegistrationResult,
} from "@/lib/auth/types";

interface MemoryUser {
  id: string;
  identifier: string;
  passwordHash: string | null;
  authMethod: "sso" | "password";
  isAdmin: boolean;
  createdAt: string;
}

interface MemoryInvitation {
  id: string;
  token: string;
  createdByUserId: string;
  createdAt: string;
  expiresAt: string;
  consumedAt: string | null;
  consumedByUserId: string | null;
}

interface MemoryState {
  users: MemoryUser[];
  invitations: MemoryInvitation[];
}

const MEMORY_KEY = "__sgAuthMemoryV1";
const DEFAULT_ADMIN_EMAIL = "admin@gmail.com";

function state(): MemoryState {
  const holder = globalThis as typeof globalThis & { [MEMORY_KEY]?: MemoryState };
  holder[MEMORY_KEY] ??= { users: [], invitations: [] };
  return holder[MEMORY_KEY];
}

/** Test helper: wipe the store between specs. */
export function resetMemoryAuthStore(): void {
  (globalThis as typeof globalThis & { [MEMORY_KEY]?: MemoryState })[MEMORY_KEY] = {
    users: [],
    invitations: [],
  };
}

function adminEmail(): string {
  return (process.env.AUTH_MOCK_ADMIN_EMAIL ?? DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
}

function toUser(user: MemoryUser): AuthUser {
  return {
    id: user.id,
    identifier: user.identifier,
    authMethod: user.authMethod,
    isAdmin: user.isAdmin,
  };
}

function toInvitation(
  invitation: MemoryInvitation,
  owner: MemoryUser | undefined,
  consumer: MemoryUser | undefined,
): InvitationView {
  const row: Invitation = {
    id: invitation.id,
    token: invitation.token,
    createdByUserId: invitation.createdByUserId,
    createdBy: owner?.identifier ?? "unknown",
    createdAt: invitation.createdAt,
    expiresAt: invitation.expiresAt,
    consumedAt: invitation.consumedAt,
    consumedByUserId: invitation.consumedByUserId,
    consumedBy: consumer?.identifier ?? null,
  };
  return {
    ...row,
    status: invitationStatus({ consumedAt: row.consumedAt, expiresAt: row.expiresAt }),
  };
}

function view(invitation: MemoryInvitation): InvitationView {
  const { users } = state();
  return toInvitation(
    invitation,
    users.find((user) => user.id === invitation.createdByUserId),
    invitation.consumedByUserId
      ? users.find((user) => user.id === invitation.consumedByUserId)
      : undefined,
  );
}

function byToken(token: string): MemoryInvitation | undefined {
  return state().invitations.find((invitation) => invitation.token === token);
}

export function createMemoryAuthRepo(): AuthRepo {
  return {
    async ensureSsoUser(email) {
      const normalized = email.trim().toLowerCase();
      const existing = state().users.find(
        (user) => user.authMethod === "sso" && user.identifier.toLowerCase() === normalized,
      );
      if (existing) return toUser(existing);

      const user: MemoryUser = {
        id: randomUUID(),
        identifier: normalized,
        passwordHash: null,
        authMethod: "sso",
        isAdmin: normalized === adminEmail(),
        createdAt: new Date().toISOString(),
      };
      state().users.push(user);
      return toUser(user);
    },

    async findPasswordUser(username) {
      const normalized = username.trim().toLowerCase();
      const user = state().users.find(
        (row) =>
          row.authMethod === "password" && row.identifier.toLowerCase() === normalized,
      );
      if (!user || !user.passwordHash) return null;
      const passwordUser: PasswordUser = { ...toUser(user), passwordHash: user.passwordHash };
      return passwordUser;
    },

    async isAdmin(userId) {
      return state().users.some((user) => user.id === userId && user.isAdmin);
    },

    async usernameTaken(username) {
      const normalized = username.trim().toLowerCase();
      return state().users.some((user) => user.identifier.toLowerCase() === normalized);
    },

    async registerWithInvitation({ token, username, passwordHash }): Promise<RegistrationResult> {
      const invitation = byToken(token);
      if (
        !invitation ||
        invitationStatus({ consumedAt: invitation.consumedAt, expiresAt: invitation.expiresAt }) !==
          "active"
      ) {
        return { ok: false, reason: "invitation" };
      }
      const normalized = username.trim().toLowerCase();
      if (state().users.some((user) => user.identifier.toLowerCase() === normalized)) {
        return { ok: false, reason: "username_taken" };
      }

      const user: MemoryUser = {
        id: randomUUID(),
        identifier: username.trim(),
        passwordHash,
        authMethod: "password",
        isAdmin: false,
        createdAt: new Date().toISOString(),
      };
      state().users.push(user);
      invitation.consumedAt = new Date().toISOString();
      invitation.consumedByUserId = user.id;
      return { ok: true, user: toUser(user) };
    },

    async findInvitationByToken(token) {
      const invitation = byToken(token);
      return invitation ? view(invitation) : null;
    },

    async listInvitations() {
      return [...state().invitations]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(view);
    },

    async createInvitation(createdByUserId) {
      const invitation: MemoryInvitation = {
        id: randomUUID(),
        token: createInvitationToken(),
        createdByUserId,
        createdAt: new Date().toISOString(),
        expiresAt: new Date(Date.now() + INVITATION_TTL_MS).toISOString(),
        consumedAt: null,
        consumedByUserId: null,
      };
      state().invitations.push(invitation);
      return view(invitation);
    },

    async reactivateInvitation(id) {
      const invitation = state().invitations.find((row) => row.id === id);
      if (!invitation || invitation.consumedAt) return false;
      if (invitationStatus(invitation) !== "expired") return false;
      invitation.expiresAt = new Date(Date.now() + INVITATION_TTL_MS).toISOString();
      return true;
    },

    async deleteInvitation(id) {
      const { invitations } = state();
      const index = invitations.findIndex((row) => row.id === id && !row.consumedAt);
      if (index === -1) return false;
      invitations.splice(index, 1);
      return true;
    },
  };
}
