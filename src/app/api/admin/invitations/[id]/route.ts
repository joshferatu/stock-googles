import type { NextRequest } from "next/server";

import { requireAdminApi } from "@/lib/auth/admin-api";
import { authRepo } from "@/lib/auth/repo";
import { jsonError, jsonNoStore } from "@/lib/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NOT_EDITABLE = "Only an expired invitation can be reactivated.";
const NOT_REMOVABLE = "A consumed invitation cannot be removed.";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const result = await requireAdminApi(request);
  if (!result.ok) return result.response;

  try {
    const { id } = await params;
    const reactivated = await authRepo().reactivateInvitation(id);
    if (!reactivated) return jsonError(NOT_EDITABLE, 409);
    return jsonNoStore({ ok: true });
  } catch (error) {
    console.error("[admin/invitations:id]", error instanceof Error ? error.name : "UnknownError");
    return jsonError("The invitation could not be updated.", 503);
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const result = await requireAdminApi(request);
  if (!result.ok) return result.response;

  try {
    const { id } = await params;
    const removed = await authRepo().deleteInvitation(id);
    if (!removed) return jsonError(NOT_REMOVABLE, 409);
    return jsonNoStore({ ok: true });
  } catch (error) {
    console.error("[admin/invitations:id]", error instanceof Error ? error.name : "UnknownError");
    return jsonError("The invitation could not be removed.", 503);
  }
}
