import { isWeekendDate } from "@/lib/rota/dates";
import type { ShiftCode, ShiftFamily } from "@/lib/rota/types";

export interface ShiftDefinition {
  code: ShiftCode;
  label: string;
  time: string;
  family: ShiftFamily;
}

export const SHIFT_DEFINITIONS: ShiftDefinition[] = [
  { code: "ED_AM_1", label: "ED AM 1", time: "8:30–16:30", family: "AM" },
  { code: "ED_AM_2", label: "ED AM 2", time: "8:30–16:30", family: "AM" },
  { code: "ED_PM_1", label: "ED PM 1", time: "14:00–22:00", family: "PM" },
  { code: "ED_PM_2", label: "ED PM 2", time: "14:00–22:00", family: "PM" },
  { code: "DISCHARGE", label: "Discharge", time: "8:30–16:30", family: "DISCHARGE" },
  { code: "OUTLIER", label: "Outlier", time: "8:30–16:30", family: "OUTLIER" },
  { code: "SUB", label: "Sub", time: "Flexible", family: "SUB" },
];

const BY_CODE = new Map(SHIFT_DEFINITIONS.map((shift) => [shift.code, shift]));

export function shiftDefinition(code: ShiftCode): ShiftDefinition {
  const definition = BY_CODE.get(code);
  if (!definition) {
    throw new Error(`Unknown shift ${code}`);
  }
  return definition;
}

export function shiftFamily(code: ShiftCode): ShiftFamily {
  return shiftDefinition(code).family;
}

/** Slots that exist on a date. Weekend AM 2, PM 2, Discharge and Outlier are N/A. Sub is optional. */
export function shiftsForDate(iso: string, options?: { includeSub?: boolean }): ShiftCode[] {
  const weekend = isWeekendDate(iso);
  const codes: ShiftCode[] = weekend
    ? ["ED_AM_1", "ED_PM_1"]
    : ["ED_AM_1", "ED_AM_2", "ED_PM_1", "ED_PM_2", "DISCHARGE", "OUTLIER"];
  if (options?.includeSub) {
    codes.push("SUB");
  }
  return codes;
}

export function slotExists(iso: string, shift: ShiftCode): boolean {
  if (shift === "SUB") return true;
  return shiftsForDate(iso).includes(shift);
}

export const CLINICAL_FAMILIES: ShiftFamily[] = ["AM", "PM", "DISCHARGE", "OUTLIER"];

export const POOL_FAMILIES = ["AM", "PM"] as const;

export function defaultSpan(code: ShiftCode): { starts: string; ends: string } | null {
  if (code === "SUB") return null;
  if (code === "ED_PM_1" || code === "ED_PM_2") return { starts: "14:00", ends: "22:00" };
  return { starts: "08:30", ends: "16:30" };
}

export function formatSpan(starts: string, ends: string): string {
  const pretty = (value: string) => value.replace(/^0(\d)/, "$1");
  return `${pretty(starts)}–${pretty(ends)}`;
}

export function displaySpan(code: ShiftCode, starts?: string | null, ends?: string | null): string | null {
  const fallback = defaultSpan(code);
  const start = starts || fallback?.starts;
  const end = ends || fallback?.ends;
  if (!start || !end) return null;
  return formatSpan(start, end);
}

export function spanIsCustom(code: ShiftCode, starts?: string | null, ends?: string | null): boolean {
  const fallback = defaultSpan(code);
  if (!fallback || !starts || !ends) return false;
  return starts !== fallback.starts || ends !== fallback.ends;
}

export const STAFFING_REQUIREMENTS = [
  "Monday–Friday: 2 ED AM + 2 ED PM, filled from the AM and PM pools.",
  "Saturday–Sunday: 1 ED AM + 1 ED PM. Discharge and Outlier are N/A.",
  "Discharge, Outlier and Sub are typed in by hand. Anyone can cover them.",
];
