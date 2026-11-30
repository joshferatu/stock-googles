import { LoginForm } from "@/components/login-form";
import { googleErrorMessage } from "@/lib/google";
import { authConfig, safeNextPath } from "@/lib/session";

type LoginSearchParams = { next?: string | string[]; error?: string | string[] };

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/**
 * Shared body for `/login` and `/login/google`.
 *
 * Both routes stay reachable: `/login` is the OAuth client's registered home
 * page, while Google failures redirect to `/login/google?error=…`. Rendering
 * the same screen means one place owns the SSO and password forms.
 */
export async function LoginScreen({
  searchParams,
}: {
  searchParams: Promise<LoginSearchParams>;
}) {
  const config = authConfig();
  const params = await searchParams;
  const next = safeNextPath(first(params.next));

  return (
    <LoginForm
      next={next}
      mock={config.google.mock}
      initialError={googleErrorMessage(first(params.error))}
      allowedDomain={config.google.allowedDomain}
      sso={config.sso}
      password={config.password}
    />
  );
}
