"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { mondayOnOrBefore, rotaHref, stepAnchor, type RotaSpan } from "@/lib/rota/dates";

const spans: { id: RotaSpan; label: string }[] = [
  { id: "1", label: "1 week" },
  { id: "2", label: "2 weeks" },
  { id: "3", label: "3 weeks" },
  { id: "month", label: "Month" },
];

export function WeekPicker({ weekStart, span }: { weekStart: string; span: RotaSpan }) {
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <nav aria-label="How much of the rota to show" className="flex flex-wrap gap-1">
        {spans.map((option) => (
          <Link
            key={option.id}
            href={rotaHref(weekStart, option.id)}
            aria-current={span === option.id ? "page" : undefined}
            className={`rounded-md border px-2 py-1 text-sm ${
              span === option.id ? "border-nhs bg-nhs/15 text-copy" : "border-line bg-panel text-muted hover:text-copy"
            }`}
          >
            {option.label}
          </Link>
        ))}
      </nav>
      <button
        type="button"
        className="rounded-md border border-line bg-panel px-2 py-1 text-sm text-muted hover:text-copy"
        onClick={() => router.push(rotaHref(stepAnchor(weekStart, span, -1), span))}
      >
        Previous
      </button>
      <label className="text-sm text-muted">
        Week of
        <input
          type="date"
          key={weekStart}
          defaultValue={weekStart}
          className="ml-2 rounded-md border border-line bg-ink px-2 py-1"
          onChange={(event) => {
            if (!event.target.value) return;
            router.push(rotaHref(mondayOnOrBefore(event.target.value), span));
          }}
        />
      </label>
      <button
        type="button"
        className="rounded-md border border-line bg-panel px-2 py-1 text-sm text-muted hover:text-copy"
        onClick={() => router.push(rotaHref(stepAnchor(weekStart, span, 1), span))}
      >
        Next
      </button>
    </div>
  );
}
