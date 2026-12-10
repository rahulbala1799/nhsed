import { describe, expect, it } from "vitest";
import { addDays, rotaHref, stepAnchor, weeksForSpan } from "@/lib/rota/dates";
import { generateRota } from "@/lib/rota/generate";
import { shiftsForDate } from "@/lib/rota/shifts";
import { simulateWeeks } from "@/lib/rota/simulate";
import type { ShiftFamily, SlotAssignment, StaffMember, Unavailability } from "@/lib/rota/types";
import { offDayReason, validateRota } from "@/lib/rota/validate";
import { vacantShiftsMessage, whatsAppMessage } from "@/lib/rota/whatsapp";
import { nameKey } from "@/lib/names";

function person(
  id: string,
  preferred: ShiftFamily[],
  allowed: ShiftFamily[] = preferred,
): StaffMember {
  return { id, name: id, kind: "substantive", active: true, preferred, allowed };
}

const ward: StaffMember[] = [
  person("am-1", ["AM"]),
  person("am-2", ["AM"]),
  person("am-3", ["AM"]),
  person("pm-1", ["PM"]),
  person("pm-2", ["PM"]),
  person("dc-1", ["DISCHARGE"], ["DISCHARGE", "OUTLIER"]),
  person("dc-2", ["DISCHARGE"]),
  person("out-1", ["OUTLIER"]),
];

function onShift(assignments: SlotAssignment[], date: string, staffId: string) {
  return assignments.some(
    (slot) => slot.date === date && slot.staffId === staffId && slot.status !== "vacant",
  );
}

