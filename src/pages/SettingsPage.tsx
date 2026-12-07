import { Languages, Coins, Archive } from 'lucide-react';
import { useApp } from '@/lib/AppContext';
import { PageHeader, Card } from '@/components/ui';
import type { Language } from '@/lib/types';

export default function SettingsPage({ goArchive }: { goArchive: () => void }) {
  const { t, language, setLanguage } = useApp();

  return (
    <div>
      <PageHeader title={t.settingsTitle} />

      <div className="space-y-3">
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
