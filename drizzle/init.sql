CREATE TABLE IF NOT EXISTS staff (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  name_key text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('substantive', 'bank')),
  active boolean NOT NULL DEFAULT true,
  preferred text[] NOT NULL DEFAULT '{}',
  allowed text[] NOT NULL DEFAULT '{AM,PM,DISCHARGE,OUTLIER}',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shift_types (
  code text PRIMARY KEY,
  label text NOT NULL,
  starts text NOT NULL,
  ends text NOT NULL,
  family text NOT NULL
);

CREATE TABLE IF NOT EXISTS rota_weeks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  week_start date NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  rota_week_id uuid NOT NULL REFERENCES rota_weeks(id) ON DELETE CASCADE,
  shift_date date NOT NULL,
  shift_code text NOT NULL,
  staff_id uuid REFERENCES staff(id),
  status text NOT NULL CHECK (status IN ('assigned', 'vacant', 'sick', 'leave')),
  source text NOT NULL CHECK (source IN ('generated', 'manual')),
  note text,
  UNIQUE (rota_week_id, shift_date, shift_code)
);

CREATE TABLE IF NOT EXISTS unavailability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  staff_id uuid NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  reason text NOT NULL CHECK (reason IN ('leave', 'sick', 'request', 'protected')),
  note text
);

CREATE TABLE IF NOT EXISTS rules_config (
  id integer PRIMARY KEY,
  weights jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  action text NOT NULL,
  detail jsonb NOT NULL DEFAULT '{}'
);

CREATE INDEX IF NOT EXISTS unavailability_staff_idx ON unavailability (staff_id);
CREATE INDEX IF NOT EXISTS assignments_week_idx ON assignments (rota_week_id);

INSERT INTO shift_types (code, label, starts, ends, family) VALUES
  ('ED_AM_1', 'ED AM 1', '08:30', '16:30', 'AM'),
  ('ED_AM_2', 'ED AM 2', '08:30', '16:30', 'AM'),
  ('ED_PM_1', 'ED PM 1', '14:00', '22:00', 'PM'),
  ('ED_PM_2', 'ED PM 2', '14:00', '22:00', 'PM'),
  ('DISCHARGE', 'Discharge', '08:30', '16:30', 'DISCHARGE'),
  ('OUTLIER', 'Outlier', '08:30', '16:30', 'OUTLIER'),
  ('SUB', 'Sub (Flexible)', 'flexible', 'flexible', 'SUB')
ON CONFLICT (code) DO NOTHING;

INSERT INTO rules_config (id, weights) VALUES (
  1,
  '{"preferred":120,"fallback":30,"substantive":16,"shiftLoad":11,"weekendLoad":26,"pmThenAm":36,"continuity":12,"vacant":-420}'::jsonb
) ON CONFLICT (id) DO NOTHING;

ALTER TABLE assignments ADD COLUMN IF NOT EXISTS starts text;
ALTER TABLE assignments ADD COLUMN IF NOT EXISTS ends text;
