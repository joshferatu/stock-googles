"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { validatePassword, validateUsername } from "@/lib/auth/validation";

const PASSWORD_HINT =
  "8–128 characters, with at least one letter, one number and one symbol.";

export function RegisterForm({ token }: { token: string }) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading) return;

    const usernameCheck = validateUsername(username);
    if (!usernameCheck.ok) {
      setError(usernameCheck.message);
      return;
    }
    const passwordCheck = validatePassword(password, username);
    if (!passwordCheck.ok) {
      setError(passwordCheck.message);
      return;
    }
    if (password !== confirm) {
      setError("The passwords do not match.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, username, password }),
      });
      const body = (await response.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!response.ok || !body?.ok) {
        setError(body?.error ?? "Could not create the account.");
        setLoading(false);
        return;
      }
      router.replace("/");
      router.refresh();
    } catch {
      setError("Network unavailable. Try again.");
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center px-4 py-10">
      <div className="animate-fade-up w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <BrandMark className="size-12" priority />
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">Create your account</h1>
          <p className="mt-2 text-[11px] leading-relaxed text-muted">
            You were invited to Stock Googles. Choose a username and a password to sign in.
          </p>
        </div>

        <form
          onSubmit={submit}
          className="rounded-2xl border border-border bg-surface/70 p-5 shadow-xl backdrop-blur"
        >
          {error ? (
            <p
              className="mb-3 rounded-lg border border-down/25 bg-down/10 px-3 py-2 text-[11px] text-down"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <label htmlFor="register-username" className="mb-1.5 block text-[11px] font-medium text-muted">
            Username
          </label>
          <Input
            id="register-username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            placeholder="your username"
            className="h-11"
          />
          <p className="mt-1.5 text-[10px] leading-relaxed text-muted/80">
            4–32 characters: letters, numbers, dots, dashes and underscores.
          </p>

          <label
            htmlFor="register-password"
            className="mb-1.5 mt-3 block text-[11px] font-medium text-muted"
          >
            Password
          </label>
          <Input
            id="register-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className="h-11"
          />
          <p className="mt-1.5 text-[10px] leading-relaxed text-muted/80">{PASSWORD_HINT}</p>

          <label
            htmlFor="register-confirm"
            className="mb-1.5 mt-3 block text-[11px] font-medium text-muted"
          >
            Confirm password
          </label>
          <Input
            id="register-confirm"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(event) => setConfirm(event.target.value)}
            className="h-11"
          />

          <Button type="submit" size="lg" loading={loading} className="mt-4 w-full">
            Create account
          </Button>
        </form>
      </div>
    </div>
  );
}
