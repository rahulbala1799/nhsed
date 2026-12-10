"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { assignSlot } from "@/app/actions/rota";
import { nameKey } from "@/lib/names";
import { formatUk, isWeekendDate, mondayOnOrBefore, weekDates, weekdayName } from "@/lib/rota/dates";
import { defaultSpan, displaySpan, SHIFT_DEFINITIONS, shiftsForDate } from "@/lib/rota/shifts";
import { offDayReason } from "@/lib/rota/validate";
import { vacantShiftsMessage, whatsAppMessage } from "@/lib/rota/whatsapp";
import type { ShiftCode, SlotAssignment, StaffKind } from "@/lib/rota/types";

const legend = [
  ["tone-am", "ED AM"],
  ["tone-pm", "ED PM"],
  ["tone-discharge", "Discharge"],
  ["tone-outlier", "Outlier"],
  ["tone-sub", "Sub"],
  ["tone-vacant", "Vacant"],
  ["tone-na", "N/A"],
  ["tone-sick", "Sick"],
  ["tone-leave", "Leave"],
  ["tone-weekend", "Weekend"],
] as const;

function shiftTone(code: ShiftCode): string {
  if (code.startsWith("ED_AM")) return "tone-am";
  if (code.startsWith("ED_PM")) return "tone-pm";
  if (code === "DISCHARGE") return "tone-discharge";
  if (code === "OUTLIER") return "tone-outlier";
  return "tone-sub";
}

function statusTone(status: string | null): string {
  if (status === "published") return "tone-published";
  if (status === "draft") return "tone-draft";
  return "tone-na";
}

interface StaffOption {
  id: string;
  name: string;
  active: boolean;
  kind: StaffKind;
}

