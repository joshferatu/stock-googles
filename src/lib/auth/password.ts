/**
 * Password hashing (server only).
 *
 * argon2id with the OWASP-recommended baseline for interactive logins
 * (19 MiB, 2 passes, 1 lane). `@node-rs/argon2` ships prebuilt binaries, which
 * is why it is used instead of a WASM build on Vercel's Node runtime.
 */

import { hash, verify } from "@node-rs/argon2";

const HASH_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

/**
 * A valid argon2id hash of a throwaway value. Login verifies against this when
 * the username does not exist, so a missing account costs the same time as a
 * wrong password and cannot be detected by response timing.
 */
export const DUMMY_PASSWORD_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$w4XkUihe2Dsn/YtDJZD7Ig$elRIYA3emcq/AoXGlILmTJlr+amJ56sXdu5GKrR4Kwg";

export function hashPassword(password: string): Promise<string> {
  return hash(password, HASH_OPTIONS);
}

/** Never throws: a malformed or foreign hash is simply "not a match". */
export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  if (!passwordHash) return false;
  try {
    return await verify(passwordHash, password);
  } catch {
    return false;
  }
}
