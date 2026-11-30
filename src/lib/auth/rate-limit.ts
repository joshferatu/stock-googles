/**
 * Fixed-window rate limiting for the credential endpoints.
 *
 * Uses the shared Upstash client when it is configured (so limits hold across
 * serverless instances) and an in-process window otherwise. Both paths are
 * best-effort: a Redis failure must degrade to the local window, never to a
 * 500 or to "no limiting at all" on the same instance.
 */

import { sharedRedis } from "@/lib/redis";

export const RATE_LIMIT_KEY_PREFIX = "sg:rl:v1:";

export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_ATTEMPTS_PER_USERNAME = 5;
export const LOGIN_ATTEMPTS_PER_IP = 5;
export const REGISTER_WINDOW_MS = 15 * 60 * 1000;
export const REGISTER_ATTEMPTS_PER_IP = 5;
export const INVITE_VALIDATE_WINDOW_MS = 60 * 1000;
export const INVITE_VALIDATE_ATTEMPTS_PER_IP = 60;

export interface RateLimitResult {
  ok: boolean;
  retryAfterMs: number;
}

const memoryWindows = new Map<string, { count: number; resetAt: number }>();
const MEMORY_WINDOW_LIMIT = 5000;

function consumeMemory(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();
  if (memoryWindows.size > MEMORY_WINDOW_LIMIT) {
    for (const [entryKey, entry] of memoryWindows) {
      if (entry.resetAt <= now) memoryWindows.delete(entryKey);
    }
  }

  const entry = memoryWindows.get(key);
  if (!entry || entry.resetAt <= now) {
    memoryWindows.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true, retryAfterMs: 0 };
  }
  entry.count += 1;
  if (entry.count > limit) {
    return { ok: false, retryAfterMs: Math.max(0, entry.resetAt - now) };
  }
  return { ok: true, retryAfterMs: 0 };
}

export async function consumeRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  const fullKey = `${RATE_LIMIT_KEY_PREFIX}${key}`;
  const redis = sharedRedis();
  if (redis) {
    try {
      const count = await redis.incr(fullKey);
      if (count === 1) await redis.pexpire(fullKey, windowMs);
      if (count > limit) {
        const ttl = await redis.pttl(fullKey);
        return { ok: false, retryAfterMs: Math.max(0, ttl) };
      }
      return { ok: true, retryAfterMs: 0 };
    } catch {
      // Fall through to the local window; never fail a request over Redis.
    }
  }
  return consumeMemory(fullKey, limit, windowMs);
}

/** Test helper: clear the local windows. */
export function resetRateLimits(): void {
  memoryWindows.clear();
}

export function loginUsernameKey(username: string): string {
  return `login:user:${username.trim().toLowerCase()}`;
}

export function loginIpKey(ip: string): string {
  return `login:ip:${ip}`;
}

export function registerIpKey(ip: string): string {
  return `register:ip:${ip}`;
}

export function inviteValidateIpKey(ip: string): string {
  return `invite-validate:ip:${ip}`;
}

/** First hop of `x-forwarded-for`; Vercel sets it, tests set it per spec. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  if (first) return first;
  return headers.get("x-real-ip")?.trim() || "unknown";
}

export function retryAfterSeconds(result: RateLimitResult): number {
  return Math.max(1, Math.ceil(result.retryAfterMs / 1000));
}
