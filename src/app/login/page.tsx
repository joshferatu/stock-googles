import { LoginScreen } from "@/components/login-screen";

export const metadata = {
  title: "Sign in",
};

/**
 * Kept as the OAuth client's registered home page and for older links. It now
 * offers both Google SSO and an invited password account.
 */
export default function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; error?: string | string[] }>;
}) {
  return <LoginScreen searchParams={searchParams} />;
}
