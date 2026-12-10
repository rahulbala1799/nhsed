export const SHIFT_CODES = [
  "ED_AM_1",
  "ED_AM_2",
  "ED_PM_1",
  "ED_PM_2",
  "DISCHARGE",
  "OUTLIER",
  "SUB",
] as const;

export type ShiftCode = (typeof SHIFT_CODES)[number];

export const SHIFT_FAMILIES = ["AM", "PM", "DISCHARGE", "OUTLIER", "SUB"] as const;

export type ShiftFamily = (typeof SHIFT_FAMILIES)[number];

export type StaffKind = "substantive" | "bank";

export type AssignmentStatus = "assigned" | "vacant" | "sick" | "leave";

export type AssignmentSource = "generated" | "manual";

export interface StaffMember {
  id: string;
  name: string;
  kind: StaffKind;
  active: boolean;
  preferred: ShiftFamily[];
  allowed: ShiftFamily[];
}

export interface SlotAssignment {
  date: string;
  shift: ShiftCode;
  staffId: string | null;
  status: AssignmentStatus;
  source: AssignmentSource;
  starts?: string | null;
  ends?: string | null;
}

export interface Unavailability {
  staffId: string;
  start: string;
  end: string;
}

export interface Weights {
  preferred: number;
  fallback: number;
  substantive: number;
  shiftLoad: number;
  weekendLoad: number;
  pmThenAm: number;
  continuity: number;
  vacant: number;
}

export interface GenerateInput {
  weekStart: string;
  staff: StaffMember[];
  unavailable: Unavailability[];
  locked: SlotAssignment[];
  history: SlotAssignment[];
  nextWeekLocked: SlotAssignment[];
  weights?: Partial<Weights>;
}

export interface ReservedOff {
  staffId: string;
  date: string;
  reason: string;
}

export interface GenerateResult {
  assignments: SlotAssignment[];
  reservedOff: ReservedOff[];
  unfilled: { date: string; shift: ShiftCode }[];
}

export type WarningCode =
  | "double_booked"
  | "unavailable"
  | "inactive"
  | "not_allowed"
  | "weekend_pair"
  | "weekend_off";

export interface RotaWarning {
  code: WarningCode;
  message: string;
  date?: string;
  staffId?: string;
}

export const DEFAULT_WEIGHTS: Weights = {
  preferred: 120,
  fallback: 30,
  substantive: 16,
  shiftLoad: 11,
  weekendLoad: 26,
  pmThenAm: 36,
  continuity: 12,
  vacant: -420,
};
