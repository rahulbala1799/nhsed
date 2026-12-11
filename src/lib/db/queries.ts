import "server-only";

import { and, asc, eq, gte, lte } from "drizzle-orm";
import { getDatabase } from "@/lib/db/client";
import { assignments, auditLog, rotaWeeks, staff, unavailability } from "@/lib/db/schema";
import { addDays, isMonday, weekDates } from "@/lib/rota/dates";
import { slotExists } from "@/lib/rota/shifts";
import { nameKey } from "@/lib/names";
import type {
  AssignmentSource,
  AssignmentStatus,
  ShiftCode,
  ShiftFamily,
  SlotAssignment,
  StaffKind,
  StaffMember,
  Unavailability,
} from "@/lib/rota/types";

function civil(value: unknown): string {
  if (value instanceof Date) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, "0");
    const day = String(value.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  return String(value).slice(0, 10);
}

function asFamilies(value: unknown): ShiftFamily[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is ShiftFamily =>
    ["AM", "PM", "DISCHARGE", "OUTLIER", "SUB"].includes(String(item)),
  );
}

export interface StaffRecord extends StaffMember {
  notes: string | null;
}

export interface UnavailabilityRecord extends Unavailability {
  id: string;
  reason: string;
  note: string | null;
}

export interface WeekRecord {
  id: string;
  weekStart: string;
  status: "draft" | "published";
  assignments: SlotAssignment[];
}

function mapStaff(row: typeof staff.$inferSelect): StaffRecord {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind === "bank" ? "bank" : "substantive",
    active: row.active,
    preferred: asFamilies(row.preferred),
    allowed: asFamilies(row.allowed),
    notes: row.notes,
  };
}

function mapAssignment(row: typeof assignments.$inferSelect): SlotAssignment {
  return {
    date: civil(row.shiftDate),
    shift: row.shiftCode as ShiftCode,
    staffId: row.staffId,
    status: row.status as AssignmentStatus,
    source: row.source as AssignmentSource,
    starts: row.starts,
    ends: row.ends,
  };
}

export async function listStaff(): Promise<StaffRecord[]> {
  const database = await getDatabase();
  const rows = await database.select().from(staff).orderBy(asc(staff.name));
  return rows.map(mapStaff);
}

export async function findStaffByName(name: string): Promise<StaffRecord | null> {
  const database = await getDatabase();
  const rows = await database.select().from(staff).where(eq(staff.nameKey, nameKey(name))).limit(1);
  return rows[0] ? mapStaff(rows[0]) : null;
}

export async function createStaff(input: {
  name: string;
  kind: StaffKind;
  preferred: ShiftFamily[];
  allowed: ShiftFamily[];
  notes?: string;
}): Promise<StaffRecord> {
  const database = await getDatabase();
  const allowed = Array.from(new Set([...input.allowed, ...input.preferred]));
  const rows = await database
    .insert(staff)
    .values({
      name: input.name.trim().replace(/\s+/g, " "),
      nameKey: nameKey(input.name),
      kind: input.kind,
      preferred: input.preferred,
      allowed,
      notes: input.notes?.trim() || null,
    })
    .returning();
  await writeAudit("staff.create", { staffId: rows[0].id, kind: input.kind });
  return mapStaff(rows[0]);
}

export async function updateStaff(input: {
  id: string;
  name: string;
  kind: StaffKind;
  preferred: ShiftFamily[];
  allowed: ShiftFamily[];
  notes?: string;
  active: boolean;
}): Promise<void> {
  const database = await getDatabase();
  const allowed = Array.from(new Set([...input.allowed, ...input.preferred]));
  await database
    .update(staff)
    .set({
      name: input.name.trim().replace(/\s+/g, " "),
      nameKey: nameKey(input.name),
      kind: input.kind,
      preferred: input.preferred,
      allowed,
      notes: input.notes?.trim() || null,
      active: input.active,
    })
    .where(eq(staff.id, input.id));
  await writeAudit("staff.update", { staffId: input.id, active: input.active });
}

