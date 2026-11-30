# Database migrations

The schema is versioned with [`node-pg-migrate`](https://salsita.github.io/node-pg-migrate/)
using plain SQL files. `migrations/` is the single source of truth: there is no
`schema.sql`, and no SQL is ever run by hand against production.

```
migrations/                    one SQL file per change, timestamps in the name
  1795887986265_init-user-state.sql   baseline: public.user_state
  <timestamp>_<name>.sql              everything after that
scripts/migrate-up.mjs         build-time runner (env loading + guard)
pgmigrations                   table node-pg-migrate writes to, one row per applied file
```

## The connection string

Migrations run over **`DATABASE_URL_UNPOOLED`**, the direct (non-pooled) Neon
connection. DDL and the advisory lock that serialises concurrent deploys should
not travel through the pooler that the app uses at runtime.

- Locally: copy it from Vercel → **Storage → Neon**, into `.env.local`.
  `vercel env pull` cannot download it — integration secrets are encrypted and
  arrive as the literal `[SENSITIVE]` placeholder.
- On Vercel: the Neon integration injects it into Preview and Production. The
  build fails on purpose if it is missing, rather than deploying a stale schema.
- Never commit it. `.env.local` is gitignored; `.env.example` documents the name only.

`scripts/migrate-up.mjs` reads `.env.local` and `.env` before running, because
`node-pg-migrate` itself only looks at `process.env`. Real environment variables
always win over file values.

## Commands

| Command | What it does |
| --- | --- |
| `npm run migrate:create -- <name>` | Creates `migrations/<timestamp>_<name>.sql` with empty `-- Up Migration` / `-- Down Migration` sections |
| `npm run migrate:up` | Applies every pending migration. This is also what `npm run build` runs |
| `npm run migrate:down` | Reverts the **most recent** applied migration; run it again for the one before |
| `npm run migrate` | The raw CLI. Any `node-pg-migrate` flag can be appended: `npm run migrate -- up --dry-run` prints the SQL without applying it |
| `npm run migrate -- <cmd> --help` | Flags for a specific command |

Use `--dry-run` before applying anything non-trivial:

```bash
npm run migrate -- up --dry-run
```

## Adding a migration

1. **Create the file.**

   ```bash
   npm run migrate:create -- add-currency-to-preferences
   ```

   This writes `migrations/<timestamp>_add-currency-to-preferences.sql`. Never
   rename an existing file: the filename is the migration's identity in
   `pgmigrations`.

2. **Write both directions.** Put the change between `-- Up Migration` and
   `-- Down Migration`, and write a `-- Down` that actually reverses it:

   ```sql
   -- Up Migration

   alter table public.user_state
     add column if not exists locale text;

   -- Down Migration

   alter table public.user_state
     drop column if exists locale;
   ```

3. **Apply it locally** (see the throwaway database recipe below) and check the
   result, `\d public.user_state` and `select name from pgmigrations`.

4. **Change the app in the same commit**: the types/normalisers in
   `src/lib/user-state.ts`, the Zod schema in `src/lib/user-state-schema.ts`, the
   SQL in `src/lib/user-state-repo.ts`, and `src/app/privacy/page.tsx` if what you
   store changes.

5. **Ship it.** A push to `main` (or any preview deployment) runs
   `npm run migrate:up` before `next build`, so the migration applies itself.
   There is no separate deploy step.

## Rules

- **Never edit a migration that has already run.** `pgmigrations` records it by
  name; editing the file changes nothing on databases that applied the old
  version and leaves environments silently diverged. Add a new migration instead.
- **Keep both sections.** A missing `-- Down Migration` means the change cannot be
  reverted on a scratch database, which is how it gets tested.
- **`if not exists` is for the baseline only.** `1795887986265_init-user-state`
  keeps it because the table predates migrations and the first run has to be a
  no-op there. New migrations should fail loudly if the schema is not what they
  expect.
- **One logical change per file**, so a revert is surgical.
- **DDL only.** Data backfills belong in the same migration if they are part of
  the schema change, but keep them short; each migration runs in a single
  transaction by default (`--single-transaction true`).

## Auth tables

`1796050963970_add-users.sql` creates `public.users` (one row per Google email or
password username, stored as a single `identifier`; Argon2id `password_hash` only
for password accounts; `is_admin`) and `1796050963971_add-invitations.sql` creates
`public.invitations` (hashed-free single-use token, 24 h expiry, creator and
consumer FKs). The app never signs anyone up by itself: an administrator opens
`/admin/invitations` and shares the generated `/register?token=…` link.

Promote the first administrator after their first Google sign-in:

```sql
update public.users set is_admin = true where lower(identifier) = lower('you@gmail.com');
```

`npm run test:integration` applies every migration's Up section to a throwaway
Postgres and exercises the registration SQL (including the concurrent
single-consumption case). Point it at the same container with
`DATABASE_URL_TEST=postgres://postgres:postgres@127.0.0.1:55432/postgres`; without
that variable the suite is skipped.

## Local verification against a throwaway database

No local Postgres is required — Docker is enough, and this is exactly how the
baseline was verified:

```bash
docker run -d --name sg-pg -e POSTGRES_PASSWORD=postgres -p 55432:5432 postgres:16-alpine

export DATABASE_URL_UNPOOLED="postgres://postgres:postgres@127.0.0.1:55432/postgres"
npm run migrate:up     # applies everything
npm run migrate:up     # second run must be a no-op
npm run migrate:down   # revert the last migration

docker rm -f sg-pg
```

To check the baseline against a database that already has the table (the state
your production database was in), create the table by hand first and then run
`migrate:up`: it must succeed and only add the `pgmigrations` row.

## Deployment

`package.json` wires migrations into the build:

```json
"build": "npm run migrate:up && next build"
```

There is no `vercel.json`, so this is the deploy command for every environment.

- **Production**: applies pending migrations, then builds.
- **Preview**: builds run the same step against whatever `DATABASE_URL_UNPOOLED`
  Vercel exposes to previews. If the Neon integration is configured to branch per
  preview, each preview migrates its own branch. **Check this before opening a PR
  with a migration**: if previews share the production database, a preview build
  will apply unmerged migrations to real data.
- **Failure is deliberate**: a missing `DATABASE_URL_UNPOOLED` (on Vercel) or a
  failing migration aborts the build. Deploying code that expects columns the
  database does not have is worse than a failed deploy.
- **Concurrency**: `node-pg-migrate` takes an advisory lock; if two builds start
  at once the second one fails fast (`advisory-lock-mode=fail`). Redeploy it.

## Rolling back

- On a scratch database: `npm run migrate:down`.
- In production: **write a new forward migration** that reverses the change and
  deploy it. `migrate:down` is not part of the deploy path, and dropping a column
  that a running deployment still reads will break it.
- If a deploy is broken because of a migration, redeploy the previous deployment
  first (Vercel → Deployments → Promote), then fix forward.

## Troubleshooting

| Symptom | Cause | Fix |
| --- | --- | --- |
| `DATABASE_URL_UNPOOLED is not set ... Skipping migrations.` | No unpooled URL locally | Expected: local builds skip migrations. Add the value to `.env.local` to migrate |
| `... Refusing to build on Vercel without it.` | Vercel is missing the variable | Add `DATABASE_URL_UNPOOLED` in Settings → Environment Variables, then redeploy |
| `No migrations to run!` | Everything is applied | Nothing to do; check `select name from pgmigrations` |
| CLI prints its help instead of running | An unknown flag swallowed the command name | Check the flag exists: `npm run migrate -- <cmd> --help` (v9 dropped `--sql-file`) |
| `Not run migration <x> is preceding already run migration <y>` | A migration was added with an older timestamp than one already applied | Rename the new file so its timestamp is the newest, then re-apply |
| Connection works but queries fail on TLS | Recent `pg` versions treat `sslmode=require` as `verify-full` (the build logs a warning about it) | Use Neon's connection string as-is; for a proxy, set `sslmode`/`reject-unauthorized` deliberately |
| Table exists but the app sees no rows | You are pointed at a different database (pooled vs unpooled, or a preview branch) | Compare hosts; preview branches are separate databases |

Useful checks:

```sql
select name, run_on from pgmigrations order by run_on desc;
\d public.user_state
```
