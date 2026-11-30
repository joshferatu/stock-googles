/**
 * Username and password rules, shared by the browser forms and the server.
 *
 * This module must stay free of Node-only imports: `register-form.tsx` and
 * `login-form.tsx` import it directly, which is what keeps client and server
 * validation identical. Hashing lives in `password.ts` and is server-only.
 */

import { COMMON_PASSWORDS } from "@/lib/auth/common-passwords";

export const USERNAME_MIN_LENGTH = 4;
export const USERNAME_MAX_LENGTH = 32;
export const USERNAME_PATTERN = /^[A-Za-z0-9_.-]+$/;

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/** Reserved in every casing; they would look like system accounts. */
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set(["admin", "root"]);

export type ValidationResult = { ok: true } | { ok: false; message: string };

function fail(message: string): ValidationResult {
  return { ok: false, message };
}

/** Trims surrounding whitespace; the trimmed value is what gets stored. */
export function normalizeUsername(raw: string): string {
  return raw.trim();
}

export function validateUsername(raw: string): ValidationResult {
  const username = normalizeUsername(raw);
  if (username.length < USERNAME_MIN_LENGTH) {
    return fail(`Username must be at least ${USERNAME_MIN_LENGTH} characters.`);
  }
  if (username.length > USERNAME_MAX_LENGTH) {
    return fail(`Username must be at most ${USERNAME_MAX_LENGTH} characters.`);
  }
  if (!USERNAME_PATTERN.test(username)) {
    return fail("Username may only contain letters, numbers, dots, dashes and underscores.");
  }
  if (RESERVED_USERNAMES.has(username.toLowerCase())) {
    return fail("That username is reserved.");
  }
  return { ok: true };
}

export function validatePassword(raw: string, username: string): ValidationResult {
  if (raw.length < PASSWORD_MIN_LENGTH) {
    return fail(`Password must be at least ${PASSWORD_MIN_LENGTH} characters.`);
  }
  if (raw.length > PASSWORD_MAX_LENGTH) {
    return fail(`Password must be at most ${PASSWORD_MAX_LENGTH} characters.`);
  }
  if (COMMON_PASSWORDS.has(raw.toLowerCase())) {
    return fail("That password is too common. Choose something less predictable.");
  }
  if (!/[A-Za-z]/.test(raw)) return fail("Password must include at least one letter.");
  if (!/[0-9]/.test(raw)) return fail("Password must include at least one number.");
  if (!/[^A-Za-z0-9]/.test(raw)) {
    return fail("Password must include at least one symbol.");
  }
  const name = normalizeUsername(username).toLowerCase();
  if (name && raw.toLowerCase().includes(name)) {
    return fail("Password must not contain your username.");
  }
  return { ok: true };
}
