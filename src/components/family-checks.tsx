export function PoolChecks({ selected }: { selected: string[] }) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-xs uppercase tracking-wide text-muted">Automatic pools</legend>
      <p className="text-sm text-muted">The generator uses these for ED AM and ED PM. Anyone can still be typed onto any shift.</p>
      <div className="flex flex-wrap gap-4">
        {(["AM", "PM"] as const).map((pool) => (
          <label key={pool} className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="pool"
              value={pool}
              defaultChecked={selected.includes(pool)}
              className="accent-nhs"
            />
            <span className={`rounded-full px-2 py-0.5 ${pool === "AM" ? "tone-am" : "tone-pm"}`}>{pool} pool</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
