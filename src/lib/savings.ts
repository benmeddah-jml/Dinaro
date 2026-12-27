export interface Savings {
  target: number;
  entries: { id: string; amount: number; cycle: string; date: string }[];
}

export function loadSavings(): Savings {
  try {
    const v = JSON.parse(localStorage.getItem('savings') || 'null');
    if (v && typeof v.target === 'number' && Array.isArray(v.entries)) return v;
  } catch {
    // Unreadable value: start empty.
  }
  return { target: 0, entries: [] };
}

export function saveSavings(value: Savings): void {
  localStorage.setItem('savings', JSON.stringify(value));
}
