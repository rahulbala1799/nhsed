import { Suspense } from "react";
import { requireAdmin } from "@/lib/auth/session";
import { databaseMode } from "@/lib/db/client";
import { Shell } from "@/components/shell";

export const instant = false;

export default function SecureLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<p className="p-8 text-muted">Loading…</p>}>
      <Gate>{children}</Gate>
    </Suspense>
  );
}

async function Gate({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return <Shell mode={databaseMode()}>{children}</Shell>;
}
