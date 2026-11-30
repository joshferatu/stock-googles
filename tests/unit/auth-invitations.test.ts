import { describe, expect, it } from "vitest";

import {
  createInvitationToken,
  INVITATION_TOKEN_BYTES,
  invitationStatus,
} from "@/lib/auth/invitations";

describe("createInvitationToken", () => {
  it("produces a 32-byte base64url token", () => {
    const token = createInvitationToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    // 32 bytes → 43 base64url characters without padding.
    expect(token).toHaveLength(Math.ceil((INVITATION_TOKEN_BYTES * 4) / 3));
  });

  it("never repeats", () => {
    const tokens = new Set(Array.from({ length: 50 }, () => createInvitationToken()));
    expect(tokens.size).toBe(50);
  });
});

describe("invitationStatus", () => {
  const now = Date.parse("2026-01-02T00:00:00.000Z");

  it("is active before expiry", () => {
    expect(
      invitationStatus({ consumedAt: null, expiresAt: "2026-01-02T01:00:00.000Z" }, now),
    ).toBe("active");
  });

  it("is expired at or after expiry", () => {
    expect(
      invitationStatus({ consumedAt: null, expiresAt: "2026-01-01T23:59:59.000Z" }, now),
    ).toBe("expired");
  });

  it("reports consumed ahead of the clock", () => {
    expect(
      invitationStatus(
        { consumedAt: "2026-01-02T00:30:00.000Z", expiresAt: "2026-01-02T00:00:00.000Z" },
        now,
      ),
    ).toBe("consumed");
  });
});
