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
