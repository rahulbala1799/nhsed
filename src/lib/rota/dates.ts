export function parseISODate(iso: string): Date {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

export function formatISODate(date: Date): string {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDays(iso: string, days: number): string {
  const date = parseISODate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return formatISODate(date);
}

/** 0 = Sunday … 6 = Saturday, in UTC so civil dates do not shift. */
export function weekdayIndex(iso: string): number {
  return parseISODate(iso).getUTCDay();
}

export function isMonday(iso: string): boolean {
  return weekdayIndex(iso) === 1;
}

export function mondayOnOrBefore(iso: string): string {
  const day = weekdayIndex(iso);
  const delta = day === 0 ? -6 : 1 - day;
  return addDays(iso, delta);
}

export function weekDates(monday: string): string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
}

export function isWeekendDate(iso: string): boolean {
  const day = weekdayIndex(iso);
  return day === 0 || day === 6;
}

export function weekdayName(iso: string): string {
  return ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][
    weekdayIndex(iso)
  ];
}

export function formatUk(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year.slice(2)}`;
}

export const ROTA_SPANS = ["1", "2", "3", "month"] as const;
export type RotaSpan = (typeof ROTA_SPANS)[number];

export function parseSpan(value: string | string[] | undefined): RotaSpan {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === "2" || raw === "3" || raw === "month") return raw;
  return "1";
}

export function monthBounds(iso: string): { first: string; last: string; label: string } {
  const date = parseISODate(iso);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const first = formatISODate(new Date(Date.UTC(year, month, 1)));
  const last = formatISODate(new Date(Date.UTC(year, month + 1, 0)));
  const label = new Intl.DateTimeFormat("en-GB", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
  return { first, last, label };
}

/** Mondays covered by the chosen view. A month includes every Mon–Sun week that touches that month. */
export function weeksForSpan(anchorMonday: string, span: RotaSpan): string[] {
  if (span !== "month") {
    return Array.from({ length: Number(span) }, (_, index) => addDays(anchorMonday, index * 7));
  }
  const { first, last } = monthBounds(anchorMonday);
  const weeks: string[] = [];
  for (let cursor = mondayOnOrBefore(first); cursor <= last; cursor = addDays(cursor, 7)) {
    weeks.push(cursor);
  }
  return weeks;
}

/** First Monday that falls inside the month, so paging months does not land in the previous one. */
export function firstMondayInMonth(year: number, monthIndex: number): string {
  const first = formatISODate(new Date(Date.UTC(year, monthIndex, 1)));
  const monday = mondayOnOrBefore(first);
  return monday < first ? addDays(monday, 7) : monday;
}

export function stepAnchor(anchorMonday: string, span: RotaSpan, direction: -1 | 1): string {
  if (span === "month") {
    const date = parseISODate(anchorMonday);
    const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + direction, 1));
    return firstMondayInMonth(next.getUTCFullYear(), next.getUTCMonth());
  }
  return addDays(anchorMonday, direction * Number(span) * 7);
}

export function rotaHref(weekStart: string, span: RotaSpan, notice?: string): string {
  const params = new URLSearchParams();
  if (span !== "1") params.set("span", span);
  if (notice) params.set("notice", notice);
  const query = params.toString();
  return query ? `/rota/${weekStart}?${query}` : `/rota/${weekStart}`;
}

/** Saturday of a Mon–Sun week, and the two protected days for someone who works both weekend days. */
export function weekendProtection(monday: string): {
  saturday: string;
  sunday: string;
  thursday: string;
  nextTuesday: string;
} {
  const saturday = addDays(monday, 5);
  return {
    saturday,
    sunday: addDays(monday, 6),
    thursday: addDays(saturday, -2),
    nextTuesday: addDays(saturday, 3),
  };
}
