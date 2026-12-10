import { addDays, isWeekendDate, weekDates, weekendProtection } from "@/lib/rota/dates";
import { shiftFamily, shiftsForDate, slotExists } from "@/lib/rota/shifts";
import {
  DEFAULT_WEIGHTS,
  type GenerateInput,
  type GenerateResult,
  type ShiftCode,
  type ShiftFamily,
  type SlotAssignment,
  type StaffMember,
  type Unavailability,
  type Weights,
} from "@/lib/rota/types";

/**
 * Weekend rule, confirmed against the ward's dates:
 * working BOTH Saturday and Sunday means no shift on the Thursday before
 * (same Mon–Sun week) and no shift on the Tuesday after (the next week).
 * One weekend day on its own does not trigger it.
 * The generator therefore assigns weekend days as a pair.
 * A person already working that Thursday, or already working the following
 * Tuesday, is not eligible for the pair. Published or manual slots win.
 */

const slotKey = (date: string, shift: ShiftCode) => `${date}|${shift}`;

/** The generator fills ED AM and ED PM only. Discharge, Outlier and Sub stay empty. */
function autoShifts(date: string): ShiftCode[] {
  return shiftsForDate(date).filter((shift) => shift.startsWith("ED_"));
}

function covers(range: Unavailability, date: string): boolean {
  return range.start <= date && date <= range.end;
}

function staffById(staff: StaffMember[]): Map<string, StaffMember> {
  return new Map(staff.map((person) => [person.id, person]));
}

function workingOn(assignments: SlotAssignment[], date: string): Set<string> {
  const ids = new Set<string>();
  for (const slot of assignments) {
    if (slot.date === date && slot.staffId && slot.status !== "vacant" && slotExists(slot.date, slot.shift)) {
      ids.add(slot.staffId);
    }
  }
  return ids;
}

function blockedFromHistory(history: SlotAssignment[], weekStart: string): Map<string, Set<string>> {
  const previousSaturday = addDays(weekStart, -2);
  const previousSunday = addDays(weekStart, -1);
  const tuesday = addDays(weekStart, 1);
  const saturdayWorkers = workingOn(history, previousSaturday);
  const sundayWorkers = workingOn(history, previousSunday);
  const blocked = new Map<string, Set<string>>();
  for (const staffId of saturdayWorkers) {
    if (sundayWorkers.has(staffId)) {
      blocked.set(staffId, new Set([tuesday]));
    }
  }
  return blocked;
}

function isBlocked(blocked: Map<string, Set<string>>, staffId: string, date: string): boolean {
  return blocked.get(staffId)?.has(date) ?? false;
}

function unavailableOn(ranges: Unavailability[], staffId: string, date: string): boolean {
  return ranges.some((range) => range.staffId === staffId && covers(range, date));
}

function countShifts(assignments: SlotAssignment[], staffId: string, since: string, until: string): number {
  let count = 0;
  for (const slot of assignments) {
    if (
      slot.staffId === staffId &&
      slot.status !== "vacant" &&
      slot.date >= since &&
      slot.date < until
    ) {
      count += 1;
    }
  }
  return count;
}

function countWeekendDays(assignments: SlotAssignment[], staffId: string, since: string, until: string): number {
  let count = 0;
  for (const slot of assignments) {
    if (
      slot.staffId === staffId &&
      slot.status !== "vacant" &&
      slot.date >= since &&
      slot.date < until &&
      isWeekendDate(slot.date) &&
      slotExists(slot.date, slot.shift)
    ) {
      count += 1;
    }
  }
  return count;
}

function familyWorkedOn(assignments: SlotAssignment[], staffId: string, date: string): ShiftFamily | null {
  for (const slot of assignments) {
    if (slot.date === date && slot.staffId === staffId && slot.status !== "vacant" && slotExists(slot.date, slot.shift)) {
      return shiftFamily(slot.shift);
    }
  }
  return null;
}

interface ScoreContext {
  weights: Weights;
  history: SlotAssignment[];
  placed: SlotAssignment[];
  windowStart: string;
  weekStart: string;
}

function scorePerson(
  person: StaffMember,
  date: string,
  shift: ShiftCode,
  context: ScoreContext,
): number {
  const family = shiftFamily(shift);
  const { weights } = context;
  let score = person.preferred.includes(family) ? weights.preferred : weights.fallback;
  if (person.kind === "substantive") score += weights.substantive;
  const recent = countShifts(context.history, person.id, context.windowStart, context.weekStart);
  const already = countShifts(context.placed, person.id, context.weekStart, "9999-99-99");
  score -= (recent + already) * weights.shiftLoad;
  if (isWeekendDate(date)) {
    score -= countWeekendDays(context.history, person.id, context.windowStart, context.weekStart) * weights.weekendLoad;
  }
  const yesterday = familyWorkedOn(
    [...context.history, ...context.placed],
    person.id,
    addDays(date, -1),
  );
  if (yesterday === "PM" && family === "AM") score -= weights.pmThenAm;
  if (yesterday && yesterday === family) score += weights.continuity;
  return score;
}

