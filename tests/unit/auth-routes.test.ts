// @vitest-environment node
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { PATCH as patchInvitation, DELETE as deleteInvitation } from "@/app/api/admin/invitations/[id]/route";
import { GET as listInvitations, POST as createInvitation } from "@/app/api/admin/invitations/route";
import { POST as login } from "@/app/api/auth/login/route";
import { POST as register } from "@/app/api/auth/register/route";
import { resetMemoryAuthStore } from "@/lib/auth/memory";
import { resetRateLimits } from "@/lib/auth/rate-limit";
import { authRepo, resetAuthRepoCache } from "@/lib/auth/repo";
import { createSessionToken, SESSION_COOKIE, verifySessionToken } from "@/lib/session";

const ORIGINAL_ENV = { ...process.env };
const SECRET = "test-secret";
const ADMIN_EMAIL = "admin@gmail.com";

function post(path: string, body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

async function adminInvitationToken(): Promise<string> {
  const admin = await authRepo().ensureSsoUser(ADMIN_EMAIL);
  if (!admin) throw new Error("admin not created");
  const invitation = await authRepo().createInvitation(admin.id);
  return invitation.token;
}

async function registerUser(token: string, username: string, password = "Secure-Pass9") {
  return register(post("/api/auth/register", { token, username, password }));
}

function cookieHeader(token: string): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}`;
}

function sessionCookie(response: Response): string | null {
  const header = response.headers.get("set-cookie");
  return header ? header.split(";")[0] : null;
}

beforeEach(() => {
  process.env.AUTH_SECRET = SECRET;
  process.env.AUTH_DB_MOCK = "1";
  process.env.AUTH_MOCK_ADMIN_EMAIL = ADMIN_EMAIL;
  delete process.env.VERCEL_ENV;
  delete process.env.DATABASE_URL;
  resetMemoryAuthStore();
  resetAuthRepoCache();
  resetRateLimits();
});

afterEach(() => {
  process.env = { ...ORIGINAL_ENV };
});

describe("POST /api/auth/login", () => {
  it("answers unknown users and wrong passwords identically", async () => {
    const unknown = await login(post("/api/auth/login", { username: "ghost", password: "Nope-Pass9" }));
    expect(unknown.status).toBe(401);
    expect(await unknown.json()).toEqual({
      error: "That username and password do not match an account.",
    });

    const token = await adminInvitationToken();
    expect((await registerUser(token, "alice")).status).toBe(200);

    const wrong = await login(post("/api/auth/login", { username: "alice", password: "Wrong-Pass9" }));
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toEqual({
      error: "That username and password do not match an account.",
    });
  });

  it("signs a password user in with the shared session cookie", async () => {
    const token = await adminInvitationToken();
    await registerUser(token, "alice");

    const response = await login(post("/api/auth/login", { username: "ALICE", password: "Secure-Pass9" }));
    expect(response.status).toBe(200);
    const cookie = sessionCookie(response);
    expect(cookie).toBeTruthy();
    const value = decodeURIComponent(cookie!.slice(`${SESSION_COOKIE}=`.length));
    const session = await verifySessionToken(value, SECRET);
    expect(session).toMatchObject({ username: "alice" });
    expect(session?.sub).toBeTruthy();
  });

  it("rate-limits repeated failures", async () => {
    let last: Response | null = null;
    for (let attempt = 0; attempt < 6; attempt += 1) {
      last = await login(post("/api/auth/login", { username: "ghost", password: "Nope-Pass9" }));
    }
    expect(last?.status).toBe(429);
    expect(last?.headers.get("retry-after")).toMatch(/^\d+$/);
  });
});

describe("POST /api/auth/register", () => {
  it("never reveals why a token is unusable", async () => {
    const response = await registerUser("not-a-real-token", "alice");
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: "This invitation is no longer valid." });
  });

  it("rejects reserved usernames and weak passwords", async () => {
    const token = await adminInvitationToken();

    const reserved = await registerUser(token, "Admin", "Secure-Pass9");
    expect(reserved.status).toBe(400);

    const weak = await registerUser(token, "alice", "alllettersonly");
    expect(weak.status).toBe(400);
  });

  it("creates exactly one account per invitation", async () => {
    const token = await adminInvitationToken();

    const first = await registerUser(token, "alice");
    expect(first.status).toBe(200);
    expect(sessionCookie(first)).toContain(`${SESSION_COOKIE}=`);

    const second = await registerUser(token, "bobby");
    expect(second.status).toBe(404);
    expect(await second.json()).toEqual({ error: "This invitation is no longer valid." });
  });

  it("refuses a duplicate username case-insensitively", async () => {
    const first = await adminInvitationToken();
    const second = await adminInvitationToken();
    await registerUser(first, "alice");

    const duplicate = await registerUser(second, "Alice");
    expect(duplicate.status).toBe(409);
    expect(await duplicate.json()).toEqual({ error: "That username is already taken." });
  });
});

describe("/api/admin/invitations", () => {
  it("hides the API from non-admins and anonymous callers", async () => {
    expect((await listInvitations(new NextRequest("http://localhost/api/admin/invitations"))).status).toBe(404);

    const user = await authRepo().ensureSsoUser("user@gmail.com");
    const { token } = await createSessionToken(SECRET, { sub: user!.id, email: "user@gmail.com" });
    const response = await listInvitations(
      new NextRequest("http://localhost/api/admin/invitations", {
        headers: { cookie: cookieHeader(token) },
      }),
    );
    expect(response.status).toBe(404);
  });

  it("lets an admin create and list invitations", async () => {
    const admin = await authRepo().ensureSsoUser(ADMIN_EMAIL);
    const { token } = await createSessionToken(SECRET, { sub: admin!.id, email: ADMIN_EMAIL });
    const headers = { cookie: cookieHeader(token) };

    const created = await createInvitation(
      new NextRequest("http://localhost/api/admin/invitations", { method: "POST", headers }),
    );
    expect(created.status).toBe(201);

    const listed = await listInvitations(
      new NextRequest("http://localhost/api/admin/invitations", { headers }),
    );
    const body = (await listed.json()) as { invitations: { status: string }[] };
    expect(body.invitations).toHaveLength(1);
    expect(body.invitations[0].status).toBe("active");
  });

  it("only reactivates expired invitations and only removes unused ones", async () => {
    const admin = await authRepo().ensureSsoUser(ADMIN_EMAIL);
    const { token } = await createSessionToken(SECRET, { sub: admin!.id, email: ADMIN_EMAIL });
    const headers = { cookie: cookieHeader(token) };
    const invitation = await authRepo().createInvitation(admin!.id);

    const active = await patchInvitation(
      new NextRequest(`http://localhost/api/admin/invitations/${invitation.id}`, {
        method: "PATCH",
        headers,
      }),
      { params: Promise.resolve({ id: invitation.id }) },
    );
    expect(active.status).toBe(409);

    await registerUser(invitation.token, "alice");

    const consumed = await deleteInvitation(
      new NextRequest(`http://localhost/api/admin/invitations/${invitation.id}`, {
        method: "DELETE",
        headers,
      }),
      { params: Promise.resolve({ id: invitation.id }) },
    );
    expect(consumed.status).toBe(409);
  });
});
