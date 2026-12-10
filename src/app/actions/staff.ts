"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth/session";
import {
  addUnavailability,
  clearRotaData,
  createStaff,
  listStaff,
  removeUnavailability,
  setAssignment,
  staffNameTaken,
  updateStaff,
} from "@/lib/db/queries";
import { canonicalName } from "@/lib/names";
import { isMonday, mondayOnOrBefore, parseSpan, rotaHref } from "@/lib/rota/dates";
import { readDecemberFile } from "@/lib/rota/december";
import { slotExists } from "@/lib/rota/shifts";
import type { ShiftFamily } from "@/lib/rota/types";

const pools = ["AM", "PM"] as const;

const staffSchema = z.object({
  name: z.string().trim().min(2).max(80),
  kind: z.enum(["substantive", "bank"]),
  pool: z.array(z.enum(pools)),
  notes: z.string().trim().max(500).optional(),
});

function selectedFamilies(formData: FormData, key: string): string[] {
  return formData.getAll(key).map(String);
}

function isDuplicate(error: unknown): boolean {
  return error instanceof Error && /unique|duplicate/i.test(error.message);
}

export async function createStaffAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const parsed = staffSchema.safeParse({
    name: formData.get("name"),
    kind: formData.get("kind"),
    pool: selectedFamilies(formData, "pool"),
    notes: String(formData.get("notes") ?? ""),
  });
  if (!parsed.success) redirect("/staff?notice=check");
  const pool = parsed.data.pool as ShiftFamily[];
  try {
    await createStaff({
      name: parsed.data.name,
      kind: parsed.data.kind,
      preferred: pool,
      allowed: pool,
      notes: parsed.data.notes,
    });
  } catch (error) {
    if (isDuplicate(error)) redirect("/staff?notice=exists");
    throw error;
  }
  revalidatePath("/staff");
  redirect("/staff");
}

export async function updateStaffAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const parsed = staffSchema.safeParse({
    name: formData.get("name"),
    kind: formData.get("kind"),
    pool: selectedFamilies(formData, "pool"),
    notes: String(formData.get("notes") ?? ""),
  });
  if (!parsed.success || !id) redirect("/staff?notice=check");
  if (await staffNameTaken(parsed.data.name, id)) redirect("/staff?notice=exists");
  const pool = parsed.data.pool as ShiftFamily[];
  await updateStaff({
    id,
    name: parsed.data.name,
    kind: parsed.data.kind,
    preferred: pool,
    allowed: pool,
    notes: parsed.data.notes,
    active: formData.get("active") === "true",
  });
  revalidatePath("/staff");
  redirect("/staff");
}

export async function addLeaveAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const weekStart = String(formData.get("weekStart") ?? "");
  const staffId = String(formData.get("staffId") ?? "");
  const start = String(formData.get("start") ?? "");
  const end = String(formData.get("end") ?? "");
  const reason = String(formData.get("reason") ?? "leave");
  const span = parseSpan(String(formData.get("span") ?? ""));
  const back = isMonday(weekStart) ? rotaHref(weekStart, span) : "/rota";
  const invalid = isMonday(weekStart) ? rotaHref(weekStart, span, "check") : "/rota?notice=check";
  if (!staffId || !/^\d{4}-\d{2}-\d{2}$/.test(start) || !/^\d{4}-\d{2}-\d{2}$/.test(end) || end < start) {
    redirect(invalid);
  }
  if (!["leave", "sick", "request"].includes(reason)) redirect(invalid);
  await addUnavailability({ staffId, start, end, reason });
  revalidatePath("/rota/[week]", "page");
  redirect(back);
}

export async function removeLeaveAction(formData: FormData): Promise<void> {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const weekStart = String(formData.get("weekStart") ?? "");
  if (id) await removeUnavailability(id);
  const span = parseSpan(String(formData.get("span") ?? ""));
  const back = isMonday(weekStart) ? rotaHref(weekStart, span) : "/staff";
  revalidatePath("/rota/[week]", "page");
  redirect(back);
}

export async function loadDecemberAction(): Promise<void> {
  await requireAdmin();
  const file = await readDecemberFile();
  if (!file) redirect("/staff?notice=nofile");
  await clearRotaData();
  for (const person of file.staff) {
    const pool = person.pool;
    await createStaff({
      name: person.name,
      kind: person.kind,
      preferred: pool,
      allowed: pool,
    });
  }
  const people = new Map((await listStaff()).map((person) => [canonicalName(person.name).toLowerCase(), person]));
  for (const slot of file.slots) {
    if (!slotExists(slot.date, slot.shift)) continue;
    const person = people.get(canonicalName(slot.name).toLowerCase());
    if (!person) continue;
    await setAssignment({
      weekStart: mondayOnOrBefore(slot.date),
      date: slot.date,
      shift: slot.shift,
      staffId: person.id,
      status: "assigned",
    });
  }
  revalidatePath("/staff");
  revalidatePath("/rota");
  redirect("/rota/2026-12-14");
}
