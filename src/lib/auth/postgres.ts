/**
 * Postgres implementation of the user/invitation store.
 *
 * All auth SQL lives in this file so `tests/integration/auth-db.test.ts` can run
 * exactly the statements the app runs (against a throwaway Postgres) instead of
 * a hand-copied approximation. Queries are plain text + parameters because the
 * Neon HTTP client supports `query(text, params)`; the integration test runs the
 * same constants through `pg`.
 */

import { db } from "@/lib/db";
import { createInvitationToken, invitationStatus } from "@/lib/auth/invitations";
import type {
  AuthRepo,
  AuthUser,
  Invitation,
  InvitationView,
  PasswordUser,
  RegistrationResult,
} from "@/lib/auth/types";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const USER_COLUMNS = "id, identifier, auth_method, is_admin";

/** One statement: lock the invitation, insert the user, consume the token. */
export const REGISTER_SQL = `
  with invitation as (
    select id
    from public.invitations
    where token = $1
      and consumed_at is null
      and expires_at > now()
    for update
  ), new_user as (
    insert into public.users (identifier, password_hash, auth_method, is_admin)
    select $2, $3, 'password', false
    from invitation
    returning ${USER_COLUMNS}
  ), consumed as (
    update public.invitations i
    set consumed_at = now(), consumed_by_user_id = new_user.id
    from new_user
    where i.id = (select id from invitation)
    returning i.id
  )
  select ${USER_COLUMNS.replace(/(\w+)/g, "new_user.$1")}
  from new_user, consumed
`;

export const INVITATION_SELECT = `
  select i.id, i.token, i.created_by_user_id, i.created_at, i.expires_at,
         i.consumed_at, i.consumed_by_user_id,
         cu.identifier as created_by,
         uu.identifier as consumed_by
  from public.invitations i
  join public.users cu on cu.id = i.created_by_user_id
  left join public.users uu on uu.id = i.consumed_by_user_id
`;

interface UserRow {
  id: string;
  identifier: string;
  auth_method: "sso" | "password";
  is_admin: boolean;
}

interface PasswordRow extends UserRow {
  password_hash: string;
}

interface InvitationRow {
  id: string;
  token: string;
  created_by_user_id: string;
  created_by: string;
  created_at: string | Date;
  expires_at: string | Date;
  consumed_at: string | Date | null;
  consumed_by_user_id: string | null;
  consumed_by: string | null;
}

function iso(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

function toUser(row: UserRow): AuthUser {
  return {
    id: row.id,
    identifier: row.identifier,
    authMethod: row.auth_method,
    isAdmin: row.is_admin,
  };
}

function toInvitation(row: InvitationRow): InvitationView {
  const invitation: Invitation = {
    id: row.id,
    token: row.token,
    createdByUserId: row.created_by_user_id,
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    expiresAt: iso(row.expires_at),
    consumedAt: row.consumed_at ? iso(row.consumed_at) : null,
    consumedByUserId: row.consumed_by_user_id,
    consumedBy: row.consumed_by,
  };
  return {
    ...invitation,
    status: invitationStatus({
      consumedAt: invitation.consumedAt,
      expiresAt: invitation.expiresAt,
    }),
  };
}

/** Minimal SQL surface: both Neon's HTTP client and `pg` can satisfy it. */
export interface SqlRunner {
  <T>(text: string, params?: unknown[]): Promise<T[]>;
}

/** `db().query` is typed for Neon's array-mode generics; these rows are plain objects. */
const neonSql: SqlRunner = async <T,>(text: string, params: unknown[] = []) =>
  (await db().query(text, params)) as T[];

function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "23505";
}

