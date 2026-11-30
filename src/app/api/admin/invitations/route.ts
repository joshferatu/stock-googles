import type { NextRequest } from "next/server";

import { requireAdminApi } from "@/lib/auth/admin-api";
import { authRepo } from "@/lib/auth/repo";
import { jsonError, jsonNoStore } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const result = await requireAdminApi(request);
  if (!result.ok) return result.response;

  try {
    return jsonNoStore({ invitations: await authRepo().listInvitations() });
  } catch (error) {
    console.error("[admin/invitations]", error instanceof Error ? error.name : "UnknownError");
    return jsonError("Invitations are temporarily unavailable.", 503);
  }
}

export async function POST(request: NextRequest) {
  const result = await requireAdminApi(request);
  if (!result.ok) return result.response;
  if (!result.session.sub) return jsonError("Not found.", 404);

  try {
    const invitation = await authRepo().createInvitation(result.session.sub);
    return jsonNoStore({ invitation }, 201);
  } catch (error) {
    console.error("[admin/invitations]", error instanceof Error ? error.name : "UnknownError");
    return jsonError("The invitation could not be created.", 503);
  }
}
