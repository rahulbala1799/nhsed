"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import {
  findStaffByName,
  getWeek,
  historyForWeek,
  listStaff,
  listUnavailability,
  nextTuesdayLocks,
  clearWeekAssignments,
  saveGeneratedWeek,
  setAssignment,
  setWeekStatus,
  createStaff,
} from "@/lib/db/queries";
import { canonicalName } from "@/lib/names";
import { addDays, isMonday, parseSpan, rotaHref, weekDates } from "@/lib/rota/dates";
import { generateRota } from "@/lib/rota/generate";
import { slotExists } from "@/lib/rota/shifts";
import { SHIFT_CODES } from "@/lib/rota/types";

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const assignSchema = z.object({
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  shift: z.enum(SHIFT_CODES),
  name: z.string().trim().max(80),
  kind: z.enum(["substantive", "bank"]).optional(),
  createIfMissing: z.boolean().optional(),
  status: z.enum(["assigned", "vacant", "sick", "leave"]),
  starts: z.union([clock, z.literal("")]).optional(),
  ends: z.union([clock, z.literal("")]).optional(),
});

export type AssignResult =
  | { ok: true }
  | { ok: false; needsCreate: true; name: string }
  | { ok: false; error: string };

function isDuplicate(error: unknown): boolean {
  return error instanceof Error && /unique|duplicate/i.test(error.message);
}

export async function assignSlot(input: unknown): Promise<AssignResult> {
  await requireAdmin();
  const parsed = assignSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "That shift could not be saved." };
  const { weekStart, date, shift, status } = parsed.data;
  if (!isMonday(weekStart) || !weekDates(weekStart).includes(date) || !slotExists(date, shift)) {
    return { ok: false, error: "That slot is not on this rota." };
  }

  const starts = parsed.data.starts || null;
  const ends = parsed.data.ends || null;
  const hours = starts && ends ? { starts, ends } : { starts: null, ends: null };

  if (status === "vacant" || parsed.data.name.length === 0) {
    await setAssignment({ weekStart, date, shift, staffId: null, status: "vacant", ...hours });
    revalidatePath("/rota/[week]", "page");
    return { ok: true };
  }

  const name = canonicalName(parsed.data.name);
  let person = await findStaffByName(name);
  if (!person) {
    if (!parsed.data.createIfMissing) return { ok: false, needsCreate: true, name };
    try {
      person = await createStaff({
        name,
        kind: parsed.data.kind ?? "bank",
        preferred: [],
        allowed: [],
      });
    } catch (error) {
      if (!isDuplicate(error)) return { ok: false, error: "That name could not be added." };
      person = await findStaffByName(name);
    }
  }
  if (!person) return { ok: false, error: "That name could not be added." };
  if (!person.active) return { ok: false, error: "That staff member is inactive. Reactivate them on the Staff page." };

  await setAssignment({ weekStart, date, shift, staffId: person.id, status, ...hours });
  revalidatePath("/rota/[week]", "page");
  return { ok: true };
}

export async function generateWeek(formData: FormData): Promise<void> {
  await requireAdmin();
  const weekStart = String(formData.get("weekStart") ?? "");
  const span = parseSpan(String(formData.get("span") ?? ""));
  if (!isMonday(weekStart)) redirect("/rota");
  const existing = await getWeek(weekStart);
  if (existing?.status === "published") redirect(rotaHref(weekStart, span, "published"));

  const people = await listStaff();
  const away = await listUnavailability(addDays(weekStart, -2), addDays(weekStart, 9));
  const result = generateRota({
    weekStart,
    staff: people,
    unavailable: away.map((item) => ({ staffId: item.staffId, start: item.start, end: item.end })),
    locked: existing?.assignments.filter((slot) => slot.source === "manual") ?? [],
    history: await historyForWeek(weekStart),
    nextWeekLocked: await nextTuesdayLocks(weekStart),
  });
  await saveGeneratedWeek(weekStart, result.assignments);
  revalidatePath("/rota/[week]", "page");
  redirect(rotaHref(weekStart, span));
}

export async function clearWeekAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const weekStart = String(formData.get("weekStart") ?? "");
  const span = parseSpan(String(formData.get("span") ?? ""));
  if (!isMonday(weekStart)) redirect("/rota");
  await clearWeekAssignments(weekStart);
  revalidatePath("/rota/[week]", "page");
  redirect(rotaHref(weekStart, span, "cleared"));
}

export async function setStatus(formData: FormData): Promise<void> {
  await requireAdmin();
  const weekStart = String(formData.get("weekStart") ?? "");
  const span = parseSpan(String(formData.get("span") ?? ""));
  const status = formData.get("status") === "published" ? "published" : "draft";
  if (!isMonday(weekStart)) redirect("/rota");
  await setWeekStatus(weekStart, status);
  revalidatePath("/rota/[week]", "page");
  redirect(rotaHref(weekStart, span));
}
