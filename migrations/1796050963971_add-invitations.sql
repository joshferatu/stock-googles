-- Stock Googles: invitation links.
--
-- One row per admin-issued signup link. The token is the bearer secret: 32
-- random bytes, base64url, stored verbatim and never logged. Invitations are
-- single-use and live for 24 hours; status is derived, never stored:
--   consumed_at is set -> consumed
--   expires_at < now() -> expired
--   otherwise          -> active
-- Consumed rows are kept forever (audit trail) and cannot be deleted.
--
-- `consumed_at` and `consumed_by_user_id` are set in the same UPDATE, in the
-- same statement that inserts the user (see src/lib/auth/postgres.ts), so the
-- CHECK below can never see a half-consumed row.

-- Up Migration

create table public.invitations (
  id                  uuid primary key default gen_random_uuid(),
  token               text not null unique,
  created_by_user_id  uuid not null references public.users (id),
  expires_at          timestamptz not null,
  consumed_at         timestamptz,
  consumed_by_user_id uuid references public.users (id),
  created_at          timestamptz not null default now(),
  constraint invitations_consumed_shape check (
    (consumed_at is null) = (consumed_by_user_id is null)
  )
);

comment on table public.invitations is
  'Single-use, 24h invitation links issued by admins from /admin/invitations.';

create index invitations_expires_at_idx on public.invitations (expires_at);

-- Down Migration

drop table if exists public.invitations;
