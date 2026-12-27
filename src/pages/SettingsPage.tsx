import { Languages, Coins, Archive, Download, Upload, CalendarDays } from 'lucide-react';
import { useRef, useState } from 'react';
import { useApp } from '@/lib/useApp';
import { PageHeader, Card } from '@/components/ui';
import type { Language } from '@/lib/types';
import { createBackup, parseBackup, restoreBackup } from '@/lib/localStore';
import { updateFixedExpense } from '@/lib/localStore';
import { loadSavings, saveSavings } from '@/lib/savings';
import { salaryDay, remapPaid, cycleKey } from '@/lib/expenses';
import { isNative, shareTextFile } from '@/lib/native';

export default function SettingsPage({ goArchive }: { goArchive: () => void }) {
  const { t, language, setLanguage, showToast, refreshAll, fixedExpenses } = useApp();
  const [day, setDay] = useState(salaryDay);

  async function changeDay(next: number) {
    try {
      for (const e of fixedExpenses) {
        const changes = remapPaid(e, day, next);
        if (changes) await updateFixedExpense(e.id, changes);
      }
      const from = cycleKey(new Date(), day);
      const to = cycleKey(new Date(), next);
      const savings = loadSavings();
      saveSavings({ ...savings, entries: savings.entries.map((x) => (x.cycle === from ? { ...x, cycle: to } : x)) });
      localStorage.setItem('salary_day', String(next));
      setDay(next);
      await refreshAll();
      showToast(t.saved);
    } catch (error) {
      console.error('Failed to change salary date', error);
      showToast(language === 'ar' ? 'تعذر الحفظ' : 'Échec de l\u2019enregistrement', 'error');
    }
  }
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [backupBusy, setBackupBusy] = useState(false);

  async function downloadBackupFile(data: object, filename: string) {
    const backup = { ...data, savings: loadSavings() };
    if (isNative) {
      await shareTextFile(filename, JSON.stringify(backup, null, 2));
      return;
    }
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function handleExport() {
    setBackupBusy(true);
    try {
      const backup = await createBackup();
      const date = backup.exportedAt.slice(0, 10);
      await downloadBackupFile(backup, `dinaro-backup-${date}.json`);
      showToast(t.backupExported);
    } catch (error) {
      console.error('Failed to export backup', error);
      showToast(t.backupRestoreFailed, 'error');
    } finally {
      setBackupBusy(false);
    }
  }

  async function handleRestoreFile(file: File) {
    setBackupBusy(true);
    try {
      const text = await file.text();
      const backup = parseBackup(text);

      if (!window.confirm(t.backupRestoreConfirm)) return;

      const safetyBackup = await createBackup();
      await downloadBackupFile(
        safetyBackup,
        `dinaro-safety-backup-${safetyBackup.exportedAt.slice(0, 10)}.json`,
      );

      if (!window.confirm(t.backupSafetyConfirm)) return;

      await restoreBackup(backup);
      const { savings } = JSON.parse(text);
      if (savings && typeof savings.target === 'number' && Array.isArray(savings.entries)) saveSavings(savings);
      await refreshAll();
      showToast(t.backupRestored);
    } catch (error) {
      console.error('Failed to restore backup', error);
      const invalid = error instanceof Error && (error.message === 'invalid_json' || error.message === 'invalid_backup');
      showToast(invalid ? t.backupInvalid : t.backupRestoreFailed, 'error');
    } finally {
      setBackupBusy(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  return (
    <div>
      <PageHeader title={t.settingsTitle} />

      <div className="space-y-3">
        <Card className="p-4 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
            <CalendarDays className="w-5 h-5" />
          </div>
          <label htmlFor="salaryDay" className="flex-1 text-sm font-semibold text-neutral-900">
            {language === 'ar' ? 'موعد الراتب' : 'Date du salaire'}
          </label>
          <select
            id="salaryDay"
            value={day}
            onChange={(e) => void changeDay(Number(e.target.value))}
            className="rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm font-bold"
          >
            {Array.from({ length: 31 }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Languages className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-neutral-900">{t.language}</p>
          </div>
          <div className="grid grid-cols-2 gap-1.5 bg-neutral-100 rounded-xl p-1">
            {(
              [
                { key: 'ar', label: 'العربية' },
                { key: 'fr', label: 'Français' },
              ] as { key: Language; label: string }[]
            ).map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => setLanguage(key)}
                className={`rounded-lg py-2 text-sm font-semibold transition ${
                  language === key ? 'bg-white text-blue-700 shadow-sm' : 'text-neutral-500 hover:text-neutral-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Coins className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <p className="text-sm font-semibold text-neutral-900">{t.currency}</p>
              <p className="text-xs text-neutral-500 mt-0.5">{t.currencyReadOnly}</p>
            </div>
            <span className="text-sm font-bold text-neutral-900">{t.currencyValue}</span>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Download className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-neutral-900">{t.backupTitle}</p>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={backupBusy}
              onClick={handleExport}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-neutral-200 px-3 py-2.5 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {t.backupExport}
            </button>
            <button
              type="button"
              disabled={backupBusy}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-neutral-200 px-3 py-2.5 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {t.backupRestore}
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleRestoreFile(file);
            }}
          />
        </Card>

        <button type="button" onClick={goArchive} className="w-full text-start">
          <Card className="p-4 flex items-center gap-3 hover:bg-neutral-50 transition">
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Archive className="w-5 h-5" />
            </div>
            <p className="flex-1 text-sm font-semibold text-neutral-900">{t.debtsArchiveLink}</p>
            <span className="text-neutral-400 text-lg">{language === 'ar' ? '‹' : '›'}</span>
          </Card>
        </button>
      </div>
    </div>
  );
}
