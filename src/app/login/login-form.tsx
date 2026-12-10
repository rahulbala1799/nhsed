"use client";

import { useActionState } from "react";
import { login, type LoginState } from "@/app/login/actions";

const initial: LoginState = { error: "" };

export function LoginForm({ configured }: { configured: boolean }) {
  const [state, action, pending] = useActionState(login, initial);

  if (!configured) {
    return (
      <p className="text-sm text-warn">
        Sign-in is not configured. Add ADMIN_USERNAME, ADMIN_PASSWORD_HASH and SESSION_SECRET to the environment.
      </p>
    );
  }

  return (
    <form action={action} className="space-y-4">
      <label className="block text-sm">
        Username
        <input
          name="username"
          autoComplete="username"
          required
          className="mt-1 w-full rounded-md border border-line bg-ink px-3 py-2"
        />
      </label>
      <label className="block text-sm">
        Password
        <input
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="mt-1 w-full rounded-md border border-line bg-ink px-3 py-2"
        />
      </label>
      {state.error ? <p className="text-sm text-bad">{state.error}</p> : null}
      <button type="submit" className="btn-primary w-full" disabled={pending}>
        {pending ? "Checking…" : "Sign in"}
      </button>
    </form>
  );
}
