import Link from "next/link";
import { notFound } from "next/navigation";

import { InvitationList } from "@/components/admin/invitation-list";
import { adminSessionFromCookies } from "@/lib/auth/admin-server";
import { authRepo } from "@/lib/auth/repo";
import type { InvitationView } from "@/lib/auth/types";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const metadata = {
  title: "Invitations",
  robots: { index: false, follow: false },
};

export default async function AdminInvitationsPage() {
  // Non-admins get the framework 404, so the route's existence is not advertised.
  const session = await adminSessionFromCookies();
  if (!session) notFound();

  let invitations: InvitationView[] = [];
  let failed = false;
  try {
    invitations = await authRepo().listInvitations();
  } catch (error) {
    console.error("[admin/invitations]", error instanceof Error ? error.name : "UnknownError");
    failed = true;
  }

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">Admin</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Invitations</h1>
          <p className="mt-1 text-[11px] leading-relaxed text-muted">
            Each link creates one password account and expires after 24 hours.
          </p>
        </div>
        <Link href="/" className="text-xs text-muted transition hover:text-fg">
          ← Back to dashboard
        </Link>
      </div>

      {failed ? (
        <p className="rounded-xl border border-down/25 bg-down/10 px-4 py-3 text-[11px] text-down">
          Invitations could not be loaded. Try again in a moment.
        </p>
      ) : (
        <InvitationList invitations={invitations} />
      )}
    </main>
  );
}