describe("rota generator", () => {
  it("gives Thursday and the following Tuesday off when both weekend days are worked", () => {
    const first = generateRota({
      weekStart: "2026-12-07",
      staff: ward,
      unavailable: [],
      locked: [],
      history: [],
      nextWeekLocked: [],
    });
    const saturday = "2026-12-12";
    const sunday = "2026-12-13";
    const thursday = "2026-12-10";
    const workers = new Set(
      first.assignments.filter((slot) => slot.date === saturday && slot.staffId).map((slot) => slot.staffId),
    );
    expect(workers.size).toBeGreaterThan(0);
    for (const staffId of workers) {
      expect(onShift(first.assignments, sunday, staffId!)).toBe(true);
      expect(onShift(first.assignments, thursday, staffId!)).toBe(false);
    }
    expect(first.reservedOff.some((off) => off.date === "2026-12-15")).toBe(true);

    const second = generateRota({
      weekStart: "2026-12-14",
      staff: ward,
      unavailable: [],
      locked: [],
      history: first.assignments,
      nextWeekLocked: [],
    });
    for (const staffId of workers) {
      expect(onShift(second.assignments, "2026-12-15", staffId!)).toBe(false);
    }
    const warnings = validateRota({
      weekStart: "2026-12-07",
      assignments: first.assignments,
      staff: ward,
      unavailable: [],
      nextWeek: second.assignments,
    });
    expect(warnings.filter((warning) => warning.code === "weekend_off" || warning.code === "weekend_pair")).toEqual(
      [],
    );
  });

  it("does not treat a single weekend day as triggering the off days", () => {
    const history: SlotAssignment[] = [
      {
        date: "2026-12-05",
        shift: "ED_AM_1",
        staffId: "am-1",
        status: "assigned",
        source: "manual",
      },
    ];
    const week = generateRota({
      weekStart: "2026-12-07",
      staff: ward,
      unavailable: [],
      locked: [],
      history,
      nextWeekLocked: [],
    });
    const tuesdayWorkers = week.assignments.filter(
      (slot) => slot.date === "2026-12-08" && slot.staffId === "am-1",
    );
    expect(tuesdayWorkers.length).toBeGreaterThan(0);
  });

  it("keeps someone off a weekend when they already work the Thursday", () => {
    const locked: SlotAssignment[] = [
      {
        date: "2026-12-10",
        shift: "ED_AM_1",
        staffId: "am-1",
        status: "assigned",
        source: "manual",
      },
    ];
    const week = generateRota({
      weekStart: "2026-12-07",
      staff: ward,
      unavailable: [],
      locked,
      history: [],
      nextWeekLocked: [],
    });
    expect(onShift(week.assignments, "2026-12-12", "am-1")).toBe(false);
    expect(onShift(week.assignments, "2026-12-13", "am-1")).toBe(false);
    expect(onShift(week.assignments, "2026-12-10", "am-1")).toBe(true);
  });

  it("leaves Sub empty and marks weekend AM 2, PM 2, Discharge and Outlier as N/A", () => {
    const week = generateRota({
      weekStart: "2026-12-07",
      staff: ward,
      unavailable: [],
      locked: [],
      history: [],
      nextWeekLocked: [],
    });
    const subs = week.assignments.filter((slot) => slot.shift === "SUB");
    expect(subs).toHaveLength(7);
    expect(subs.every((slot) => slot.staffId === null && slot.source === "manual")).toBe(true);
    expect(shiftsForDate("2026-12-12")).toEqual(["ED_AM_1", "ED_PM_1"]);
    expect(shiftsForDate("2026-12-14")).toEqual([
      "ED_AM_1",
      "ED_AM_2",
      "ED_PM_1",
      "ED_PM_2",
      "DISCHARGE",
      "OUTLIER",
    ]);
    expect(
      week.assignments.some(
        (slot) =>
          slot.date === "2026-12-12" &&
          (slot.shift === "ED_PM_2" || slot.shift === "DISCHARGE" || slot.shift === "OUTLIER"),
      ),
    ).toBe(false);
  });

  it("does not move a person onto a shift family they are not allowed to cover", () => {
    const week = generateRota({
      weekStart: "2026-12-14",
      staff: ward,
      unavailable: [{ staffId: "pm-2", start: "2026-12-15", end: "2026-12-15" }],
      locked: [],
      history: [],
      nextWeekLocked: [],
    });
    const tuesdayPm = week.assignments.filter(
      (slot) => slot.date === "2026-12-15" && (slot.shift === "ED_PM_1" || slot.shift === "ED_PM_2"),
    );
    const filled = tuesdayPm.filter((slot) => slot.staffId);
    expect(filled.map((slot) => slot.staffId)).toEqual(["pm-1"]);
    expect(tuesdayPm.some((slot) => slot.staffId === null)).toBe(true);
    expect(filled.every((slot) => slot.staffId === "pm-1")).toBe(true);
  });

  it("leaves Discharge, Outlier and Sub empty", () => {
    const week = generateRota({
      weekStart: "2026-12-14",
      staff: ward,
      unavailable: [],
      locked: [],
      history: [],
      nextWeekLocked: [],
    });
    const manual = week.assignments.filter((slot) =>
      ["DISCHARGE", "OUTLIER", "SUB"].includes(slot.shift),
    );
    expect(manual.length).toBeGreaterThan(0);
    expect(manual.every((slot) => slot.staffId === null && slot.source === "manual")).toBe(true);
    expect(week.unfilled.every((slot) => slot.shift.startsWith("ED_"))).toBe(true);
  });

  it("keeps someone off a pool they are not in", () => {
    const week = generateRota({
      weekStart: "2026-12-14",
      staff: ward,
      unavailable: [],
      locked: [],
      history: [],
      nextWeekLocked: [],
    });
    const amSlots = week.assignments.filter((slot) => slot.shift.startsWith("ED_AM") && slot.staffId);
    expect(amSlots.every((slot) => String(slot.staffId).startsWith("am-"))).toBe(true);
  });

  it("flags a manual rota that breaks the weekend pair", () => {
    const assignments: SlotAssignment[] = [
      {
        date: "2026-12-12",
        shift: "ED_AM_1",
        staffId: "am-1",
        status: "assigned",
        source: "manual",
      },
    ];
    const warnings = validateRota({
      weekStart: "2026-12-07",
      assignments,
      staff: ward,
      unavailable: [],
      nextWeek: [],
    });
    expect(warnings.some((warning) => warning.code === "weekend_pair")).toBe(true);
  });

  it("keeps weekend violations at zero across a simulated run", () => {
    const report = simulateWeeks({
      startMonday: "2026-12-07",
      weeks: 4,
      staff: ward,
      unavailable: [],
    });
    expect(report.weekendViolations).toBe(0);
    expect(report.preferredMatchPct).toBeGreaterThanOrEqual(95);
  });

  it("does not assign someone on a leave day", () => {
    const away: Unavailability[] = [{ staffId: "am-1", start: "2026-12-14", end: "2026-12-18" }];
    const week = generateRota({
      weekStart: "2026-12-14",
      staff: ward,
      unavailable: away,
      locked: [],
      history: [],
      nextWeekLocked: [],
    });
    for (const date of ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"]) {
      expect(onShift(week.assignments, date, "am-1")).toBe(false);
    }
    expect(addDays("2026-12-14", 4)).toBe("2026-12-18");
  });
});

