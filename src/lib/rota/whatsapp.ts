import { formatUk, weekDates, weekdayName } from "@/lib/rota/dates";
import { displaySpan, shiftsForDate, spanIsCustom } from "@/lib/rota/shifts";
import { nameKey } from "@/lib/names";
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

function includePerson(person: WhatsAppStaff): boolean {
  return person.kind === "bank" || nameKey(person.name) === "emil";
}

/**
 * Bank doctors, plus Emil on the shift he is covering.
 * A clock time is added only when it is not the usual hours for that shift.
 */
export function whatsAppMessage(input: {
  weekStart: string;
  assignments: SlotAssignment[];
  staff: WhatsAppStaff[];
  hideVacancies: boolean;
}): string {
  const dates = weekDates(input.weekStart);
  const directory = new Map(input.staff.map((person) => [person.id, person]));
  const lookup = new Map(input.assignments.map((slot) => [`${slot.date}|${slot.shift}`, slot]));
  const blocks: string[] = [`Rota ${formatUk(dates[0])} - ${formatUk(dates[6])}`, ""];

  const groups: { label: string; shifts: ShiftCode[] }[] = [
    { label: "AM", shifts: ["ED_AM_1", "ED_AM_2"] },
    { label: "PM", shifts: ["ED_PM_1", "ED_PM_2"] },
    { label: "D/c", shifts: ["DISCHARGE"] },
    { label: "Out", shifts: ["OUTLIER"] },
  ];

  for (const date of dates) {
    const lines: string[] = [];
    for (const group of groups) {
      const parts: string[] = [];
      for (const shift of group.shifts) {
        if (!shiftsForDate(date).includes(shift)) continue;
        const slot = lookup.get(`${date}|${shift}`);
        const person = slot?.staffId ? directory.get(slot.staffId) : undefined;
        const named = person && slot && slot.status !== "vacant" && includePerson(person);
        if (named && person && slot) {
          const time =
            spanIsCustom(shift, slot.starts, slot.ends) && displaySpan(shift, slot.starts, slot.ends)
              ? ` (${displaySpan(shift, slot.starts, slot.ends)})`
              : "";
          parts.push(`${person.name}${time}`);
        } else if (!named && !input.hideVacancies && (!person || slot?.status === "vacant")) {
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
