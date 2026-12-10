import Link from "next/link";
import { logout } from "@/app/login/actions";
import type { DatabaseMode } from "@/lib/db/client";

const links = [
  { href: "/rota", label: "Rota" },
  { href: "/staff", label: "Staff" },
  { href: "/simulate", label: "Simulate" },
];

export function Shell({
  children,
  mode,
}: {
  children: React.ReactNode;
  mode: DatabaseMode;
}) {
  return (
    <div className="min-h-full">
      <header className="border-b border-line bg-panel">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <div className="flex items-center gap-6">
            <Link href="/rota" className="text-sm font-semibold tracking-wide text-white">
              Bank staff rota
            </Link>
            <nav className="flex gap-1 text-sm">
              {links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="rounded-md px-3 py-1.5 text-muted hover:bg-white/5 hover:text-white"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>
          <form action={logout}>
            <button type="submit" className="text-sm text-muted hover:text-white">
              Log out
            </button>
          </form>
        </div>
      </header>
      {mode === "local" ? (
        <p className="border-b border-line bg-nhs/15 px-4 py-2 text-center text-xs text-sky-100">
          Using a local database on this computer. Set DATABASE_URL to Neon before deploying.
        </p>
      ) : null}
      <main className="mx-auto max-w-6xl px-4 py-6">{children}</main>
    </div>
  );
}
