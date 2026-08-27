"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { Button, Card, Field, Input } from "@/components/ui";

type Mode = "signin" | "signup";
type Role = "DRIVER" | "MANAGER";

export function AuthForm({
  role,
  mode: initialMode,
  redirectTo,
}: {
  role: Role;
  mode: Mode;
  redirectTo: string;
}) {
  const router = useRouter();
  const [mode, setMode] = React.useState<Mode>(initialMode);
  const [email, setEmail] = React.useState(
    role === "MANAGER" ? "manager@parkcentral.dev" : "driver@parkcentral.dev",
  );
  const [password, setPassword] = React.useState(
    role === "MANAGER" ? "manager123" : "driver123",
  );
  const [name, setName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);

    const result =
      mode === "signin"
        ? await authClient.signIn.email({ email, password })
        : await authClient.signUp.email({ email, password, name, role });

    if (result.error) {
      setError(result.error.message ?? "Something went wrong. Try again.");
      setBusy(false);
      return;
    }

    router.push(redirectTo);
    router.refresh();
  }

  return (
    <Card className="w-full max-w-sm p-8">
      <h1 className="font-display text-[24px] font-medium text-phosphor">
        {mode === "signin" ? "Welcome back" : "Create your account"}
      </h1>
      <p className="mt-2 text-sm text-sage-60">
        {role === "MANAGER"
          ? "Manager console for app-allocated parking inventory."
          : "Reserve a parking slot before you set off."}
      </p>

      <form onSubmit={submit} className="mt-7 space-y-5">
        {mode === "signup" && (
          <Field label="Full name">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Rohit Shetty"
              autoComplete="name"
              required
            />
          </Field>
        )}

        <Field label="Email">
          <Input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            autoComplete="email"
            required
          />
        </Field>

        <Field
          label="Password"
          hint={mode === "signup" ? "At least 6 characters." : undefined}
        >
          <Input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="••••••••"
            autoComplete={
              mode === "signin" ? "current-password" : "new-password"
            }
            minLength={6}
            required
          />
        </Field>

        {error && (
          <p className="flex items-start gap-2 rounded-[8px] border border-signal-red/40 bg-signal-red/10 p-3 text-xs text-signal-red">
            <AlertCircle className="mt-px size-4 shrink-0" />
            {error}
          </p>
        )}

        <Button type="submit" size="lg" variant="accent" loading={busy} className="w-full">
          {mode === "signin" ? "Sign in" : "Create account"}
        </Button>
      </form>

      <p className="mt-6 text-center text-xs text-sage-40">
        {mode === "signin" ? "No account yet?" : "Already registered?"}{" "}
        <button
          type="button"
          onClick={() => {
            setMode(mode === "signin" ? "signup" : "signin");
            setError(null);
          }}
          className="font-medium text-lime hover:text-moss-80"
        >
          {mode === "signin" ? "Sign up" : "Sign in"}
        </button>
      </p>

      <p className="mt-5 border-t border-circuit/40 pt-5 text-center text-xs text-sage-40">
        {role === "MANAGER" ? (
          <Link href="/login" className="text-fern hover:text-phosphor">
            I&apos;m a driver instead
          </Link>
        ) : (
          <Link href="/manager/login" className="text-fern hover:text-phosphor">
            I manage a parking lot
          </Link>
        )}
      </p>
    </Card>
  );
}
