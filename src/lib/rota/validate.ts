import { addDays, formatUk, isMonday, weekDates, weekdayIndex, weekdayName, weekendProtection } from "@/lib/rota/dates";
import { slotExists } from "@/lib/rota/shifts";
import type { RotaWarning, ShiftCode, SlotAssignment, StaffMember, Unavailability } from "@/lib/rota/types";

function shortDate(iso: string): string {
  const [, month, day] = iso.split("-");
  return `${day}/${month}`;
}

/** Plain-language reason when a Thursday or Tuesday assignment breaks the weekend rule. */
export function offDayReason(
  name: string,
  date: string,
  staffId: string,
  assignments: SlotAssignment[],
): string | null {
  const day = weekdayIndex(date);
  let saturday: string;
  let sunday: string;
  if (day === 4) {
    saturday = addDays(date, 2);
    sunday = addDays(date, 3);
  } else if (day === 2) {
    saturday = addDays(date, -3);
    sunday = addDays(date, -2);
  } else {
    return null;
  }
  const worked = (iso: string) =>
    assignments.some(
      (slot) =>
        slot.date === iso && slot.staffId === staffId && slot.status !== "vacant" && slotExists(slot.date, slot.shift),
    );
  if (!worked(saturday) || !worked(sunday)) return null;
  return `${name} should be off on ${weekdayName(date)} ${shortDate(date)} because they worked Saturday ${shortDate(saturday)} and Sunday ${shortDate(sunday)}.`;
}

export function validateRota(input: {
  weekStart: string;
  assignments: SlotAssignment[];
  staff: StaffMember[];
  unavailable: Unavailability[];
  nextWeek: SlotAssignment[];
}): RotaWarning[] {
  if (!isMonday(input.weekStart)) {
    return [{ code: "double_booked", message: "Rota week must start on a Monday." }];
  }
  const warnings: RotaWarning[] = [];
  const directory = new Map(input.staff.map((person) => [person.id, person]));
  const dates = new Set(weekDates(input.weekStart));
  const byPersonDay = new Map<string, ShiftCode[]>();

  for (const slot of input.assignments) {
    if (!dates.has(slot.date) || !slot.staffId || slot.status === "vacant" || !slotExists(slot.date, slot.shift)) continue;
    const person = directory.get(slot.staffId);
    const label = person?.name ?? "A removed staff member";
    const tallyKey = `${slot.staffId}|${slot.date}`;
    const shifts = byPersonDay.get(tallyKey) ?? [];
    shifts.push(slot.shift);
    byPersonDay.set(tallyKey, shifts);

    if (!person || !person.active) {
      warnings.push({
        code: "inactive",
        message: `${label} is not an active staff member.`,
        date: slot.date,
        staffId: slot.staffId,
      });
    }

    const away = input.unavailable.some(
      (range) => range.staffId === slot.staffId && range.start <= slot.date && slot.date <= range.end,
    );
    if (away) {
      warnings.push({
        code: "unavailable",
        message: `${label} is marked unavailable on this day.`,
        date: slot.date,
        staffId: slot.staffId,
      });
    }
  }

  for (const [key, shifts] of byPersonDay) {
    if (shifts.length < 2) continue;
    const unique = new Set(shifts);
    if (unique.size === 2 && unique.has("DISCHARGE") && unique.has("OUTLIER")) continue;
    const [staffId, date] = key.split("|");
    const person = directory.get(staffId);
    warnings.push({
      code: "double_booked",
      message: `${person?.name ?? "A staff member"} is on more than one shift this day.`,
      date,
      staffId,
    });
  }

  const { saturday, sunday, thursday, nextTuesday } = weekendProtection(input.weekStart);
  const onDay = (date: string, pool: SlotAssignment[] = input.assignments) => {
    const ids = new Set<string>();
    for (const slot of pool) {
      if (slot.date === date && slot.staffId && slot.status !== "vacant" && slotExists(slot.date, slot.shift)) {
        ids.add(slot.staffId);
      }
    }
    return ids;
  };
  const saturdayIds = onDay(saturday);
  const sundayIds = onDay(sunday);
  const thursdayIds = onDay(thursday);
  const tuesdayIds = onDay(nextTuesday, input.nextWeek);
  const everyone = new Set([...saturdayIds, ...sundayIds]);

  for (const staffId of everyone) {
    const person = directory.get(staffId);
    const label = person?.name ?? "A staff member";
    const both = saturdayIds.has(staffId) && sundayIds.has(staffId);
    const one = saturdayIds.has(staffId) !== sundayIds.has(staffId);
    if (one) {
      warnings.push({
        code: "weekend_pair",
        message: `${label} is on only one weekend day. The weekend rule applies when both days are worked.`,
        staffId,
        date: saturday,
      });
    }
    if (both && thursdayIds.has(staffId)) {
      warnings.push({
        code: "weekend_off",
        message:
          offDayReason(label, thursday, staffId, input.assignments) ??
          `${label} should be off on Thursday ${formatUk(thursday)} because they worked both weekend days.`,
        staffId,
        date: thursday,
      });
    }
    if (both && tuesdayIds.has(staffId)) {
      warnings.push({
        code: "weekend_off",
        message:
          offDayReason(label, nextTuesday, staffId, [...input.assignments, ...input.nextWeek]) ??
          `${label} should be off on Tuesday ${formatUk(nextTuesday)} because they worked both weekend days.`,
        staffId,
        date: nextTuesday,
      });
    }
  }

  return warnings;
}
