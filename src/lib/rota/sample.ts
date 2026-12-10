import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { canonicalName, nameKey } from "@/lib/names";
import { slotExists } from "@/lib/rota/shifts";
import type { ShiftCode, ShiftFamily, SlotAssignment, StaffKind, StaffMember, Unavailability } from "@/lib/rota/types";

export interface SampleFile {
  weekStart: string;
  assumptions: string[];
  staff: {
    name: string;
    kind?: StaffKind;
    preferred: ShiftFamily[];
    allowed: ShiftFamily[];
  }[];
  unavailable: { name: string; start: string; end: string; reason: string }[];
  days: {
    date: string;
    am: (string | null)[];
    pm: (string | null)[];
    discharge: string | null;
    outlier: string | null;
  }[];
}

export interface SampleModel {
  file: SampleFile;
  staff: StaffMember[];
  unavailable: Unavailability[];
  assignments: SlotAssignment[];
}

const SAMPLE_PATH = path.join(process.cwd(), "data", "sample-rota-2026-12-14.local.json");

export async function readSampleFile(): Promise<SampleFile | null> {
  try {
    const raw = await readFile(SAMPLE_PATH, "utf8");
    return JSON.parse(raw) as SampleFile;
  } catch {
    return null;
  }
}

export function modelFromSample(file: SampleFile): SampleModel {
  const staff: StaffMember[] = file.staff.map((person) => ({
    id: nameKey(person.name),
    name: canonicalName(person.name),
    kind: person.kind ?? "substantive",
    active: true,
    preferred: person.preferred,
    allowed: Array.from(new Set([...person.allowed, ...person.preferred])),
  }));
  const unavailable: Unavailability[] = file.unavailable.map((entry) => ({
    staffId: nameKey(entry.name),
    start: entry.start,
    end: entry.end,
  }));
  const assignments: SlotAssignment[] = [];
  for (const day of file.days) {
    const pairs: [ShiftCode, string | null][] = [
      ["ED_AM_1", day.am[0] ?? null],
      ["ED_AM_2", day.am[1] ?? null],
      ["ED_PM_1", day.pm[0] ?? null],
      ["ED_PM_2", day.pm[1] ?? null],
      ["DISCHARGE", day.discharge],
      ["OUTLIER", day.outlier],
    ];
    for (const [shift, name] of pairs) {
      if (!slotExists(day.date, shift)) continue;
      const cleaned = name ? canonicalName(name) : "";
      assignments.push({
        date: day.date,
        shift,
        staffId: cleaned ? nameKey(cleaned) : null,
        status: cleaned ? "assigned" : "vacant",
        source: "manual",
      });
    }
  }
  return { file, staff, unavailable, assignments };
}