function canTake(
  person: StaffMember,
  date: string,
  shift: ShiftCode,
  unavailable: Unavailability[],
  blocked: Map<string, Set<string>>,
  busy: Set<string>,
): boolean {
  if (!person.active) return false;
  if (!person.allowed.includes(shiftFamily(shift))) return false;
  if (unavailableOn(unavailable, person.id, date)) return false;
  if (isBlocked(blocked, person.id, date)) return false;
  if (busy.has(person.id)) return false;
  return true;
}

function busyOn(assignments: SlotAssignment[], date: string): Set<string> {
  return workingOn(assignments, date);
}

function permutations<T>(items: T[]): T[][] {
  if (items.length === 0) return [[]];
  const out: T[][] = [];
  for (let index = 0; index < items.length; index += 1) {
    const rest = items.slice(0, index).concat(items.slice(index + 1));
    for (const tail of permutations(rest)) out.push([items[index], ...tail]);
  }
  return out;
}

function combinations<T>(items: T[], count: number): T[][] {
  if (count === 0) return [[]];
  if (count > items.length) return [];
  const out: T[][] = [];
  for (let index = 0; index <= items.length - count; index += 1) {
    for (const tail of combinations(items.slice(index + 1), count - 1)) {
      out.push([items[index], ...tail]);
    }
  }
  return out;
}

interface WeekendSlot {
  date: string;
  shift: ShiftCode;
  locked: boolean;
  staffId: string | null;
}

function solveWeekend(
  saturday: WeekendSlot[],
  sunday: WeekendSlot[],
  staff: StaffMember[],
  unavailable: Unavailability[],
  blocked: Map<string, Set<string>>,
  context: ScoreContext,
): { assignment: Map<string, string | null>; score: number } | null {
  const people = new Map(staff.map((person) => [person.id, person]));
  const must = new Set<string>();
  for (const slot of [...saturday, ...sunday]) {
    if (slot.locked && slot.staffId) must.add(slot.staffId);
  }

  const best: { current: { assignment: Map<string, string | null>; score: number; tie: string } | null } = {
    current: null,
  };
  let visited = 0;
  const limit = 80000;

  function consider(satIds: (string | null)[], sunIds: (string | null)[], score: number) {
    const tie = `${satIds.join(",")}|${sunIds.join(",")}`;
    if (!best.current || score > best.current.score || (score === best.current.score && tie < best.current.tie)) {
      const assignment = new Map<string, string | null>();
      saturday.forEach((slot, index) => assignment.set(slotKey(slot.date, slot.shift), satIds[index]));
      sunday.forEach((slot, index) => assignment.set(slotKey(slot.date, slot.shift), sunIds[index]));
      best.current = { assignment, score, tie };
    }
  }

  function sundayScore(peopleIds: string[]): { ok: boolean; ids: (string | null)[]; score: number } {
    for (const slot of sunday) {
      if (slot.locked && slot.staffId && !peopleIds.includes(slot.staffId)) {
        return { ok: false, ids: [], score: 0 };
      }
    }
    const fixed = new Set(sunday.filter((slot) => slot.locked && slot.staffId).map((slot) => slot.staffId as string));
    for (const staffId of fixed) {
      if (!peopleIds.includes(staffId)) return { ok: false, ids: [], score: 0 };
    }
    const remaining = peopleIds.filter((id) => !fixed.has(id));
    const openIndexes = sunday
      .map((slot, index) => ({ slot, index }))
      .filter(({ slot }) => !slot.locked)
      .map(({ index }) => index);
    if (remaining.length > openIndexes.length) return { ok: false, ids: [], score: 0 };

    let bestSun: { ids: (string | null)[]; score: number } | null = null;
    for (const chosenIndexes of combinations(openIndexes, remaining.length)) {
      for (const order of permutations(remaining)) {
        const ids: (string | null)[] = sunday.map((slot) => (slot.locked ? slot.staffId : null));
        let score = 0;
        let valid = true;
        order.forEach((staffId, orderIndex) => {
          const slotIndex = chosenIndexes[orderIndex];
          const slot = sunday[slotIndex];
          const person = people.get(staffId);
          if (!person || !canTake(person, slot.date, slot.shift, unavailable, blocked, new Set())) {
            valid = false;
            return;
          }
          ids[slotIndex] = staffId;
          score += scorePerson(person, slot.date, slot.shift, context);
        });
        if (!valid) continue;
        for (let index = 0; index < ids.length; index += 1) {
          if (ids[index] === null) score += context.weights.vacant;
        }
        if (!bestSun || score > bestSun.score) bestSun = { ids, score };
      }
    }
    if (!bestSun) return { ok: false, ids: [], score: 0 };
    return { ok: true, ids: bestSun.ids, score: bestSun.score };
  }

  function walk(index: number, chosen: (string | null)[], used: Set<string>) {
    visited += 1;
    if (visited > limit) return;
    if (index === saturday.length) {
      const workers = chosen.filter((id): id is string => Boolean(id));
      if ([...must].some((id) => !workers.includes(id))) return;
      const sun = sundayScore(workers);
      if (!sun.ok) return;
      let score = sun.score;
      saturday.forEach((slot, slotIndex) => {
        const staffId = chosen[slotIndex];
        if (!staffId) {
          score += context.weights.vacant;
          return;
        }
        const person = people.get(staffId);
        if (!person) return;
        score += scorePerson(person, slot.date, slot.shift, context);
      });
      consider(chosen, sun.ids, score);
      return;
    }

    const slot = saturday[index];
    if (slot.locked) {
      if (slot.staffId && used.has(slot.staffId)) return;
      const nextUsed = new Set(used);
      if (slot.staffId) nextUsed.add(slot.staffId);
      chosen.push(slot.staffId);
      walk(index + 1, chosen, nextUsed);
      chosen.pop();
      return;
    }

    const ranked = staff
      .filter((person) => canTake(person, slot.date, slot.shift, unavailable, blocked, used))
      .filter((person) => canWorkSomeSunday(person, sunday, unavailable, blocked))
      .map((person) => ({ person, score: scorePerson(person, slot.date, slot.shift, context) }))
      .sort((a, b) => b.score - a.score || a.person.id.localeCompare(b.person.id));

    const cap = ranked.slice(0, 6);
    for (const extra of ranked) {
      if (must.has(extra.person.id) && !cap.some((item) => item.person.id === extra.person.id)) {
        cap.push(extra);
      }
    }

    const slotsLeft = saturday.length - index;
    const mustStill = [...must].filter((id) => !used.has(id)).length;

    for (const { person } of cap) {
      used.add(person.id);
      chosen.push(person.id);
      walk(index + 1, chosen, used);
      chosen.pop();
      used.delete(person.id);
    }

    if (mustStill < slotsLeft) {
      chosen.push(null);
      walk(index + 1, chosen, used);
      chosen.pop();
    }
  }

  walk(0, [], new Set());
  if (!best.current) return null;
  return { assignment: best.current.assignment, score: best.current.score };
}

