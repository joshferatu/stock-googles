import { describe, expect, it } from "vitest";

import { COMMON_PASSWORDS } from "@/lib/auth/common-passwords";
import { validatePassword, validateUsername } from "@/lib/auth/validation";

describe("validateUsername", () => {
  it.each(["alice", "alice.01", "a_b-c", "ABCDEFGHIJKLMNOPQRSTUVWXYZ123456"])(
    "accepts %s",
    (value) => {
      expect(validateUsername(value)).toEqual({ ok: true });
    },
  );

  it("trims surrounding whitespace", () => {
    expect(validateUsername("  bobby  ")).toEqual({ ok: true });
  });

  it.each([
    ["abc", "at least 4 characters"],
    ["  abc  ", "at least 4 characters"],
    ["a".repeat(33), "at most 32 characters"],
    ["alice smith", "letters, numbers, dots, dashes and underscores"],
    ["alice@example.com", "letters, numbers, dots, dashes and underscores"],
    ["alice!", "letters, numbers, dots, dashes and underscores"],
  ])("rejects %s", (value, message) => {
    const result = validateUsername(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain(message);
  });

  it.each(["admin", "Admin", "ROOT"])("rejects the reserved name %s", (value) => {
    const result = validateUsername(value);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("reserved");
  });
});

describe("validatePassword", () => {
  it("accepts a password that meets every rule", () => {
    expect(validatePassword("correct-Horse9", "alice")).toEqual({ ok: true });
  });

  it.each([
    ["short9!", "at least 8 characters"],
    ["a".repeat(129), "at most 128 characters"],
    ["alllettersonly123", "at least one symbol"],
    ["123456789!", "at least one letter"],
    ["password123", "at least one symbol"],
  ])("rejects %s", (value, message) => {
    const result = validatePassword(value, "alice");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain(message);
  });

  it("rejects a password containing the username", () => {
    const result = validatePassword("Alice-Secure9", "alice");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("contain your username");
  });

  it("rejects common passwords regardless of case", () => {
    expect(COMMON_PASSWORDS.has("letmein1")).toBe(true);
    const result = validatePassword("LETMEIN1", "bobby");
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message).toContain("too common");
  });
});
