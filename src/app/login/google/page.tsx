import { redirect } from "next/navigation";

import { LoginScreen } from "@/components/login-screen";
import { authConfig } from "@/lib/session";

export const metadata = {
  title: "Sign in",
};

export default async function GoogleLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[]; error?: string | string[] }>;
}) {
  // Nothing to redirect to when Google is not configured: `/login` is the
  // screen that still offers password sign-in.
  if (!authConfig().sso) redirect("/login");
  return <LoginScreen searchParams={searchParams} />;
}
