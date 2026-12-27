import { useState } from 'react';
import { PiggyBank, Trash2 } from 'lucide-react';
import { useApp } from '@/lib/useApp';
import { formatDA, parseAmount } from '@/lib/format';
import { cycleKey } from '@/lib/expenses';
import { loadSavings, saveSavings, type Savings as Data } from '@/lib/savings';
import { Card } from '@/components/ui';

export default function Savings() {
  const { t, language, showToast } = useApp();
  const ar = language === 'ar';
  const [data, setData] = useState(loadSavings);
  const [amount, setAmount] = useState('');

  const cycle = cycleKey();
  const current = data.entries.filter((e) => e.cycle === cycle);
  const saved = current.reduce((s, e) => s + e.amount, 0);
  const past: Record<string, number> = {};
  for (const e of data.entries) if (e.cycle < cycle) past[e.cycle] = (past[e.cycle] ?? 0) + e.amount;

  function update(next: Data) {
    try {
      saveSavings(next);
      setData(next);
    } catch {
      showToast(ar ? 'تعذر الحفظ' : 'Échec de l’enregistrement', 'error');
    }
  }

  function submit(kind: 'add' | 'target') {
    const value = parseAmount(amount);
    if (value === null || (kind === 'add' && value <= 0)) return;
    update(
      kind === 'target'
        ? { ...data, target: value }
        : { ...data, entries: [...data.entries, { id: String(Date.now()), amount: value, cycle, date: new Date().toISOString() }] },
    );
    setAmount('');
  }

  return (
    <Card className="p-4 border-amber-200 bg-amber-50">
      <div className="flex items-center gap-2 font-bold text-amber-900">
        <PiggyBank className="w-5 h-5" />
        {ar ? 'ذخيرتي' : 'Ma réserve'}
      </div>
      <div className="mt-2 flex justify-between text-sm">
        <span>{ar ? 'ادخرت' : 'Épargné'} <b dir="ltr">{formatDA(saved)}</b></span>
        <span>{ar ? 'الهدف' : 'Objectif'} <b dir="ltr">{formatDA(data.target)}</b></span>
      </div>
      <div className="mt-2 h-2 rounded-full bg-white">
        <div className="h-2 rounded-full bg-amber-500" style={{ width: `${data.target ? Math.min(100, (saved / data.target) * 100) : 0}%` }} />
      </div>
      <div className="mt-3 flex gap-1.5">
        <input
          type="text"
          inputMode="numeric"
          dir="ltr"
          aria-label={t.amount}
          placeholder={t.amount}
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/[^\d\s]/g, ''))}
          className="flex-1 min-w-0 rounded-lg border border-amber-200 px-3 py-2 text-sm"
        />
        <button type="button" onClick={() => submit('add')} className="rounded-lg bg-amber-600 px-3 text-xs font-semibold text-white">
          {ar ? '+ ادخار' : '+ Épargner'}
        </button>
        <button type="button" onClick={() => submit('target')} className="rounded-lg border border-amber-300 px-3 text-xs font-semibold text-amber-800">
          {ar ? 'تحديد الهدف' : 'Objectif'}
        </button>
      </div>
      {current.map((e) => (
        <div key={e.id} className="mt-2 flex items-center gap-2 text-xs text-neutral-600">
          <span className="flex-1">{new Date(e.date).toLocaleDateString('fr-FR')}</span>
          <span dir="ltr">{formatDA(e.amount)}</span>
          <button
            type="button"
            aria-label={t.delete}
            onClick={() => window.confirm(t.confirmDelete) && update({ ...data, entries: data.entries.filter((x) => x.id !== e.id) })}
            className="p-1 text-red-500"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
      {Object.keys(past).length > 0 && (
        <details className="mt-3 text-xs">
          <summary className="font-semibold">{ar ? 'الأشهر السابقة' : 'Mois précédents'}</summary>
          {Object.entries(past).sort((a, b) => b[0].localeCompare(a[0])).map(([key, total]) => (
            <div key={key} className="flex justify-between py-1">
              <span dir="ltr">{key}</span>
              <span dir="ltr">{formatDA(total)}</span>
            </div>
          ))}
        </details>
      )}
    </Card>
  );
}
