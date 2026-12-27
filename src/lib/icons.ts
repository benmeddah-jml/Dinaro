import type { FixedExpense } from './types';

export const EXPENSE_ICONS = ['💼', '🛒', '🥘', '🚕', '🛍️', '👔', '🩺', '📱', '🎁', '☕', '🏃', '⛽', '👛'];

/** The chosen symbol, or a default for records without one from the current list. */
export function iconOf(e: FixedExpense): string {
  if (e.icon && EXPENSE_ICONS.includes(e.icon)) return e.icon;
  const defaults: Record<string, string> = { work: '💼', food: '🛒', clothes: '👔' };
  return defaults[e.category] ?? '👛';
}
