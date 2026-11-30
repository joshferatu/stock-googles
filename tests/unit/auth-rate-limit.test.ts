// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  clientIp,
  consumeRateLimit,
  inviteValidateIpKey,
  loginIpKey,
  loginUsernameKey,
  registerIpKey,
  resetRateLimits,
  retryAfterSeconds,
} from "@/lib/auth/rate-limit";

afterEach(() => {
  resetRateLimits();
  vi.restoreAllMocks();
});

describe("consumeRateLimit", () => {
  it("allows up to the limit then refuses with a retry hint", async () => {
    const key = "test:consume";
    await expect(consumeRateLimit(key, 2, 60_000)).resolves.toMatchObject({ ok: true });
    await expect(consumeRateLimit(key, 2, 60_000)).resolves.toMatchObject({ ok: true });

    const blocked = await consumeRateLimit(key, 2, 60_000);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.retryAfterMs).toBeGreaterThan(0);
      expect(blocked.retryAfterMs).toBeLessThanOrEqual(60_000);
    }
  });

  it("keeps keys independent", async () => {
    await consumeRateLimit("test:a", 1, 60_000);
    await expect(consumeRateLimit("test:b", 1, 60_000)).resolves.toMatchObject({ ok: true });
  });

  it("starts a fresh window after expiry", async () => {
    vi.useFakeTimers();
    const key = "test:window";
    await consumeRateLimit(key, 1, 1_000);
    expect((await consumeRateLimit(key, 1, 1_000)).ok).toBe(false);
    vi.advanceTimersByTime(1_001);
    expect((await consumeRateLimit(key, 1, 1_000)).ok).toBe(true);
    vi.useRealTimers();
  });
});

describe("rate-limit keys", () => {
  it("lower-cases usernames so casing cannot multiply attempts", () => {
    expect(loginUsernameKey("Alice")).toBe(loginUsernameKey("alice"));
    expect(loginUsernameKey(" Alice ")).toContain("alice");
  });

  it("namespaces each surface", () => {
    const keys = [
      loginUsernameKey("alice"),
      loginIpKey("1.2.3.4"),
      registerIpKey("1.2.3.4"),
      inviteValidateIpKey("1.2.3.4"),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("clientIp", () => {
  it("uses the first forwarded hop", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" });
    expect(clientIp(headers)).toBe("203.0.113.9");
  });

  it("falls back to x-real-ip then to a constant", () => {
    expect(clientIp(new Headers({ "x-real-ip": "198.51.100.4" }))).toBe("198.51.100.4");
    expect(clientIp(new Headers())).toBe("unknown");
  });
});

describe("retryAfterSeconds", () => {
  it("rounds up and never returns zero", () => {
    expect(retryAfterSeconds({ ok: false, retryAfterMs: 1 })).toBe(1);
    expect(retryAfterSeconds({ ok: false, retryAfterMs: 90_001 })).toBe(91);
  });
});
