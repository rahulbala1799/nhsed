import { addDays, formatUk, weekDates, weekdayName } from "@/lib/rota/dates";
import { defaultSpan, displaySpan, formatSpan, shiftsForDate, spanIsCustom } from "@/lib/rota/shifts";
import type { ShiftCode, SlotAssignment, StaffKind } from "@/lib/rota/types";

export interface WhatsAppStaff {
  id: string;
  name: string;
  kind: StaffKind;
  active: boolean;
}

function dayHeading(iso: string): string {
  const [, month, day] = iso.split("-");
  return `${weekdayName(iso)} ${day}/${month}`;
}

const groups: { label: string; shifts: ShiftCode[] }[] = [
  { label: "AM", shifts: ["ED_AM_1", "ED_AM_2"] },
  { label: "PM", shifts: ["ED_PM_1", "ED_PM_2"] },
  { label: "D/c", shifts: ["DISCHARGE"] },
  { label: "Out", shifts: ["OUTLIER"] },
];

function isFilled(slot: SlotAssignment | undefined, directory: Map<string, WhatsAppStaff>): boolean {
  const person = slot?.staffId ? directory.get(slot.staffId) : undefined;
  return Boolean(person && slot && slot.status !== "vacant");
}

/**
 * Weekday message in the bank-rota style:
 * Rota dd/mm/yy - dd/mm/yy, then AM, PM, D/c and Out on one line each.
 * A clock time is added only when it is not the usual hours for that shift.
 */
export function whatsAppMessage(input: {
  weekStart: string;
  assignments: SlotAssignment[];
  staff: WhatsAppStaff[];
  hideVacancies: boolean;
}): string {
  const dates = weekDates(input.weekStart).slice(0, 5);
  const directory = new Map(input.staff.map((person) => [person.id, person]));
  const lookup = new Map(input.assignments.map((slot) => [`${slot.date}|${slot.shift}`, slot]));
  const blocks: string[] = [`Rota ${formatUk(dates[0])} - ${formatUk(addDays(input.weekStart, 4))}`, ""];

  for (const date of dates) {
    const lines: string[] = [];
    for (const group of groups) {
      const parts: string[] = [];
      for (const shift of group.shifts) {
        if (!shiftsForDate(date).includes(shift)) continue;
        const slot = lookup.get(`${date}|${shift}`);
        const person = slot?.staffId ? directory.get(slot.staffId) : undefined;
        if (isFilled(slot, directory) && person && slot) {
          const time =
            spanIsCustom(shift, slot.starts, slot.ends) && displaySpan(shift, slot.starts, slot.ends)
              ? ` (${displaySpan(shift, slot.starts, slot.ends)})`
              : "";
          const note = slot.status === "sick" || slot.status === "leave" ? ` (${slot.status})` : "";
          parts.push(`${person.name}${time}${note}`);
        } else if (!input.hideVacancies) {
          parts.push("(VACANT)");
        }
      }
      if (parts.length > 0) lines.push(`${group.label} - ${parts.join(", ")}`);
    }
    if (lines.length === 0) continue;
    blocks.push(dayHeading(date), ...lines, "");
  }

  return blocks.join("\n").trimEnd();
}

/**
 * Only the empty shifts, including Saturday and Sunday ED, so people can offer to cover them.
 * Usual hours sit on the line. Weekend discharge and outlier stay out because those slots are N/A.
 */
export function vacantShiftsMessage(input: {
  weekStart: string;
  assignments: SlotAssignment[];
  staff: WhatsAppStaff[];
}): string {
  const dates = weekDates(input.weekStart);
  const directory = new Map(input.staff.map((person) => [person.id, person]));
  const lookup = new Map(input.assignments.map((slot) => [`${slot.date}|${slot.shift}`, slot]));
  const blocks: string[] = [`Vacant shifts ${formatUk(dates[0])} - ${formatUk(dates[6])}`, ""];

  for (const date of dates) {
    const lines: string[] = [];
    for (const group of groups) {
      const open: string[] = [];
      let hours = "";
      for (const shift of group.shifts) {
        if (!shiftsForDate(date).includes(shift)) continue;
        const slot = lookup.get(`${date}|${shift}`);
        if (isFilled(slot, directory)) continue;
        open.push("(VACANT)");
        const span = defaultSpan(shift);
        if (span) hours = formatSpan(span.starts, span.ends);
      }
      if (open.length > 0) lines.push(`${group.label} - ${open.join(", ")}${hours ? ` ${hours}` : ""}`);
    }
    if (lines.length === 0) continue;
    blocks.push(dayHeading(date), ...lines, "");
  }

  if (blocks.length === 2) return `No vacant shifts ${formatUk(dates[0])} - ${formatUk(dates[6])}`;
  return blocks.join("\n").trimEnd();
}
