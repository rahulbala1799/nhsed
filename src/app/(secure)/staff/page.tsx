import { Suspense } from "react";
import { createStaffAction, loadDecemberAction, updateStaffAction } from "@/app/actions/staff";
import { PoolChecks } from "@/components/family-checks";
import { DatabaseError } from "@/lib/db/client";
import { listStaff } from "@/lib/db/queries";
import { readDecemberFile } from "@/lib/rota/december";

export const instant = false;

const notices: Record<string, string> = {
  check: "Enter a name. A pool is optional.",
  exists: "That name is already on the staff list.",
  nofile: "The December rota file is not on this computer.",
};

export default function StaffPage({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  return (
    <Suspense fallback={<p className="text-muted">Loading staff…</p>}>
      <StaffView searchParams={searchParams} />
    </Suspense>
  );
}

async function StaffView({ searchParams }: { searchParams: Promise<{ notice?: string }> }) {
  const query = await searchParams;
  try {
    const [people, december] = await Promise.all([listStaff(), readDecemberFile()]);
    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-semibold">Staff</h1>
          <p className="mt-1 text-sm text-muted">
            AM pool and PM pool are the only people the generator places on ED. Discharge, Outlier and Sub are typed in. Anyone can cover any shift by hand.
          </p>
        </div>
        {query.notice && notices[query.notice] ? (
          <p className="rounded-md border border-warn/40 bg-warn/10 px-3 py-2 text-sm text-warn">{notices[query.notice]}</p>
        ) : null}

        <form action={createStaffAction} className="space-y-4 rounded-xl border border-line bg-panel p-4">
          <h2 className="font-medium">Add a name</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="text-sm">
              Name
              <input name="name" required minLength={2} className="mt-1 w-full rounded-md border border-line bg-ink px-3 py-2" />
            </label>
            <label className="text-sm">
              Type
              <select name="kind" className="mt-1 w-full rounded-md border border-line bg-ink px-3 py-2">
                <option value="substantive">Substantive</option>
                <option value="bank">Bank</option>
              </select>
            </label>
          </div>
          <PoolChecks selected={["AM", "PM"]} />
          <label className="block text-sm">
            Notes
            <input name="notes" className="mt-1 w-full rounded-md border border-line bg-ink px-3 py-2" />
          </label>
          <button type="submit" className="btn-primary">Add staff</button>
        </form>

        {december ? (
          <form action={loadDecemberAction} className="rounded-xl border border-line bg-panel p-4">
            <h2 className="font-medium">Load the December rota</h2>
            <p className="mt-2 text-sm text-muted">
              Replaces the current staff list and rota. 14–18 December comes from the WhatsApp message. The other December days come from the Excel file. Weekend days that only say Weekend are left for you to place.
            </p>
            <button type="submit" className="btn-ghost mt-3">Replace with December</button>
          </form>
        ) : null}

        <ul className="space-y-3">
          {people.length === 0 ? <li className="text-sm text-muted">No staff yet.</li> : null}
          {people.map((person) => (
            <li key={person.id} className="rounded-xl border border-line bg-panel p-4">
              <details>
                <summary className="flex cursor-pointer flex-wrap items-center gap-2">
                  <span className="font-medium">{person.name}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs ${person.kind === "bank" ? "tone-bank" : "tone-substantive"}`}>
                    {person.kind}
                  </span>
                  {person.active ? null : <span className="tone-na rounded-full px-2 py-0.5 text-xs">inactive</span>}
                  {person.preferred.filter((pool) => pool === "AM" || pool === "PM").map((pool) => (
                    <span key={pool} className={`rounded-full px-2 py-0.5 text-xs ${pool === "AM" ? "tone-am" : "tone-pm"}`}>
                      {pool} pool
                    </span>
                  ))}
                </summary>
                <form action={updateStaffAction} className="mt-4 space-y-3">
                  <input type="hidden" name="id" value={person.id} />
                  <input type="hidden" name="active" value={person.active ? "true" : "false"} />
                  <div className="grid gap-4 md:grid-cols-2">
                    <label className="text-sm">
                      Name
                      <input name="name" defaultValue={person.name} className="mt-1 w-full rounded-md border border-line bg-ink px-3 py-2" />
                    </label>
                    <label className="text-sm">
                      Type
                      <select name="kind" defaultValue={person.kind} className="mt-1 w-full rounded-md border border-line bg-ink px-3 py-2">
                        <option value="substantive">Substantive</option>
                        <option value="bank">Bank</option>
                      </select>
                    </label>
                  </div>
                  <PoolChecks selected={person.preferred} />
                  <label className="block text-sm">
                    Notes
                    <input name="notes" defaultValue={person.notes ?? ""} className="mt-1 w-full rounded-md border border-line bg-ink px-3 py-2" />
                  </label>
                  <div className="flex gap-2">
                    <button type="submit" className="btn-primary">Save</button>
                  </div>
                </form>
                <form action={updateStaffAction} className="mt-2">
                  <input type="hidden" name="id" value={person.id} />
                  <input type="hidden" name="name" value={person.name} />
                  <input type="hidden" name="kind" value={person.kind} />
                  <input type="hidden" name="notes" value={person.notes ?? ""} />
                  <input type="hidden" name="active" value={person.active ? "false" : "true"} />
                  {person.preferred
                    .filter((pool) => pool === "AM" || pool === "PM")
                    .map((pool) => (
                      <input key={pool} type="hidden" name="pool" value={pool} />
                    ))}
                  <button type="submit" className="btn-ghost">
                    {person.active ? "Deactivate" : "Activate"}
                  </button>
                </form>
              </details>
            </li>
          ))}
        </ul>
      </div>
    );
  } catch (error) {
    if (error instanceof DatabaseError) return <p className="text-warn">{error.message}</p>;
    throw error;
  }
}
