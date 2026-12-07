/*
# Create personal finance tables: fixed_expenses, bills, debts

1. Plain-English explanation
   A single-user personal finance app where each user signs in with email.
   Every user sees only their own data. Three tables store the data:
   - `fixed_expenses`: one row per category (food, work, clothes) with a
     monthly amount and the month it was last changed.
   - `bills`: recurring bills (electricity, water, internet, phone, rent,
     bank interest, charity, other) with amount, due day of month, reminder
     days, payment state, and optional free-form name/icon for "other" type.
   - `debts`: money owed by me or to me. A debt is either open or fully
     settled (no partial payments); settled debts go to an archive flag.

2. New Tables
   - `fixed_expenses`
     - `id` (uuid, primary key)
     - `user_id` (uuid, not null, defaults to the authenticated user)
     - `category` (text, not null): 'food' | 'work' | 'clothes'
     - `amount` (numeric, not null): monthly amount in DZD
     - `last_changed_month` (text, nullable): e.g. '2026-12', the month the amount was last edited
     - `created_at`, `updated_at` (timestamps)
     - unique per user per category
   - `bills`
     - `id` (uuid, primary key)
     - `user_id` (uuid, not null, defaults to the authenticated user)
     - `type` (text, not null): 'electricity' | 'water' | 'internet' | 'phone' | 'rent' | 'bank_interest' | 'charity' | 'other'
     - `custom_name` (text, nullable): required when type = 'other'
     - `icon` (text, nullable): icon key for 'other' type (star, car, heart, school, cart, sport)
     - `amount` (numeric, not null)
     - `due_day` (integer, nullable): 1-31, day of month the bill is due
     - `reminder_days` (integer, nullable): 0-30, days before due day to remind
     - `is_paid` (boolean, default false): whether this month's occurrence is paid
     - `period_month` (text, not null): e.g. '2026-12', the month this occurrence belongs to
     - `created_at`, `updated_at` (timestamps)
   - `debts`
     - `id` (uuid, primary key)
     - `user_id` (uuid, not null, defaults to the authenticated user)
     - `direction` (text, not null): 'owed_by_me' | 'owed_to_me'
     - `person_name` (text, not null)
     - `amount` (numeric, not null)
     - `due_date` (date, nullable): optional settlement deadline
     - `is_settled` (boolean, default false): settled debts are archived
     - `settled_at` (timestamp, nullable): when it was settled
     - `created_at`, `updated_at` (timestamps)

3. Security
   - Enable RLS on all three tables.
   - Grant SELECT/INSERT/UPDATE/DELETE to `authenticated` only (sign-in app).
   - Owner-scoped CRUD policies: each authenticated user can only access
     rows where `auth.uid() = user_id`. Four separate policies per table.
   - `user_id` defaults to `auth.uid()` so client inserts may omit it.

4. Notes
   - Amounts use numeric(14,2); the app formats them as DZD.
   - The rent lives in `bills` (type='rent') and is counted once in the
     monthly total; fixed_expenses never include rent.
*/

CREATE TABLE IF NOT EXISTS fixed_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL CHECK (category IN ('food', 'work', 'clothes')),
  amount numeric(14, 2) NOT NULL DEFAULT 0 CHECK (amount >= 0),
  last_changed_month text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, category)
);

CREATE TABLE IF NOT EXISTS bills (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('electricity', 'water', 'internet', 'phone', 'rent', 'bank_interest', 'charity', 'other')),
  custom_name text,
  icon text,
  amount numeric(14, 2) NOT NULL CHECK (amount >= 0),
  due_day integer CHECK (due_day IS NULL OR (due_day >= 1 AND due_day <= 31)),
  reminder_days integer CHECK (reminder_days IS NULL OR (reminder_days >= 0 AND reminder_days <= 30)),
  is_paid boolean NOT NULL DEFAULT false,
  period_month text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS debts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  direction text NOT NULL CHECK (direction IN ('owed_by_me', 'owed_to_me')),
  person_name text NOT NULL,
  amount numeric(14, 2) NOT NULL CHECK (amount >= 0),
  due_date date,
  is_settled boolean NOT NULL DEFAULT false,
  settled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_bills_user_period ON bills (user_id, period_month);
CREATE INDEX IF NOT EXISTS idx_bills_user_type ON bills (user_id, type);
CREATE INDEX IF NOT EXISTS idx_debts_user_direction ON debts (user_id, direction, is_settled);
CREATE INDEX IF NOT EXISTS idx_fixed_expenses_user ON fixed_expenses (user_id);

ALTER TABLE fixed_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE bills ENABLE ROW LEVEL SECURITY;
ALTER TABLE debts ENABLE ROW LEVEL SECURITY;

GRANT SELECT, INSERT, UPDATE, DELETE ON fixed_expenses TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON bills TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON debts TO authenticated;

DROP POLICY IF EXISTS "select_own_fixed_expenses" ON fixed_expenses;
CREATE POLICY "select_own_fixed_expenses" ON fixed_expenses
FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_fixed_expenses" ON fixed_expenses;
CREATE POLICY "insert_own_fixed_expenses" ON fixed_expenses
FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_fixed_expenses" ON fixed_expenses;
CREATE POLICY "update_own_fixed_expenses" ON fixed_expenses
FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_fixed_expenses" ON fixed_expenses;
CREATE POLICY "delete_own_fixed_expenses" ON fixed_expenses
FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "select_own_bills" ON bills;
CREATE POLICY "select_own_bills" ON bills
FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_bills" ON bills;
CREATE POLICY "insert_own_bills" ON bills
FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_bills" ON bills;
CREATE POLICY "update_own_bills" ON bills
FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_bills" ON bills;
CREATE POLICY "delete_own_bills" ON bills
FOR DELETE TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "select_own_debts" ON debts;
CREATE POLICY "select_own_debts" ON debts
FOR SELECT TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_debts" ON debts;
CREATE POLICY "insert_own_debts" ON debts
FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_own_debts" ON debts;
CREATE POLICY "update_own_debts" ON debts
FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "delete_own_debts" ON debts;
CREATE POLICY "delete_own_debts" ON debts
FOR DELETE TO authenticated USING (auth.uid() = user_id);
