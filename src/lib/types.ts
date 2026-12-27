export type Language = 'ar' | 'fr';

export type Direction = 'rtl' | 'ltr';

export type BillType =
  | 'electricity'
  | 'water'
  | 'internet'
  | 'phone'
  | 'rent'
  | 'bank_interest'
  | 'charity'
  | 'other';

export type OtherBillIcon = 'star' | 'car' | 'heart' | 'school' | 'cart' | 'sport';

export type DebtDirection = 'owed_by_me' | 'owed_to_me';

export type FixedExpenseCategory = 'food' | 'work' | 'clothes' | 'custom';

/**
 * A monthly fixed expense. The three legacy categories ('food', 'work',
 * 'clothes') keep their original `category` values; user-created categories
 * use `category: 'custom'` with a free-text `name`.
 */
export interface FixedExpense {
  id: string;
  user_id?: string;
  category: FixedExpenseCategory;
  name?: string;
  amount: number;
  last_changed_month: string | null;
  /** Missing means 'fixed', so older records keep working. */
  kind?: 'fixed' | 'occasional';
  /** Salary cycle ('YYYY-MM' of its 9th) in which it was last paid. */
  paid_cycle?: string | null;
  paid_history?: { cycle: string; amount: number }[];
  /** Missing means 'pay': paid in one go. 'consume': spent bit by bit. */
  mode?: 'pay' | 'consume';
  icon?: string;
  spends?: { id: string; amount: number; note: string; date: string; cycle: string }[];
  created_at: string;
  updated_at: string;
}

export interface Bill {
  id: string;
  user_id?: string;
  type: BillType;
  custom_name: string | null;
  icon: OtherBillIcon | null;
  amount: number;
  due_day: number | null;
  reminder_days: number | null;
  /** Months between occurrences: 1, 2, 3, 4, 6 or 12. Defaults to 1. */
  recurrence_months: number;
  /** Add the due date to the phone calendar. */
  calendar?: boolean;
  is_paid: boolean;
  period_month: string;
  created_at: string;
  updated_at: string;
}

export interface Debt {
  id: string;
  user_id?: string;
  direction: DebtDirection;
  person_name: string;
  amount: number;
  due_date: string | null;
  is_settled: boolean;
  settled_at: string | null;
  created_at: string;
  updated_at: string;
}

export type BillStatus = 'late' | 'soon' | 'upcoming';
