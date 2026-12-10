import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import { getWeek, listStaff, writeAudit } from "@/lib/db/queries";
import { isMonday } from "@/lib/rota/dates";
import { buildRotaPdf } from "@/lib/pdf/rota-pdf";

export async function GET(_request: Request, context: { params: Promise<{ week: string }> }) {
  await requireAdmin();
  const { week } = await context.params;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || !isMonday(week)) {
    return NextResponse.json({ error: "Unknown week" }, { status: 404 });
  }
  const [weekRecord, people] = await Promise.all([getWeek(week), listStaff()]);
  const pdf = await buildRotaPdf({
    weekStart: week,
    assignments: weekRecord?.assignments ?? [],
    names: new Map(people.map((person) => [person.id, person.name])),
  });
  await writeAudit("rota.export", { weekStart: week });
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="rota-${week}.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
