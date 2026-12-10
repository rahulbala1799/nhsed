import "server-only";

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { formatUk, isWeekendDate, weekDates, weekdayName } from "@/lib/rota/dates";
import { displaySpan, SHIFT_DEFINITIONS, STAFFING_REQUIREMENTS, shiftsForDate } from "@/lib/rota/shifts";
import type { ShiftCode, SlotAssignment } from "@/lib/rota/types";

export async function buildRotaPdf(input: {
  weekStart: string;
  assignments: SlotAssignment[];
  names: Map<string, string>;
}): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  const page = document.addPage([841.89, 595.28]);
  const font = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const ink = rgb(0.17, 0.16, 0.15);
  const muted = rgb(0.43, 0.39, 0.36);
  const line = rgb(0.9, 0.87, 0.83);
  const paper = rgb(1, 0.99, 0.98);
  const weekend = rgb(0.94, 0.91, 1);
  const fills: Record<string, ReturnType<typeof rgb>> = {
    AM: rgb(0.85, 0.93, 1),
    PM: rgb(0.9, 0.87, 1),
    DISCHARGE: rgb(0.84, 0.95, 0.91),
    OUTLIER: rgb(1, 0.89, 0.8),
    SUB: rgb(0.98, 0.84, 0.92),
    vacant: rgb(1, 0.96, 0.8),
    na: rgb(0.93, 0.91, 0.89),
    sick: rgb(1, 0.84, 0.84),
    leave: rgb(1, 0.91, 0.72),
  };
  const dates = weekDates(input.weekStart);
  const lookup = new Map(input.assignments.map((slot) => [`${slot.date}|${slot.shift}`, slot]));

  page.drawText("Weekly Staff Rota", { x: 32, y: 560, size: 18, font: bold, color: ink });
  page.drawText(`${formatUk(dates[0])} – ${formatUk(dates[6])}`, {
    x: 32,
    y: 540,
    size: 11,
    font,
    color: muted,
  });

  const left = 32;
  const top = 516;
  const labelWidth = 110;
  const dayWidth = 94;
  const rowHeight = 52;
  const columns = 1 + dates.length;

  const cellLines = (date: string, shift: ShiftCode): { name: string; time: string } => {
    if (shift !== "SUB" && !shiftsForDate(date).includes(shift)) return { name: "N/A", time: "" };
    const slot = lookup.get(`${date}|${shift}`);
    if (!slot?.staffId) return { name: "Vacant", time: "" };
    const person = input.names.get(slot.staffId) ?? "Unnamed";
    const name = slot.status === "sick" ? `${person} (sick)` : slot.status === "leave" ? `${person} (leave)` : person;
    return { name, time: displaySpan(shift, slot.starts, slot.ends) ?? "" };
  };

  for (let column = 0; column < columns; column += 1) {
    const x = left + (column === 0 ? 0 : labelWidth + (column - 1) * dayWidth);
    const width = column === 0 ? labelWidth : dayWidth;
    const date = column === 0 ? "" : dates[column - 1];
    page.drawRectangle({
      x,
      y: top - rowHeight,
      width,
      height: rowHeight,
      color: date && isWeekendDate(date) ? weekend : paper,
      borderColor: line,
      borderWidth: 0.6,
    });
    if (column === 0) {
      page.drawText("Shift", { x: x + 8, y: top - 28, size: 9, font: bold, color: ink });
    } else {
      const headerDate = dates[column - 1];
      page.drawText(weekdayName(headerDate), { x: x + 8, y: top - 20, size: 9, font: bold, color: ink });
      page.drawText(formatUk(headerDate), { x: x + 8, y: top - 34, size: 8, font, color: muted });
    }
  }

  SHIFT_DEFINITIONS.forEach((shift, row) => {
    const y = top - rowHeight * (row + 2);
    for (let column = 0; column < columns; column += 1) {
      const x = left + (column === 0 ? 0 : labelWidth + (column - 1) * dayWidth);
      const width = column === 0 ? labelWidth : dayWidth;
      const text = column === 0 ? null : cellLines(dates[column - 1], shift.code);
      const fill =
        column === 0
          ? fills[shift.family]
          : text?.name === "N/A"
            ? fills.na
            : text?.name === "Vacant"
              ? fills.vacant
              : text?.name.endsWith("(sick)")
                ? fills.sick
                : text?.name.endsWith("(leave)")
                  ? fills.leave
                  : fills[shift.family];
      page.drawRectangle({ x, y, width, height: rowHeight, color: fill, borderColor: line, borderWidth: 0.6 });
      if (column === 0) {
        page.drawText(shift.label, { x: x + 8, y: y + 22, size: 9, font: bold, color: ink });
      } else if (text) {
        const quiet = text.name === "N/A" || text.name === "Vacant";
        page.drawText(text.name, { x: x + 6, y: y + 28, size: 8, font, color: quiet ? muted : ink });
        if (text.time) {
          page.drawText(text.time, { x: x + 6, y: y + 14, size: 7, font, color: muted });
        }
      }
    }
  });

  let y = top - rowHeight * (SHIFT_DEFINITIONS.length + 2) - 18;
  page.drawText("Staffing requirements", { x: left, y, size: 11, font: bold, color: ink });
  for (const requirement of STAFFING_REQUIREMENTS) {
    y -= 14;
    page.drawText(`•  ${requirement}`, { x: left, y, size: 9, font, color: ink });
  }

  page.drawText("For staff use. Generated from the rota record.", {
    x: left,
    y: 24,
    size: 8,
    font,
    color: muted,
  });

  return document.save();
}
