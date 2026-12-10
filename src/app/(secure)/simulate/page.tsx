import { Suspense } from "react";
import { DatabaseError } from "@/lib/db/client";
import { listStaff, listUnavailability } from "@/lib/db/queries";
import { formatUk, mondayOnOrBefore } from "@/lib/rota/dates";
import { modelFromSample, readSampleFile } from "@/lib/rota/sample";
import { generateRota } from "@/lib/rota/generate";
import { simulateWeeks } from "@/lib/rota/simulate";
import { validateRota } from "@/lib/rota/validate";
import { connection } from "next/server";

export const instant = false;

export default function SimulatePage() {
  return (
    <Suspense fallback={<p className="text-muted">Running the rules…</p>}>
      <Simulation />
    </Suspense>
  );
}

async function Simulation() {
  await connection();
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const today = `${parts.find((part) => part.type === "year")?.value}-${parts.find((part) => part.type === "month")?.value}-${parts.find((part) => part.type === "day")?.value}`;
  const start = mondayOnOrBefore(today);

  try {
    const [people, sampleFile] = await Promise.all([listStaff(), readSampleFile()]);
    const active = people.filter((person) => person.active);
    const away = active.length
      ? await listUnavailability(start, `${Number(start.slice(0, 4)) + 1}-12-31`)
      : [];
    const report = active.length
      ? simulateWeeks({
          startMonday: start,
          weeks: 4,
          staff: active,
          unavailable: away.map((item) => ({ staffId: item.staffId, start: item.start, end: item.end })),
        })
      : null;

    let replay: { matchPct: number; warnings: number; vacancies: number } | null = null;
    if (sampleFile) {
      const model = modelFromSample(sampleFile);
      const generated = generateRota({
        weekStart: sampleFile.weekStart,
        staff: model.staff,
        unavailable: model.unavailable,
        locked: [],
        history: [],
        nextWeekLocked: [],
      });
      const warnings = validateRota({
        weekStart: sampleFile.weekStart,
        assignments: model.assignments,
        staff: model.staff,
        unavailable: model.unavailable,
        nextWeek: [],
      });
      let compared = 0;
      let matched = 0;
      for (const actual of model.assignments) {
        if (actual.shift === "SUB") continue;
        const produced = generated.assignments.find(
          (slot) => slot.date === actual.date && slot.shift === actual.shift,
        );
        compared += 1;
        if ((produced?.staffId ?? null) === actual.staffId) matched += 1;
      }
      replay = {
        matchPct: compared === 0 ? 0 : Math.round((matched / compared) * 100),
        warnings: warnings.length,
        vacancies: generated.unfilled.length,
      };
    }

    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-semibold">Simulation</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Draft weeks are built from the rules and thrown away. Nothing here is saved. A worked Saturday and Sunday
            blocks the Thursday before and the Tuesday after.
          </p>
        </div>

        {report ? (
          <section className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Stat label="Weekend rule breaks" value={String(report.weekendViolations)} tone="tone-weekend" />
              <Stat label="Vacant slots" value={String(report.vacancies)} tone="tone-vacant" />
              <Stat label="Preferred shift match" value={`${report.preferredMatchPct}%`} tone="tone-published" />
            </div>
            <ul className="text-sm text-muted">
              {report.shiftCounts.map((row) => (
                <li key={row.staffId}>
                  {row.name}: {row.shifts} shifts over 4 weeks
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <p className="text-sm text-muted">Add staff to simulate from the database.</p>
        )}

        {replay && sampleFile ? (
          <section className="rounded-xl border border-line bg-panel p-4">
            <h2 className="font-medium">Replay of {formatUk(sampleFile.weekStart)}</h2>
            <p className="mt-2 text-sm text-muted">
              The 14–18 Dec sample has {replay.warnings} rule warnings. A fresh generation, using the sample absences and
              nobody already on the Thursday, matches {replay.matchPct}% of those slots and leaves {replay.vacancies}{" "}
              vacancies. It is a check of the rules, not a copy of the week.
            </p>
          </section>
        ) : null}
      </div>
    );
  } catch (error) {
    if (error instanceof DatabaseError) return <p className="text-warn">{error.message}</p>;
    throw error;
  }
}

function Stat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <div className={`rounded-xl border border-line px-4 py-3 ${tone}`}>
      <p className="text-xs uppercase tracking-wide opacity-70">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}
