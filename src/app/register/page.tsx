import { cookies, headers } from "next/headers";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { BrandMark } from "@/components/brand-mark";
import { RegisterForm } from "@/components/register-form";
import { invitationStatus } from "@/lib/auth/invitations";
import {
  clientIp,
  consumeRateLimit,
  inviteValidateIpKey,
  INVITE_VALIDATE_ATTEMPTS_PER_IP,
  INVITE_VALIDATE_WINDOW_MS,
} from "@/lib/auth/rate-limit";
import { authRepo } from "@/lib/auth/repo";
import { authConfig, SESSION_COOKIE, sessionKey, verifySessionToken } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata = {
  title: "Create your account",
  robots: { index: false, follow: false },
};

const INVALID_MESSAGE = "This invitation link is invalid, expired, or has already been used.";

function InvalidInvitation({ message = INVALID_MESSAGE }: { message?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="animate-fade-up w-full max-w-sm rounded-2xl border border-border bg-surface/70 p-6 text-center shadow-xl backdrop-blur">
        <BrandMark className="mx-auto size-12" priority />
        <h1 className="mt-4 text-xl font-semibold tracking-tight">This link cannot be used</h1>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">{message}</p>
        <p className="mt-2 text-[11px] leading-relaxed text-muted">
          Invitations are valid for 24 hours and can be used once. Ask an administrator for a new
          link.
        </p>
        <Link
          href="/login"
          className="mt-5 inline-flex h-10 items-center justify-center rounded-xl border border-border px-4 text-xs font-medium text-fg transition hover:bg-surface-2"
        >
          Back to sign in
        </Link>
      </div>
    </div>
  );
}

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const config = authConfig();
  if (!config.secret || !config.password) notFound();

  const store = await cookies();
  const session = await verifySessionToken(store.get(SESSION_COOKIE)?.value, config.secret);
  if (sessionKey(session)) redirect("/");

  // Throttle link probing before the token is even looked up.
  const limit = await consumeRateLimit(
    inviteValidateIpKey(clientIp(await headers())),
    INVITE_VALIDATE_ATTEMPTS_PER_IP,
    INVITE_VALIDATE_WINDOW_MS,
  );
  if (!limit.ok) {
    return <InvalidInvitation message="Too many attempts. Please wait a minute and try again." />;
  }

  const params = await searchParams;
  const token = typeof params.token === "string" ? params.token.trim() : "";
  if (!token) return <InvalidInvitation />;

  let invitation = null;
  try {
    invitation = await authRepo().findInvitationByToken(token);
  } catch (error) {
    console.error("[register]", error instanceof Error ? error.name : "UnknownError");
    return <InvalidInvitation message="Accounts are temporarily unavailable. Please try again." />;
  }

  if (!invitation || invitationStatus(invitation) !== "active") return <InvalidInvitation />;

  return <RegisterForm token={token} />;
}
