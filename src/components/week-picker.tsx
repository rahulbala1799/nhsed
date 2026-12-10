"use client";

import { useRouter } from "next/navigation";
import { addDays, mondayOnOrBefore } from "@/lib/rota/dates";

export function WeekPicker({ weekStart }: { weekStart: string }) {
  const router = useRouter();
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className="rounded-md border border-line px-2 py-1 text-sm text-muted hover:text-white"
        onClick={() => router.push(`/rota/${addDays(weekStart, -7)}`)}
      >
        Previous
      </button>
      <label className="text-sm text-muted">
        Week of
        <input
          type="date"
          defaultValue={weekStart}
          className="ml-2 rounded-md border border-line bg-ink px-2 py-1 text-white"
          onChange={(event) => {
            if (!event.target.value) return;
            router.push(`/rota/${mondayOnOrBefore(event.target.value)}`);
          }}
        />
      </label>
      <button
        type="button"
        className="rounded-md border border-line px-2 py-1 text-sm text-muted hover:text-white"
        onClick={() => router.push(`/rota/${addDays(weekStart, 7)}`)}
      >
        Next
      </button>
    </div>
  );
}
