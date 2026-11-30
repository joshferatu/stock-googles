/**
 * Chooses the user/invitation store: Postgres when a database is configured,
 * an in-memory fake when `AUTH_DB_MOCK=1` (Playwright, local demos), otherwise
 * nothing — callers report a configuration error instead of guessing.
 */

import { databaseUrl } from "@/lib/db";
import { createMemoryAuthRepo } from "@/lib/auth/memory";
import { createPostgresAuthRepo } from "@/lib/auth/postgres";
import type { AuthRepo } from "@/lib/auth/types";

export type AuthStoreMode = "postgres" | "memory" | "unconfigured";

export class AuthStoreNotConfiguredError extends Error {
  constructor() {
    super("The user store is not configured.");
    this.name = "AuthStoreNotConfiguredError";
  }
}

export function authStoreMode(): AuthStoreMode {
  if (process.env.AUTH_DB_MOCK === "1" && process.env.VERCEL_ENV !== "production") {
    return "memory";
  }
  if (databaseUrl()) return "postgres";
  return "unconfigured";
}

let cached: AuthRepo | null = null;

export function authRepo(): AuthRepo {
  if (cached) return cached;
  const mode = authStoreMode();
  if (mode === "unconfigured") throw new AuthStoreNotConfiguredError();
  cached = mode === "memory" ? createMemoryAuthRepo() : createPostgresAuthRepo();
  return cached;
}

/** Test helper: forget the memoised implementation after changing env. */
export function resetAuthRepoCache(): void {
  cached = null;
}