export async function listUnavailability(start: string, end: string): Promise<UnavailabilityRecord[]> {
  const database = await getDatabase();
  const rows = await database
    .select()
    .from(unavailability)
    .where(and(lte(unavailability.startDate, end), gte(unavailability.endDate, start)));
  return rows.map((row) => ({
    id: row.id,
    staffId: row.staffId,
    start: civil(row.startDate),
    end: civil(row.endDate),
    reason: row.reason,
    note: row.note,
  }));
}

export async function addUnavailability(input: {
  staffId: string;
  start: string;
  end: string;
  reason: string;
  note?: string;
}): Promise<void> {
  const database = await getDatabase();
  await database.insert(unavailability).values({
    staffId: input.staffId,
    startDate: input.start,
    endDate: input.end,
    reason: input.reason,
    note: input.note?.trim() || null,
  });
  await writeAudit("unavailability.create", { staffId: input.staffId, start: input.start, end: input.end });
}

export async function removeUnavailability(id: string): Promise<void> {
  const database = await getDatabase();
  await database.delete(unavailability).where(eq(unavailability.id, id));
  await writeAudit("unavailability.delete", { id });
}

async function ensureWeek(weekStart: string): Promise<{ id: string; status: "draft" | "published" }> {
  const database = await getDatabase();
  const existing = await database.select().from(rotaWeeks).where(eq(rotaWeeks.weekStart, weekStart)).limit(1);
  if (existing[0]) {
    return { id: existing[0].id, status: existing[0].status === "published" ? "published" : "draft" };
  }
  const created = await database.insert(rotaWeeks).values({ weekStart, status: "draft" }).returning();
  return { id: created[0].id, status: "draft" };
}

export async function getWeek(weekStart: string): Promise<WeekRecord | null> {
  if (!isMonday(weekStart)) return null;
  const database = await getDatabase();
  const weeks = await database.select().from(rotaWeeks).where(eq(rotaWeeks.weekStart, weekStart)).limit(1);
  if (!weeks[0]) return null;
  const rows = await database
    .select()
    .from(assignments)
    .where(eq(assignments.rotaWeekId, weeks[0].id))
    .orderBy(asc(assignments.shiftDate), asc(assignments.shiftCode));
  return {
    id: weeks[0].id,
    weekStart: civil(weeks[0].weekStart),
    status: weeks[0].status === "published" ? "published" : "draft",
    assignments: rows.map(mapAssignment),
  };
}

export async function saveGeneratedWeek(weekStart: string, slots: SlotAssignment[]): Promise<void> {
  const database = await getDatabase();
  const week = await ensureWeek(weekStart);
  if (week.status === "published") {
    throw new Error("Unpublish this week before generating it again.");
  }
  await database.transaction(async (tx) => {
    const current = await tx.select().from(assignments).where(eq(assignments.rotaWeekId, week.id));
    const manual = new Set(
      current.filter((row) => row.source === "manual").map((row) => `${civil(row.shiftDate)}|${row.shiftCode}`),
    );
    await tx.delete(assignments).where(and(eq(assignments.rotaWeekId, week.id), eq(assignments.source, "generated")));
    const fresh = slots.filter((slot) => !manual.has(`${slot.date}|${slot.shift}`));
    if (fresh.length === 0) return;
    await tx.insert(assignments).values(
      fresh.map((slot) => ({
        rotaWeekId: week.id,
        shiftDate: slot.date,
        shiftCode: slot.shift,
        staffId: slot.staffId,
        status: slot.status,
        source: slot.source,
        note: null,
      })),
    );
  });
  await writeAudit("rota.generate", { weekStart, slots: slots.length });
}

