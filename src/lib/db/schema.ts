import { boolean, date, integer, jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

export const staff = pgTable("staff", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  nameKey: text("name_key").notNull().unique(),
  kind: text("kind").notNull(),
  active: boolean("active").notNull().default(true),
  preferred: text("preferred").array().notNull(),
  allowed: text("allowed").array().notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const shiftTypes = pgTable("shift_types", {
  code: text("code").primaryKey(),
  label: text("label").notNull(),
  starts: text("starts").notNull(),
  ends: text("ends").notNull(),
  family: text("family").notNull(),
});

export const rotaWeeks = pgTable("rota_weeks", {
  id: uuid("id").primaryKey().defaultRandom(),
  weekStart: date("week_start", { mode: "string" }).notNull().unique(),
  status: text("status").notNull().default("draft"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const assignments = pgTable(
  "assignments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    rotaWeekId: uuid("rota_week_id")
      .notNull()
      .references(() => rotaWeeks.id, { onDelete: "cascade" }),
    shiftDate: date("shift_date", { mode: "string" }).notNull(),
    shiftCode: text("shift_code").notNull(),
    staffId: uuid("staff_id").references(() => staff.id),
    status: text("status").notNull(),
    source: text("source").notNull(),
    note: text("note"),
    starts: text("starts"),
    ends: text("ends"),
  },
  (table) => [unique("assignments_slot").on(table.rotaWeekId, table.shiftDate, table.shiftCode)],
);

export const unavailability = pgTable("unavailability", {
  id: uuid("id").primaryKey().defaultRandom(),
  staffId: uuid("staff_id")
    .notNull()
    .references(() => staff.id, { onDelete: "cascade" }),
  startDate: date("start_date", { mode: "string" }).notNull(),
  endDate: date("end_date", { mode: "string" }).notNull(),
  reason: text("reason").notNull(),
  note: text("note"),
});

export const rulesConfig = pgTable("rules_config", {
  id: integer("id").primaryKey(),
  weights: jsonb("weights").notNull(),
});

export const auditLog = pgTable("audit_log", {
  id: uuid("id").primaryKey().defaultRandom(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  action: text("action").notNull(),
  detail: jsonb("detail").notNull(),
});