export function RotaGrid({
  weeks,
  assignments,
  nearby,
  staff,
}: {
  weeks: { start: string; status: string | null }[];
  assignments: SlotAssignment[];
  nearby: SlotAssignment[];
  staff: StaffOption[];
}) {
  const lookup = new Map(assignments.map((slot) => [`${slot.date}|${slot.shift}`, slot]));
  const [open, setOpen] = useState<{ date: string; shift: ShiftCode } | null>(null);
  const [name, setName] = useState("");
  const [starts, setStarts] = useState("");
  const [ends, setEnds] = useState("");
  const [kind, setKind] = useState<StaffKind>("bank");
  const [needsCreate, setNeedsCreate] = useState(false);
  const [error, setError] = useState("");
  const [hideVacancies, setHideVacancies] = useState(false);
  const [copied, setCopied] = useState<"rota" | "vacant" | null>(null);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();

  function current(date: string, shift: ShiftCode): SlotAssignment | undefined {
    return lookup.get(`${date}|${shift}`);
  }

  function openCell(date: string, shift: ShiftCode) {
    const slot = current(date, shift);
    const existing = staff.find((person) => person.id === slot?.staffId);
    const usual = defaultSpan(shift);
    setOpen({ date, shift });
    setName(existing?.name ?? "");
    setStarts(slot?.starts || usual?.starts || "");
    setEnds(slot?.ends || usual?.ends || "");
    setKind("bank");
    setNeedsCreate(false);
    setError("");
  }

  function matchedPerson(): StaffOption | undefined {
    const key = nameKey(name);
    return staff.find((person) => nameKey(person.name) === key);
  }

  function warning(): string | null {
    if (!open || !name.trim()) return null;
    const person = matchedPerson();
    if (!person) return null;
    return offDayReason(person.name, open.date, person.id, nearby);
  }

  function save(status: "assigned" | "vacant" | "sick" | "leave", createIfMissing = false) {
    if (!open) return;
    startTransition(async () => {
      const result = await assignSlot({
        weekStart: mondayOnOrBefore(open.date),
        date: open.date,
        shift: open.shift,
        name: status === "vacant" ? "" : name,
        status,
        kind,
        createIfMissing,
        starts: status === "vacant" ? "" : starts,
        ends: status === "vacant" ? "" : ends,
      });
      if (result.ok) {
        setOpen(null);
        return;
      }
      if ("needsCreate" in result && result.needsCreate) {
        setNeedsCreate(true);
        setName(result.name);
        setError("");
        return;
      }
      setError("error" in result ? result.error : "That shift could not be saved.");
    });
  }

  async function copyMessage(kind: "rota" | "vacant") {
    const text = weeks
      .map((week) =>
        kind === "vacant"
          ? vacantShiftsMessage({ weekStart: week.start, assignments, staff })
          : whatsAppMessage({ weekStart: week.start, assignments, staff, hideVacancies }),
      )
      .join("\n\n");
    setMessage(text);
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
    } catch {
      setCopied(null);
    }
  }

  const clash = warning();
  const columns = weeks.flatMap((week, weekIndex) =>
    weekDates(week.start).map((date, dayIndex) => ({
      date,
      firstOfWeek: weekIndex > 0 && dayIndex === 0,
    })),
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn-ghost" onClick={() => setHideVacancies((value) => !value)}>
          {hideVacancies ? "Show vacancies" : "Hide vacancies"}
        </button>
        <button type="button" className="btn-ghost" onClick={() => void copyMessage("rota")}>
          {copied === "rota" ? "Copied" : "Copy WhatsApp"}
        </button>
        <button type="button" className="btn-ghost" onClick={() => void copyMessage("vacant")}>
          {copied === "vacant" ? "Copied" : "Copy vacant shifts"}
        </button>
      </div>
      <ul className="flex flex-wrap gap-2 text-xs" aria-label="Colour key">
        {legend.map(([tone, label]) => (
          <li key={label} className={`rounded-full px-2.5 py-1 ${tone}`}>
            {label}
          </li>
        ))}
      </ul>
      {message ? (
        <textarea
          readOnly
          value={message}
          aria-label="WhatsApp message"
          className="h-48 w-full rounded-xl border border-line bg-ink p-3 font-mono text-sm"
          onFocus={(event) => event.currentTarget.select()}
        />
      ) : null}
      <div className="overflow-x-auto rounded-xl border border-line bg-panel">
        <table
          className="w-full border-collapse text-sm"
          style={{ minWidth: `${160 + columns.length * 112}px` }}
        >
          <thead>
            {weeks.length > 1 ? (
              <tr className="border-b border-line text-left">
                <th className="sticky left-0 z-20 bg-ink" />
                {weeks.map((week, index) => {
                  const dates = weekDates(week.start);
                  return (
                    <th
                      key={week.start}
                      colSpan={7}
                      className={`px-3 py-2 font-medium ${index > 0 ? "border-l border-line" : ""}`}
                    >
                      <span className="flex items-center justify-between gap-3">
                        <span>
                          {formatUk(dates[0])} – {formatUk(dates[6])}
                          <span className={`ml-2 rounded-full px-2 py-0.5 text-xs font-normal ${statusTone(week.status)}`}>
                            {week.status ?? "not started"}
                          </span>
                        </span>
                        <Link href={`/api/rota/${week.start}/pdf`} className="text-sm font-normal text-nhs hover:underline">
                          PDF
                        </Link>
                      </span>
                    </th>
                  );
                })}
              </tr>
            ) : null}
            <tr className="border-b border-line text-left">
              <th className="sticky left-0 z-20 w-40 bg-ink px-3 py-3 font-medium text-muted">Shift</th>
              {columns.map((column) => (
                <th
                  key={column.date}
                  className={`min-w-28 px-3 py-3 font-medium ${isWeekendDate(column.date) ? "tone-weekend" : "bg-ink"} ${column.firstOfWeek ? "border-l border-line" : ""}`}
                >
                  <span className="block">{weekdayName(column.date)}</span>
                  <span className="block text-xs font-normal opacity-70">{formatUk(column.date)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {SHIFT_DEFINITIONS.map((shift) => (
              <tr key={shift.code} className="border-b border-line last:border-b-0">
                <th className={`sticky left-0 z-10 px-3 py-3 text-left font-medium ${shiftTone(shift.code)}`}>
                  {shift.label}
                </th>
                {columns.map((column) => {
                  const exists = shift.code === "SUB" || shiftsForDate(column.date).includes(shift.code);
                  const weekend = isWeekendDate(column.date) ? "is-weekend" : "";
                  const edge = column.firstOfWeek ? "border-l border-line" : "";
                  if (!exists) {
                    return (
                      <td key={column.date} className={`tone-na px-3 py-3 ${weekend} ${edge}`}>
                        N/A
                      </td>
                    );
                  }
                  const slot = current(column.date, shift.code);
                  const person = staff.find((item) => item.id === slot?.staffId);
                  const time = person ? displaySpan(shift.code, slot?.starts, slot?.ends) : null;
                  const tone = !person
                    ? "tone-vacant"
                    : slot?.status === "sick"
                      ? "tone-sick"
                      : slot?.status === "leave"
                        ? "tone-leave"
                        : shiftTone(shift.code);
                  const label = !person
                    ? hideVacancies
                      ? ""
                      : "Vacant"
                    : slot?.status === "sick"
                      ? `${person.name} · sick`
                      : slot?.status === "leave"
                        ? `${person.name} · leave`
                        : person.name;
                  return (
                    <td key={column.date} className={`px-2 py-2 ${tone} ${weekend} ${edge}`}>
                      <button
                        type="button"
                        onClick={() => openCell(column.date, shift.code)}
                        className="w-full rounded-md px-2 py-2 text-left hover:brightness-95"
                        aria-label={person ? `${person.name} ${time ?? ""}` : `Vacant ${shift.label}`}
                      >
                        <span className="block min-h-5">{label}</span>
                        {time ? <span className="mt-0.5 block text-xs font-normal opacity-70">{time}</span> : null}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open ? (
          <div className="rounded-xl border border-line bg-panel p-4" role="dialog" aria-label="Edit shift">
            <p className="text-sm text-muted">
              {weekdayName(open.date)} {formatUk(open.date)} · {SHIFT_DEFINITIONS.find((shift) => shift.code === open.shift)?.label}
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <label className="text-sm">
                Name
                <input
                  value={name}
                  list="staff-names"
                  onChange={(event) => {
                    setName(event.target.value);
                    setNeedsCreate(false);
                  }}
                  className="mt-1 block rounded-md border border-line bg-ink px-3 py-2"
                  autoFocus
                />
              </label>
              <datalist id="staff-names">
                {staff
                  .filter((person) => person.active)
                  .map((person) => (
                    <option key={person.id} value={person.name} />
                  ))}
              </datalist>
              {open.shift !== "SUB" ? (
                <>
                  <label className="text-sm">
                    From
                    <input
                      type="time"
                      value={starts}
                      onChange={(event) => setStarts(event.target.value)}
                      className="mt-1 block rounded-md border border-line bg-ink px-3 py-2"
                    />
                  </label>
                  <label className="text-sm">
                    To
                    <input
                      type="time"
                      value={ends}
                      onChange={(event) => setEnds(event.target.value)}
                      className="mt-1 block rounded-md border border-line bg-ink px-3 py-2"
                    />
                  </label>
                </>
              ) : null}
              <button type="button" className="btn-primary" disabled={pending} onClick={() => save("assigned", needsCreate)}>
                {needsCreate ? "Add and assign" : clash ? "Assign anyway" : "Save"}
              </button>
              <button type="button" className="btn-ghost" disabled={pending} onClick={() => save("vacant")}>
                Leave vacant
              </button>
              <button type="button" className="btn-ghost" disabled={pending || !name} onClick={() => save("sick", needsCreate)}>
                Mark sick
              </button>
              <button type="button" className="btn-ghost" disabled={pending || !name} onClick={() => save("leave", needsCreate)}>
                Mark leave
              </button>
              <button type="button" className="btn-ghost" onClick={() => setOpen(null)}>
                Close
              </button>
            </div>
            {clash ? <p className="mt-3 text-sm text-warn">{clash}</p> : null}
            {needsCreate ? (
              <fieldset className="mt-3 text-sm">
                <legend className="text-muted">{name} is not in the staff database. Add them as</legend>
                <label className="mr-4 mt-2 inline-flex items-center gap-2">
                  <input type="radio" name="kind" checked={kind === "bank"} onChange={() => setKind("bank")} />
                  Bank
                </label>
                <label className="inline-flex items-center gap-2">
                  <input type="radio" name="kind" checked={kind === "substantive"} onChange={() => setKind("substantive")} />
                  Substantive
                </label>
              </fieldset>
            ) : null}
            {error ? <p className="mt-2 text-sm text-bad">{error}</p> : null}
          </div>
      ) : null}
    </div>
  );
}