export function createPostgresAuthRepo(run: SqlRunner = neonSql): AuthRepo {
  async function loadInvitation(id: string): Promise<InvitationView | null> {
    const rows = await run<InvitationRow>(`${INVITATION_SELECT} where i.id = $1`, [id]);
    return rows[0] ? toInvitation(rows[0]) : null;
  }

  return {
    async ensureSsoUser(email) {
      const normalized = email.trim().toLowerCase();
      const inserted = (await run<UserRow>(
        `insert into public.users (identifier, auth_method)
         values ($1, 'sso')
         on conflict do nothing
         returning ${USER_COLUMNS}`,
        [normalized],
      )) as UserRow[];
      if (inserted[0]) return toUser(inserted[0]);

      const existing = (await run<UserRow>(
        `select ${USER_COLUMNS} from public.users
         where auth_method = 'sso' and lower(identifier) = lower($1)
         limit 1`,
        [normalized],
      )) as UserRow[];
      return existing[0] ? toUser(existing[0]) : null;
    },

    async findPasswordUser(username) {
      const rows = (await run<PasswordRow>(
        `select ${USER_COLUMNS}, password_hash from public.users
         where auth_method = 'password' and lower(identifier) = lower($1)
         limit 1`,
        [username.trim()],
      )) as PasswordRow[];
      const row = rows[0];
      if (!row) return null;
      const user: PasswordUser = { ...toUser(row), passwordHash: row.password_hash };
      return user;
    },

    async isAdmin(userId) {
      if (!UUID_PATTERN.test(userId)) return false;
      const rows = (await run<{ is_admin: boolean }>(
        "select is_admin from public.users where id = $1::uuid limit 1",
        [userId],
      )) as { is_admin: boolean }[];
      return rows[0]?.is_admin === true;
    },

    async usernameTaken(username) {
      const rows = (await run<{ exists: boolean }>(
        "select exists (select 1 from public.users where lower(identifier) = lower($1)) as exists",
        [username.trim()],
      )) as { exists: boolean }[];
      return rows[0]?.exists === true;
    },

    async registerWithInvitation({ token, username, passwordHash }): Promise<RegistrationResult> {
      try {
        const rows = (await run<UserRow>(REGISTER_SQL, [
          token,
          username,
          passwordHash,
        ])) as UserRow[];
        const row = rows[0];
        if (!row) return { ok: false, reason: "invitation" };
        return { ok: true, user: toUser(row) };
      } catch (error) {
        // The unique index is the real guard against a race with an SSO email
        // or another registration; the pre-check only exists for nicer errors.
        if (isUniqueViolation(error)) return { ok: false, reason: "username_taken" };
        throw error;
      }
    },

    async findInvitationByToken(token) {
      const rows = await run<InvitationRow>(`${INVITATION_SELECT} where i.token = $1`, [token]);
      return rows[0] ? toInvitation(rows[0]) : null;
    },

    async listInvitations() {
      const rows = await run<InvitationRow>(`${INVITATION_SELECT} order by i.created_at desc`);
      return rows.map(toInvitation);
    },

    async createInvitation(createdByUserId) {
      const rows = (await run<{ id: string }>(
        `insert into public.invitations (token, created_by_user_id, expires_at)
         values ($1, $2::uuid, now() + interval '24 hours')
         returning id`,
        [createInvitationToken(), createdByUserId],
      )) as { id: string }[];
      const created = rows[0] ? await loadInvitation(rows[0].id) : null;
      if (!created) throw new Error("Invitation could not be created.");
      return created;
    },

    async reactivateInvitation(id) {
      if (!UUID_PATTERN.test(id)) return false;
      const rows = (await run<{ id: string }>(
        `update public.invitations
         set expires_at = now() + interval '24 hours'
         where id = $1::uuid and consumed_at is null and expires_at < now()
         returning id`,
        [id],
      )) as { id: string }[];
      return rows.length > 0;
    },

    async deleteInvitation(id) {
      if (!UUID_PATTERN.test(id)) return false;
      const rows = (await run<{ id: string }>(
        "delete from public.invitations where id = $1::uuid and consumed_at is null returning id",
        [id],
      )) as { id: string }[];
      return rows.length > 0;
    },
  };
}
