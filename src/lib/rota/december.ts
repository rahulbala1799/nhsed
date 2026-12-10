import "server-only";

import { readFile } from "node:fs/promises";
import path from "node:path";
import { nameKey } from "@/lib/names";
import type { ShiftCode, ShiftFamily, StaffKind } from "@/lib/rota/types";

export interface DecemberFile {
  label: string;
  staff: { name: string; kind: StaffKind; pool: ShiftFamily[] }[];
  holds: { date: string; names: string[] }[];
  slots: { date: string; shift: ShiftCode; name: string }[];
}

const DECEMBER_PATH = path.join(process.cwd(), "data", "december-rota.local.json");

export async function readDecemberFile(): Promise<DecemberFile | null> {
  try {
    const raw = await readFile(DECEMBER_PATH, "utf8");
    return JSON.parse(raw) as DecemberFile;
  } catch {
    return null;
  }
}

export function holdsForWeek(file: DecemberFile, dates: string[], assignedNamesByDate: Map<string, Set<string>>) {
  return file.holds
    .filter((hold) => dates.includes(hold.date))
    .map((hold) => {
      const placed = assignedNamesByDate.get(hold.date) ?? new Set<string>();
      const names = hold.names.filter((name) => !placed.has(nameKey(name)));
      return { date: hold.date, names };
    })
    .filter((hold) => hold.names.length > 0);
}
