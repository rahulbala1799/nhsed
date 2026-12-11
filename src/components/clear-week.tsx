"use client";

import { useEffect, useRef, useState } from "react";
import { clearWeekAction } from "@/app/actions/rota";
import type { RotaSpan } from "@/lib/rota/dates";

export function ClearWeekButton({
  weekStart,
  span,
  label,
  range,
}: {
  weekStart: string;
  span: RotaSpan;
  label: string;
  range: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) node.showModal();
    if (!open && node.open) node.close();
  }, [open]);

  return (
    <>
      <button type="button" className="btn-ghost text-bad" onClick={() => setOpen(true)}>
        {label}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="clear-week-title"
        className="w-[min(28rem,calc(100%-2rem))] rounded-xl border border-line bg-panel p-5 text-copy shadow-xl backdrop:bg-[#2c2825]/30"
        onClose={() => setOpen(false)}
      >
        <h2 id="clear-week-title" className="text-lg font-semibold">
          Clear this week?
        </h2>
        <p className="mt-2 text-sm">
          This cannot be undone. OK removes every shift from {range}.
        </p>
        <form action={clearWeekAction} className="mt-4 flex justify-end gap-2" onSubmit={() => setPending(true)}>
          <input type="hidden" name="weekStart" value={weekStart} />
          <input type="hidden" name="span" value={span} />
          <button type="button" className="btn-ghost" onClick={() => setOpen(false)} disabled={pending}>
            Cancel
          </button>
          <button type="submit" className="btn-danger" disabled={pending}>
            {pending ? "Clearing…" : "OK"}
          </button>
        </form>
      </dialog>
    </>
  );
}
