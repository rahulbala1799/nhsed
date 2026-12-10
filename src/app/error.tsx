"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg px-4 py-16">
      <h1 className="text-xl font-semibold">Something went wrong</h1>
      <p className="mt-2 text-sm text-muted">The rota could not be loaded. Try again, and check the database connection if it keeps happening.</p>
      <button type="button" onClick={reset} className="btn-primary mt-4">
        Try again
      </button>
    </main>
  );
}
