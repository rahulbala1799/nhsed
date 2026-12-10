import { addDays } from "@/lib/rota/dates";
import { generateRota } from "@/lib/rota/generate";
import { shiftFamily } from "@/lib/rota/shifts";
import { validateRota } from "@/lib/rota/validate";
import type { SlotAssignment, StaffMember, Unavailability, Weights } from "@/lib/rota/types";

export interface WeekSimulation {
  weekStart: string;
  assignments: SlotAssignment[];
  warnings: ReturnType<typeof validateRota>;
  vacancies: number;
}

export interface SimulationReport {
  weeks: WeekSimulation[];
  vacancies: number;
  weekendViolations: number;
  preferredMatchPct: number;
  shiftCounts: { staffId: string; name: string; shifts: number }[];
}

export function simulateWeeks(input: {
  startMonday: string;
  weeks: number;
  staff: StaffMember[];
  unavailable: Unavailability[];
  history?: SlotAssignment[];
  weights?: Partial<Weights>;
}): SimulationReport {
  const weeks: WeekSimulation[] = [];
  let history = [...(input.history ?? [])];
  let preferredHits = 0;
  let preferredChecked = 0;

  for (let index = 0; index < input.weeks; index += 1) {
    const weekStart = addDays(input.startMonday, index * 7);
    const generated = generateRota({
      weekStart,
      staff: input.staff,
      unavailable: input.unavailable,
      locked: [],
      history,
      nextWeekLocked: [],
      weights: input.weights,
    });
    const nextWeek = generateRota({
      weekStart: addDays(weekStart, 7),
      staff: input.staff,
      unavailable: input.unavailable,
      locked: [],
      history: [...history, ...generated.assignments],
      nextWeekLocked: [],
      weights: input.weights,
    }).assignments;
    const warnings = validateRota({
      weekStart,
      assignments: generated.assignments,
      staff: input.staff,
      unavailable: input.unavailable,
      nextWeek,
    });
    const vacancies = generated.assignments.filter(
      (slot) => slot.shift.startsWith("ED_") && slot.staffId === null,
    ).length;
    weeks.push({ weekStart, assignments: generated.assignments, warnings, vacancies });
    history = [...history, ...generated.assignments];

    for (const slot of generated.assignments) {
      if (!slot.staffId || slot.shift === "SUB") continue;
      const person = input.staff.find((member) => member.id === slot.staffId);
      if (!person || person.preferred.length === 0) continue;
      preferredChecked += 1;
      if (person.preferred.includes(shiftFamily(slot.shift))) preferredHits += 1;
    }
  }

  const counts = new Map<string, number>();
  for (const week of weeks) {
    for (const slot of week.assignments) {
      if (!slot.staffId || slot.status === "vacant") continue;
      counts.set(slot.staffId, (counts.get(slot.staffId) ?? 0) + 1);
    }
  }

  const weekendViolations = weeks.reduce(
    (total, week) =>
      total + week.warnings.filter((warning) => warning.code === "weekend_off" || warning.code === "weekend_pair").length,
    0,
  );

  return {
    weeks,
    vacancies: weeks.reduce((total, week) => total + week.vacancies, 0),
    weekendViolations,
    preferredMatchPct: preferredChecked === 0 ? 100 : Math.round((preferredHits / preferredChecked) * 100),
    shiftCounts: input.staff
      .map((person) => ({
        staffId: person.id,
        name: person.name,
        shifts: counts.get(person.id) ?? 0,
      }))
      .sort((a, b) => b.shifts - a.shifts || a.name.localeCompare(b.name)),
  };
}