function canWorkSomeSunday(
  person: StaffMember,
  sunday: WeekendSlot[],
  unavailable: Unavailability[],
  blocked: Map<string, Set<string>>,
): boolean {
  return sunday.some((slot) => {
    if (slot.locked) return slot.staffId === person.id;
    return canTake(person, slot.date, slot.shift, unavailable, blocked, new Set());
  });
}

function fillWeekdays(
  dates: string[],
  locked: Map<string, SlotAssignment>,
  weekend: Map<string, string | null>,
  staff: StaffMember[],
  unavailable: Unavailability[],
  blocked: Map<string, Set<string>>,
  context: ScoreContext,
): Map<string, string | null> {
  const placed: SlotAssignment[] = [];
  for (const [key, staffId] of weekend) {
    const [date, shift] = key.split("|") as [string, ShiftCode];
    if (staffId) {
      placed.push({ date, shift, staffId, status: "assigned", source: "generated" });
    }
  }
  for (const slot of locked.values()) {
    if (slot.staffId && slot.status !== "vacant") placed.push(slot);
  }
  context.placed = placed;

  const result = new Map<string, string | null>();
  for (const date of dates) {
    if (isWeekendDate(date)) continue;
    const open = autoShifts(date).filter((shift) => !locked.has(slotKey(date, shift)));
    const rankedSlots = [...open].sort((a, b) => {
      const eligible = (shift: ShiftCode) =>
        staff.filter((person) =>
          canTake(person, date, shift, unavailable, blocked, busyOn(placed, date)),
        ).length;
      return eligible(a) - eligible(b);
    });

    for (const shift of rankedSlots) {
      const busy = busyOn(placed, date);
      const candidates = staff
        .filter((person) => canTake(person, date, shift, unavailable, blocked, busy))
        .map((person) => ({ person, score: scorePerson(person, date, shift, context) }))
        .sort((a, b) => b.score - a.score || a.person.name.localeCompare(b.person.name));
      const winner = candidates[0];
      if (!winner || winner.score <= context.weights.vacant) {
        result.set(slotKey(date, shift), null);
        continue;
      }
      result.set(slotKey(date, shift), winner.person.id);
      placed.push({
        date,
        shift,
        staffId: winner.person.id,
        status: "assigned",
        source: "generated",
      });
    }
  }
  return result;
}

