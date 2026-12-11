import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { addLeaveAction, removeLeaveAction } from "@/app/actions/staff";
import { generateWeek, setStatus } from "@/app/actions/rota";
import { ClearWeekButton } from "@/components/clear-week";
import { RotaGrid } from "@/components/rota-grid";
import { WeekPicker } from "@/components/week-picker";
import { DatabaseError } from "@/lib/db/client";
import { getWeek, listStaff, listUnavailability } from "@/lib/db/queries";
import { nameKey } from "@/lib/names";
import {
  addDays,
  formatUk,
  isMonday,
  monthBounds,
  parseSpan,
  rotaHref,
  type RotaSpan,
  weekDates,
  weekdayName,
  weekendProtection,
  weeksForSpan,
} from "@/lib/rota/dates";
import { holdsForWeek, readDecemberFile } from "@/lib/rota/december";
import { slotExists, STAFFING_REQUIREMENTS } from "@/lib/rota/shifts";
import { validateRota } from "@/lib/rota/validate";

export const instant = false;

const notices: Record<string, string> = {
  published: "Unpublish the week before generating it again. Manual edits are still saved.",
  check: "Check the dates and try again.",
  cleared: "This week has been cleared. Fill the shifts in, or generate the week again.",
};

export default function WeekPage({
  params,
  searchParams,
}: {
  params: Promise<{ week: string }>;
  searchParams: Promise<{ notice?: string; span?: string }>;
}) {
  return (
    <Suspense fallback={<p className="text-muted">Loading rota…</p>}>
      <WeekView params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function WeekView({
  params,
  searchParams,
}: {
  params: Promise<{ week: string }>;
  searchParams: Promise<{ notice?: string; span?: string }>;
}) {
  const { week } = await params;
  const query = await searchParams;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(week) || !isMonday(week)) notFound();
  const span = parseSpan(query.span);

  try {
    const starts = weeksForSpan(week, span);
    const rangeStart = starts[0];
    const rangeEnd = addDays(starts[starts.length - 1], 6);
    const fetchedStarts = [addDays(rangeStart, -7), ...starts, addDays(starts[starts.length - 1], 7)];
    const [people, away, december, ...records] = await Promise.all([
      listStaff(),
      listUnavailability(rangeStart, rangeEnd),
      readDecemberFile(),
      ...fetchedStarts.map((start) => getWeek(start)),
    ]);
    const byStart = new Map(fetchedStarts.map((start, index) => [start, records[index]]));
    const assignments = starts.flatMap((start) => byStart.get(start)?.assignments ?? []);
    const nearby = fetchedStarts.flatMap((start) => byStart.get(start)?.assignments ?? []);
    const unavailable = away.map((item) => ({
      staffId: item.staffId,
      start: item.start,
      end: item.end,
    }));
    const warnings = starts.flatMap((start) =>
      validateRota({
        weekStart: start,
        assignments: byStart.get(start)?.assignments ?? [],
        staff: people,
        unavailable,
        nextWeek: byStart.get(addDays(start, 7))?.assignments ?? [],
      }),
    );
    const names = new Map(people.map((person) => [person.id, person.name]));
    const weekendNotes = starts.flatMap((start) => {
      const weekAssignments = byStart.get(start)?.assignments ?? [];
      const protection = weekendProtection(start);
      const workers = weekAssignments.filter(
        (slot) =>
          slot.date === protection.saturday &&
          slot.staffId &&
          slot.status !== "vacant" &&
          slotExists(slot.date, slot.shift) &&
          weekAssignments.some(
            (other) =>
              other.date === protection.sunday &&
              other.staffId === slot.staffId &&
              other.status !== "vacant" &&
              slotExists(other.date, other.shift),
          ),
      );
      if (workers.length === 0) return [];
      return [
        {
          start,
          thursday: protection.thursday,
          tuesday: protection.nextTuesday,
          names: Array.from(new Set(workers.map((slot) => names.get(slot.staffId!) ?? "Staff"))).join(", "),
        },
      ];
    });
    const anchor = byStart.get(week);
    const firstDate = weekDates(starts[0])[0];
    const lastDate = weekDates(starts[starts.length - 1])[6];
    const rangeLabel =
      span === "month"
        ? `${monthBounds(week).label} · ${formatUk(firstDate)} – ${formatUk(lastDate)}`
        : `${formatUk(firstDate)} – ${formatUk(lastDate)}`;

    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Staff rota</h1>
            <p className="text-sm text-muted">
              {rangeLabel}
              {span === "1" ? ` · ${anchor?.status ?? "not started"}` : ""}
            </p>
          </div>
          <WeekPicker weekStart={week} span={span} />
        </div>

        {query.notice && notices[query.notice] ? (
          <p className="rounded-md border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">{notices[query.notice]}</p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <form action={generateWeek}>
            <input type="hidden" name="weekStart" value={week} />
            <SpanField span={span} />
            <button type="submit" className="btn-primary" disabled={anchor?.status === "published"}>
              {span === "1"
                ? anchor
                  ? "Generate again"
                  : "Prep and generate"
                : anchor
                  ? `Generate again · ${formatUk(week)}`
                  : `Prep and generate · ${formatUk(week)}`}
            </button>
          </form>
          {anchor?.status === "published" ? (
            <form action={setStatus}>
              <input type="hidden" name="weekStart" value={week} />
              <input type="hidden" name="status" value="draft" />
              <SpanField span={span} />
              <button type="submit" className="btn-ghost">
                {span === "1" ? "Unpublish" : `Unpublish · ${formatUk(week)}`}
              </button>
            </form>
          ) : (
            <form action={setStatus}>
              <input type="hidden" name="weekStart" value={week} />
              <input type="hidden" name="status" value="published" />
              <SpanField span={span} />
              <button type="submit" className="btn-ghost">
                {span === "1" ? "Publish" : `Publish · ${formatUk(week)}`}
              </button>
            </form>
          )}
          {span === "1" ? (
            <Link href={`/api/rota/${week}/pdf`} className="btn-ghost">
              Download PDF
            </Link>
          ) : null}
          {anchor ? (
            <ClearWeekButton
              weekStart={week}
              span={span}
              label={span === "1" ? "Clear week" : `Clear week · ${formatUk(week)}`}
              range={`${formatUk(weekDates(week)[0])} – ${formatUk(weekDates(week)[6])}`}
            />
          ) : null}
        </div>

        {warnings.length > 0 ? (
          <ul className="space-y-1 rounded-md border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">
            {warnings.map((warning, index) => (
              <li key={`${warning.code}-${warning.staffId}-${warning.date}-${index}`}>{warning.message}</li>
            ))}
          </ul>
        ) : null}

        {weekendNotes.map((note) => (
          <p key={note.start} className="tone-weekend rounded-xl px-3 py-2 text-sm">
            Off Thursday {formatUk(note.thursday)} and Tuesday {formatUk(note.tuesday)}: {note.names}
          </p>
        ))}

        <RotaGrid
          weeks={starts.map((start) => ({
            start,
            status: byStart.get(start)?.status ?? null,
          }))}
          assignments={assignments}
          nearby={nearby}
          staff={people.map((person) => ({
            id: person.id,
            name: person.name,
            active: person.active,
            kind: person.kind,
          }))}
        />

        {december ? (
          <WeekendHolds
            holds={holdsForWeek(
              december,
              starts.flatMap((start) => weekDates(start)),
              placedNames(assignments, people),
            )}
          />
        ) : null}

        <section className="grid gap-6 md:grid-cols-2">
          <form action={addLeaveAction} className="space-y-3 rounded-xl border border-line bg-panel p-4">
            <h2 className="font-medium">Leave and unavailability</h2>
            <input type="hidden" name="weekStart" value={week} />
            <SpanField span={span} />
            <label className="block text-sm">
              Staff
              <select name="staffId" required className="mt-1 w-full rounded-md border border-line bg-ink px-3 py-2">
                {people.filter((person) => person.active).map((person) => (
                  <option key={person.id} value={person.id}>{person.name}</option>
                ))}
              </select>
            </label>
            <div className="flex gap-3">
              <label className="text-sm">
                From
                <input type="date" name="start" required className="mt-1 block rounded-md border border-line bg-ink px-2 py-1" />
              </label>
              <label className="text-sm">
                To
                <input type="date" name="end" required className="mt-1 block rounded-md border border-line bg-ink px-2 py-1" />
              </label>
            </div>
            <label className="block text-sm">
              Reason
              <select name="reason" className="mt-1 w-full rounded-md border border-line bg-ink px-3 py-2">
                <option value="leave">Leave</option>
                <option value="sick">Sick</option>
                <option value="request">Requested off</option>
              </select>
            </label>
            <button type="submit" className="btn-ghost">Add</button>
          </form>
          <div className="rounded-xl border border-line bg-panel p-4">
            <h2 className="font-medium">{span === "1" ? "This week and the following Tuesday" : "Marked unavailable"}</h2>
            <ul className="mt-3 space-y-2 text-sm">
              {away.length === 0 ? <li className="text-muted">Nobody is marked unavailable.</li> : null}
              {away.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3">
                  <span>
                    {names.get(item.staffId) ?? "Staff"}{" "}
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs ${
                        item.reason === "sick" ? "tone-sick" : item.reason === "leave" ? "tone-leave" : "tone-request"
                      }`}
                    >
                      {item.reason}
                    </span>{" "}
                    · {formatUk(item.start)}
                    {item.end === item.start ? "" : `–${formatUk(item.end)}`}
                  </span>
                  <form action={removeLeaveAction}>
                    <input type="hidden" name="id" value={item.id} />
                    <input type="hidden" name="weekStart" value={week} />
                    <SpanField span={span} />
                    <button type="submit" className="text-muted hover:text-copy">Remove</button>
                  </form>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section>
          <h2 className="font-medium">Staffing requirements</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
            {STAFFING_REQUIREMENTS.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      </div>
    );
  } catch (error) {
    if (error instanceof DatabaseError) {
      return <p className="text-warn">{error.message}</p>;
    }
    throw error;
  }
}

function SpanField({ span }: { span: RotaSpan }) {
  return <input type="hidden" name="span" value={span} />;
}

function placedNames(
  assignments: { date: string; staffId: string | null; status: string }[],
  people: { id: string; name: string }[],
) {
  const directory = new Map(people.map((person) => [person.id, nameKey(person.name)]));
  const byDate = new Map<string, Set<string>>();
  for (const slot of assignments) {
    if (!slot.staffId || slot.status === "vacant") continue;
    const key = directory.get(slot.staffId);
    if (!key) continue;
    const set = byDate.get(slot.date) ?? new Set<string>();
    set.add(key);
    byDate.set(slot.date, set);
  }
  return byDate;
}

function WeekendHolds({ holds }: { holds: { date: string; names: string[] }[] }) {
  if (holds.length === 0) return null;
  return (
    <section className="rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-warn">
      <h2 className="font-medium">Weekend cover, shift not chosen</h2>
      <ul className="mt-2 space-y-1">
        {holds.map((hold) => (
          <li key={hold.date}>
            {weekdayName(hold.date)} {formatUk(hold.date)}: {hold.names.join(", ")}
          </li>
        ))}
      </ul>
    </section>
  );
}
