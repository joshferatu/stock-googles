-- Users of either kind share one identifier namespace:
--   SSO rows:      identifier = Google-verified email,  password_hash = null
--   Password rows: identifier = chosen username,        password_hash set
-- `auth_method` tells them apart; usernames cannot contain "@", so the two
-- kinds can never collide in practice, and the unique index enforces it anyway.
--
-- First admin (after they have signed in once with Google):
--   UPDATE public.users SET is_admin = true
--   WHERE lower(identifier) = lower('<admin-email>');
-- Up Migration

create table public.users (
  id uuid primary key default gen_random_uuid(),
  identifier text not null,
  password_hash text,
  auth_method text not null default 'sso',
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  constraint users_auth_method_check check (auth_method in ('sso', 'password')),
  constraint users_auth_shape check (
    (auth_method = 'password') = (password_hash is not null)
  )
);

comment on table public.users is
  'SSO and invited password identities. identifier is the Google email for SSO accounts and the username for password accounts; password_hash is null unless auth_method = ''password''.';

create unique index users_identifier_uniq on public.users (lower(identifier));

-- Down Migration

drop table if exists public.users;