describe("off days and WhatsApp", () => {
  it("explains a Tuesday off day and still allows the assignment to be saved by the caller", () => {
    const assignments: SlotAssignment[] = [
      { date: "2026-12-12", shift: "ED_AM_1", staffId: "am-1", status: "assigned", source: "manual" },
      { date: "2026-12-13", shift: "ED_AM_1", staffId: "am-1", status: "assigned", source: "manual" },
    ];
    expect(offDayReason("Aiswarya", "2026-12-15", "am-1", assignments)).toBe(
      "Aiswarya should be off on Tuesday 15/12 because they worked Saturday 12/12 and Sunday 13/12.",
    );
    expect(offDayReason("Aiswarya", "2026-12-15", "am-2", assignments)).toBeNull();
  });

  it("copies the weekday rota in the bank message layout", () => {
    const staff = [
      { id: "bank", name: "Aiswarya", kind: "bank" as const, active: true },
      { id: "emil", name: "Emil", kind: "substantive" as const, active: true },
      { id: "lola", name: "Lola", kind: "substantive" as const, active: true },
    ];
    const assignments: SlotAssignment[] = [
      { date: "2026-12-14", shift: "ED_AM_1", staffId: "bank", status: "assigned", source: "manual", starts: "08:30", ends: "22:00" },
      { date: "2026-12-14", shift: "DISCHARGE", staffId: "emil", status: "assigned", source: "manual" },
      { date: "2026-12-14", shift: "OUTLIER", staffId: "lola", status: "assigned", source: "manual" },
      { date: "2026-12-17", shift: "DISCHARGE", staffId: "lola", status: "assigned", source: "manual" },
      { date: "2026-12-19", shift: "DISCHARGE", staffId: "emil", status: "assigned", source: "manual" },
      { date: "2026-12-20", shift: "OUTLIER", staffId: "bank", status: "assigned", source: "manual" },
    ];
    const message = whatsAppMessage({ weekStart: "2026-12-14", assignments, staff, hideVacancies: false });
    expect(message).toContain("Rota 14/12/26 - 18/12/26");
    expect(message).toContain("Monday 14/12\nAM - Aiswarya (8:30–22:00)");
    expect(message).toContain("D/c - Emil");
    expect(message).toContain("Thursday 17/12\nAM - (VACANT), (VACANT)\nPM - (VACANT), (VACANT)\nD/c - Lola");
    expect(message).toContain("(VACANT)");
    expect(message).not.toContain("Saturday");
    const hidden = whatsAppMessage({ weekStart: "2026-12-14", assignments, staff, hideVacancies: true });
    expect(hidden).not.toContain("(VACANT)");
    expect(hidden).toContain("D/c - Lola");
  });

  it("copies only the empty shifts, including weekend ED, so people can pick them up", () => {
    const staff = [
      { id: "bank", name: "Aiswarya", kind: "bank" as const, active: true },
      { id: "emil", name: "Emil", kind: "substantive" as const, active: true },
      { id: "lola", name: "Lola", kind: "substantive" as const, active: true },
    ];
    const assignments: SlotAssignment[] = [
      { date: "2026-12-14", shift: "ED_AM_1", staffId: "bank", status: "assigned", source: "manual" },
      { date: "2026-12-14", shift: "ED_AM_2", staffId: "bank", status: "assigned", source: "manual" },
      { date: "2026-12-14", shift: "ED_PM_1", staffId: "bank", status: "assigned", source: "manual" },
      { date: "2026-12-14", shift: "ED_PM_2", staffId: "bank", status: "assigned", source: "manual" },
      { date: "2026-12-14", shift: "DISCHARGE", staffId: "emil", status: "assigned", source: "manual" },
      { date: "2026-12-15", shift: "ED_PM_2", staffId: "bank", status: "vacant", source: "manual" },
      { date: "2026-12-17", shift: "DISCHARGE", staffId: "lola", status: "assigned", source: "manual" },
      { date: "2026-12-19", shift: "ED_AM_1", staffId: "emil", status: "assigned", source: "manual" },
    ];
    const message = vacantShiftsMessage({ weekStart: "2026-12-14", assignments, staff });
    expect(message).toContain("Vacant shifts 14/12/26 - 20/12/26");
    expect(message).toContain("Monday 14/12\nOut - (VACANT) 8:30–16:30");
    expect(message).not.toContain("Monday 14/12\nAM");
    expect(message).toContain(
      "Tuesday 15/12\nAM - (VACANT), (VACANT) 8:30–16:30\nPM - (VACANT), (VACANT) 14:00–22:00\nD/c - (VACANT) 8:30–16:30\nOut - (VACANT) 8:30–16:30",
    );
    expect(message).toContain("Thursday 17/12\nAM - (VACANT), (VACANT) 8:30–16:30");
    expect(message).not.toContain("D/c - Lola");
    expect(message).not.toContain("Aiswarya");
    expect(message).toContain("Saturday 19/12\nPM - (VACANT) 14:00–22:00");
    expect(message).not.toContain("Saturday 19/12\nAM");
    expect(message).toContain("Sunday 20/12\nAM - (VACANT) 8:30–16:30\nPM - (VACANT) 14:00–22:00");
    expect(message).not.toContain("Discharge");
  });
});

describe("rota span", () => {
  it("lists one, two or three weeks from the Monday on screen", () => {
    expect(weeksForSpan("2026-12-14", "1")).toEqual(["2026-12-14"]);
    expect(weeksForSpan("2026-12-14", "2")).toEqual(["2026-12-14", "2026-12-21"]);
    expect(weeksForSpan("2026-12-14", "3")).toEqual(["2026-12-14", "2026-12-21", "2026-12-28"]);
  });

  it("includes every week that touches the month", () => {
    expect(weeksForSpan("2026-12-14", "month")).toEqual([
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
      "2026-12-21",
      "2026-12-28",
    ]);
    expect(stepAnchor("2026-12-14", "month", 1)).toBe("2027-01-04");
    expect(stepAnchor("2026-12-14", "2", -1)).toBe("2026-11-30");
    expect(rotaHref("2026-12-14", "1")).toBe("/rota/2026-12-14");
    expect(rotaHref("2026-12-14", "month")).toBe("/rota/2026-12-14?span=month");
  });
});

describe("names", () => {
  it("treats the sample typo as Aiswarya", () => {
    expect(nameKey("Aishwarya")).toBe("aiswarya");
    expect(nameKey("  Aiswarya ")).toBe("aiswarya");
  });
});
