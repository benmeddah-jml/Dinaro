export type Language = 'ar' | 'fr';

export type Direction = 'rtl' | 'ltr';

export type FixedExpenseCategory = 'food' | 'work' | 'clothes';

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

export interface FixedExpense {
  id: string;
  user_id?: string;
  category: FixedExpenseCategory;
  amount: number;
  last_changed_month: string | null;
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
