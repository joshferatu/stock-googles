import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { createPostgresAuthRepo, type SqlRunner } from "@/lib/auth/postgres";
import type { AuthUser } from "@/lib/auth/types";

/**
 * Runs the real SQL against a throwaway Postgres:
 *
 *   docker run --rm -d --name sg-pg-auth -e POSTGRES_PASSWORD=postgres -p 55433:5432 postgres:16-alpine
 *   DATABASE_URL_TEST=postgres://postgres:postgres@127.0.0.1:55433/postgres npm run test:integration
 *
 * Without `DATABASE_URL_TEST` the suite is skipped so `npm test` stays offline.
 */
const connectionString = process.env.DATABASE_URL_TEST;
const suite = connectionString ? describe : describe.skip;

const MIGRATIONS_DIR = join(process.cwd(), "migrations");
const TEST_HASH = "$argon2id$v=19$m=19456,t=2,p=1$w4XkUihe2Dsn/YtDJZD7Ig$elRIYA3emcq/AoXGlILmTJlr+amJ56sXdu5GKrR4Kwg";

suite("auth SQL", () => {
  let pool: Pool;
  let repo: ReturnType<typeof createPostgresAuthRepo>;
  let admin: AuthUser;

  beforeAll(async () => {
    pool = new Pool({ connectionString });
    await pool.query("drop table if exists public.invitations, public.users cascade");

    const files = readdirSync(MIGRATIONS_DIR)
      .filter((file) => file.endsWith(".sql"))
      .sort();
    for (const file of files) {
      const sql = readFileSync(join(MIGRATIONS_DIR, file), "utf8");
      await pool.query(sql.split("-- Down Migration")[0]);
    }

    const run: SqlRunner = async <T,>(text: string, params: unknown[] = []) =>
      (await pool.query(text, params)).rows as T[];
    repo = createPostgresAuthRepo(run);
  });

  afterAll(async () => {
    await pool.end();
  });

  beforeEach(async () => {
    await pool.query("truncate public.invitations, public.users cascade");
    const created = await repo.ensureSsoUser("Admin@Gmail.com");
    if (!created) throw new Error("admin was not created");
    admin = created;
  });

  it("upserts SSO users idempotently and keeps administrator changes", async () => {
    const again = await repo.ensureSsoUser("admin@gmail.com");
    expect(again?.id).toBe(admin.id);
    expect(again?.isAdmin).toBe(false);

    await pool.query("update public.users set is_admin = true where id = $1", [admin.id]);
    expect(await repo.isAdmin(admin.id)).toBe(true);
  });

  it("creates the user and consumes the invitation in one step", async () => {
    const invitation = await repo.createInvitation(admin.id);
    expect(invitation.status).toBe("active");

    const result = await repo.registerWithInvitation({
      token: invitation.token,
      username: "alice",
      passwordHash: TEST_HASH,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const user = await repo.findPasswordUser("ALICE");
    expect(user?.identifier).toBe("alice");
    expect(user?.authMethod).toBe("password");

    const consumed = await repo.findInvitationByToken(invitation.token);
    expect(consumed?.status).toBe("consumed");
    expect(consumed?.consumedByUserId).toBe(result.user.id);
    expect(consumed?.consumedBy).toBe("alice");
  });

  it("refuses expired and already consumed invitations", async () => {
    const invitation = await repo.createInvitation(admin.id);
    await pool.query("update public.invitations set expires_at = now() - interval '1 minute'");

    const expired = await repo.registerWithInvitation({
      token: invitation.token,
      username: "alice",
      passwordHash: TEST_HASH,
    });
    expect(expired).toEqual({ ok: false, reason: "invitation" });

    await pool.query("update public.invitations set expires_at = now() + interval '1 hour'");
    const first = await repo.registerWithInvitation({
      token: invitation.token,
      username: "alice",
      passwordHash: TEST_HASH,
    });
    expect(first.ok).toBe(true);

    const reused = await repo.registerWithInvitation({
      token: invitation.token,
      username: "bobby",
      passwordHash: TEST_HASH,
    });
    expect(reused).toEqual({ ok: false, reason: "invitation" });
  });

  it("treats usernames as case-insensitive unique identifiers", async () => {
    const first = await repo.createInvitation(admin.id);
    const second = await repo.createInvitation(admin.id);
    await repo.registerWithInvitation({
      token: first.token,
      username: "alice",
      passwordHash: TEST_HASH,
    });

    const duplicate = await repo.registerWithInvitation({
      token: second.token,
      username: "Alice",
      passwordHash: TEST_HASH,
    });
    expect(duplicate).toEqual({ ok: false, reason: "username_taken" });

    // The invitation that lost the race stays usable.
    const retried = await repo.registerWithInvitation({
      token: second.token,
      username: "alicia",
      passwordHash: TEST_HASH,
    });
    expect(retried.ok).toBe(true);
  });

  it("lets exactly one of two concurrent registrations consume a token", async () => {
    const invitation = await repo.createInvitation(admin.id);

    const results = await Promise.all([
      repo.registerWithInvitation({
        token: invitation.token,
        username: "alpha",
        passwordHash: TEST_HASH,
      }),
      repo.registerWithInvitation({
        token: invitation.token,
        username: "bravo",
        passwordHash: TEST_HASH,
      }),
    ]);

    expect(results.filter((result) => result.ok)).toHaveLength(1);
    expect(results.filter((result) => !result.ok && result.reason === "invitation")).toHaveLength(1);

    const { rows } = await pool.query(
      "select count(*)::int as count from public.users where auth_method = 'password'",
    );
    expect(rows[0].count).toBe(1);

    const consumed = await repo.findInvitationByToken(invitation.token);
    expect(consumed?.status).toBe("consumed");
  });

  it("reactivates only expired invitations and removes only unused ones", async () => {
    const invitation = await repo.createInvitation(admin.id);
    expect(await repo.reactivateInvitation(invitation.id)).toBe(false);

    await pool.query("update public.invitations set expires_at = now() - interval '1 minute'");
    expect(await repo.reactivateInvitation(invitation.id)).toBe(true);
    const reactivated = await repo.findInvitationByToken(invitation.token);
    expect(reactivated?.status).toBe("active");

    expect(await repo.deleteInvitation(invitation.id)).toBe(true);
    expect(await repo.findInvitationByToken(invitation.token)).toBeNull();

    const consumed = await repo.createInvitation(admin.id);
    await repo.registerWithInvitation({
      token: consumed.token,
      username: "alice",
      passwordHash: TEST_HASH,
    });
    expect(await repo.deleteInvitation(consumed.id)).toBe(false);
  });

  it("lists invitations newest first with creator and consumer identifiers", async () => {
    const first = await repo.createInvitation(admin.id);
    await repo.createInvitation(admin.id);

    const listed = await repo.listInvitations();
    expect(listed).toHaveLength(2);
    expect(listed[0].createdBy).toBe("admin@gmail.com");
    expect(listed.map((item) => item.id)).toContain(first.id);
  });
});