export async function setAssignment(input: {
  weekStart: string;
  date: string;
  shift: ShiftCode;
  staffId: string | null;
  status: AssignmentStatus;
  starts?: string | null;
  ends?: string | null;
}): Promise<void> {
  if (!slotExists(input.date, input.shift)) return;
  const database = await getDatabase();
  const week = await ensureWeek(input.weekStart);
  const starts = input.starts || null;
  const ends = input.ends || null;
  await database
    .insert(assignments)
    .values({
      rotaWeekId: week.id,
      shiftDate: input.date,
      shiftCode: input.shift,
      staffId: input.staffId,
      status: input.status,
      source: "manual",
      note: null,
      starts,
      ends,
    })
    .onConflictDoUpdate({
      target: [assignments.rotaWeekId, assignments.shiftDate, assignments.shiftCode],
      set: {
        staffId: input.staffId,
        status: input.status,
        source: "manual",
        starts,
        ends,
      },
    });
  await writeAudit("rota.assign", {
    weekStart: input.weekStart,
    date: input.date,
    shift: input.shift,
    staffId: input.staffId,
    status: input.status,
  });
}

export async function clearWeekAssignments(weekStart: string): Promise<void> {
  const database = await getDatabase();
  const weeks = await database.select().from(rotaWeeks).where(eq(rotaWeeks.weekStart, weekStart)).limit(1);
  if (!weeks[0]) return;
  await database.delete(assignments).where(eq(assignments.rotaWeekId, weeks[0].id));
  await database.update(rotaWeeks).set({ status: "draft" }).where(eq(rotaWeeks.id, weeks[0].id));
  await writeAudit("rota.clear_week", { weekStart });
}

export async function setWeekStatus(weekStart: string, status: "draft" | "published"): Promise<void> {
  const database = await getDatabase();
  const week = await ensureWeek(weekStart);
  await database.update(rotaWeeks).set({ status }).where(eq(rotaWeeks.id, week.id));
  await writeAudit("rota.status", { weekStart, status });
}

export async function historyForWeek(weekStart: string): Promise<SlotAssignment[]> {
  const database = await getDatabase();
  const previousStart = addDays(weekStart, -7);
  const previous = await getWeek(previousStart);
  if (!previous) return [];
  return previous.assignments;
}

export async function nextTuesdayLocks(weekStart: string): Promise<SlotAssignment[]> {
  const next = await getWeek(addDays(weekStart, 7));
  if (!next) return [];
  const tuesday = addDays(weekStart, 8);
  return next.assignments.filter((slot) => slot.date === tuesday);
}

export async function assignmentsTouching(start: string, end: string): Promise<SlotAssignment[]> {
  const database = await getDatabase();
  const rows = await database
    .select()
    .from(assignments)
    .where(and(gte(assignments.shiftDate, start), lte(assignments.shiftDate, end)));
  return rows.map(mapAssignment);
}

export async function writeAudit(action: string, detail: Record<string, unknown>): Promise<void> {
  const database = await getDatabase();
  await database.insert(auditLog).values({ action, detail });
}

export function weekRange(weekStart: string): { start: string; end: string } {
  const dates = weekDates(weekStart);
  return { start: dates[0], end: dates[6] };
}

export async function staffNameTaken(name: string, exceptId?: string): Promise<boolean> {
  const existing = await findStaffByName(name);
  if (!existing) return false;
  return existing.id !== exceptId;
}

export async function clearRotaData(): Promise<void> {
  const database = await getDatabase();
  await database.delete(assignments);
  await database.delete(unavailability);
  await database.delete(rotaWeeks);
  await database.delete(staff);
  await writeAudit("rota.clear", {});
}

export async function listWeeks(): Promise<{ weekStart: string; status: string }[]> {
  const database = await getDatabase();
  const rows = await database.select().from(rotaWeeks).orderBy(asc(rotaWeeks.weekStart));
  return rows.map((row) => ({ weekStart: civil(row.weekStart), status: row.status }));
}
