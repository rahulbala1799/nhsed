import { Suspense } from "react";
import { connection } from "next/server";
import { authConfigured } from "@/lib/auth/token";
import { LoginForm } from "@/app/login/login-form";

export const instant = false;

export default function LoginPage() {
  return (
    <main className="flex min-h-full items-center justify-center px-4">
      <Suspense fallback={<p className="text-muted">Loading…</p>}>
        <LoginPanel />
      </Suspense>
    </main>
  );
}

async function LoginPanel() {
  await connection();
  return (
    <section className="w-full max-w-sm rounded-2xl border border-line bg-panel p-6">
      <p className="text-xs uppercase tracking-[0.2em] text-nhs">NHS bank rota</p>
      <h1 className="mt-2 text-2xl font-semibold">Admin sign in</h1>
      <p className="mt-2 text-sm text-muted">Staff do not sign in. This account prepares the rota and exports the PDF.</p>
      <div className="mt-6">
        <LoginForm configured={authConfigured()} />
      </div>
    </section>
  );
}