export function generateRota(input: GenerateInput): GenerateResult {
  if (weekDates(input.weekStart)[0] !== input.weekStart) {
    throw new Error("weekStart must be a Monday");
  }
  const weights = { ...DEFAULT_WEIGHTS, ...input.weights };
  const { saturday, sunday, thursday, nextTuesday } = weekendProtection(input.weekStart);
  const dates = weekDates(input.weekStart);
  const locked = new Map<string, SlotAssignment>();
  for (const slot of input.locked) {
    locked.set(slotKey(slot.date, slot.shift), slot);
  }

  const blocked = blockedFromHistory(input.history, input.weekStart);
  const directory = staffById(input.staff);

  function lockBlocksWeekend(staffId: string): boolean {
    const thursdayBusy = [...locked.values()].some(
      (slot) => slot.date === thursday && slot.staffId === staffId && slot.status !== "vacant",
    );
    const tuesdayBusy = input.nextWeekLocked.some(
      (slot) => slot.date === nextTuesday && slot.staffId === staffId && slot.status !== "vacant",
    );
    return thursdayBusy || tuesdayBusy;
  }

  for (const person of input.staff) {
    if (lockBlocksWeekend(person.id)) {
      const datesBlocked = blocked.get(person.id) ?? new Set<string>();
      datesBlocked.add(saturday);
      datesBlocked.add(sunday);
      blocked.set(person.id, datesBlocked);
    }
  }

  const windowStart = addDays(input.weekStart, -28);
  const context: ScoreContext = {
    weights,
    history: input.history,
    placed: [],
    windowStart,
    weekStart: input.weekStart,
  };

  const saturdaySlots: WeekendSlot[] = autoShifts(saturday).map((shift) => {
    const existing = locked.get(slotKey(saturday, shift));
    return {
      date: saturday,
      shift,
      locked: Boolean(existing),
      staffId: existing?.status === "vacant" ? null : (existing?.staffId ?? null),
    };
  });
  const sundaySlots: WeekendSlot[] = autoShifts(sunday).map((shift) => {
    const existing = locked.get(slotKey(sunday, shift));
    return {
      date: sunday,
      shift,
      locked: Boolean(existing),
      staffId: existing?.status === "vacant" ? null : (existing?.staffId ?? null),
    };
  });

  const weekend =
    solveWeekend(saturdaySlots, sundaySlots, input.staff, input.unavailable, blocked, context)?.assignment ??
    new Map<string, string | null>();

  const weekendWorkers = new Set<string>();
  const saturdayWorkers = new Set<string>();
  const sundayWorkers = new Set<string>();
  for (const slot of saturdaySlots) {
    const id = slot.locked ? slot.staffId : weekend.get(slotKey(slot.date, slot.shift));
    if (id) saturdayWorkers.add(id);
  }
  for (const slot of sundaySlots) {
    const id = slot.locked ? slot.staffId : weekend.get(slotKey(slot.date, slot.shift));
    if (id) sundayWorkers.add(id);
  }
  for (const staffId of saturdayWorkers) {
    if (sundayWorkers.has(staffId)) weekendWorkers.add(staffId);
  }
  for (const staffId of weekendWorkers) {
    const datesBlocked = blocked.get(staffId) ?? new Set<string>();
    datesBlocked.add(thursday);
    blocked.set(staffId, datesBlocked);
  }

  const weekdays = fillWeekdays(
    dates,
    locked,
    weekend,
    input.staff,
    input.unavailable,
    blocked,
    context,
  );

  const assignments: SlotAssignment[] = [];
  for (const date of dates) {
    for (const shift of shiftsForDate(date, { includeSub: true })) {
      const key = slotKey(date, shift);
      const existing = locked.get(key);
      if (existing) {
        assignments.push(existing);
        continue;
      }
      if (shift === "SUB" || shift === "DISCHARGE" || shift === "OUTLIER") {
        assignments.push({ date, shift, staffId: null, status: "vacant", source: "manual" });
        continue;
      }
      const staffId = (isWeekendDate(date) ? weekend.get(key) : weekdays.get(key)) ?? null;
      const person = staffId ? directory.get(staffId) : undefined;
      assignments.push({
        date,
        shift,
        staffId: person ? staffId : null,
        status: person ? "assigned" : "vacant",
        source: "generated",
      });
    }
  }

  const reservedOff = [...weekendWorkers].flatMap((staffId) => [
    { staffId, date: thursday, reason: "Off Thursday before a worked weekend" },
    { staffId, date: nextTuesday, reason: "Off Tuesday after a worked weekend" },
  ]);

  const unfilled = assignments
    .filter((slot) => slot.shift.startsWith("ED_") && slot.staffId === null)
    .map((slot) => ({ date: slot.date, shift: slot.shift }));

  return { assignments, reservedOff, unfilled };
}
