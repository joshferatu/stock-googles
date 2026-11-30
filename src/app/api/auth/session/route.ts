import type { NextRequest } from "next/server";

import { jsonNoStore } from "@/lib/http";
import { authConfig, SESSION_COOKIE, sessionKey, verifySessionToken } from "@/lib/session";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const config = authConfig();
  if (!config.required) {
    return jsonNoStore({
      required: false,
      authenticated: true,
      email: null,
      username: null,
      name: null,
      authMethod: null,
      mode: "open",
      sso: false,
    });
  }

  const session = await verifySessionToken(
    request.cookies.get(SESSION_COOKIE)?.value,
    config.secret,
  );
  const authenticated = Boolean(sessionKey(session));

  return jsonNoStore({
    required: true,
    authenticated,
    email: session?.email ?? null,
    username: session?.username ?? null,
    name: session?.name ?? null,
    authMethod: authenticated ? (session?.email ? "sso" : "password") : null,
    mode: config.mode,
    sso: config.sso,
  });
}
