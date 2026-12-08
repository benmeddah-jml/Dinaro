import { ReactNode } from 'react';
import { Loader2, AlertCircle, RefreshCw, CheckCircle2, XCircle } from 'lucide-react';
import { useApp } from '@/lib/AppContext';

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 mb-5">
      <div>
        <h1 className="text-xl font-bold text-neutral-900">{title}</h1>
        {subtitle && <p className="text-sm text-neutral-500 mt-0.5">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`bg-white rounded-2xl border border-neutral-200/80 shadow-sm ${className}`}>{children}</div>
  );
}

export function PrimaryButton({
  children,
  onClick,
  disabled,
  className = '',
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  className?: string;
  type?: 'button' | 'submit';
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 active:scale-[0.98] transition disabled:opacity-40 disabled:pointer-events-none ${className}`}
    >
      {children}
    </button>
  );
}

export function DangerGhostButton({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-sm font-medium text-red-600 hover:bg-red-50 active:scale-[0.98] transition"
    >
      {children}
    </button>
  );
}

export function LoadingState() {
  const { t } = useApp();
  return (
    <div className="flex flex-col items-center justify-center py-16 text-neutral-400">
      <Loader2 className="w-6 h-6 animate-spin mb-2" />
      <p className="text-sm">{t.loading}</p>
    </div>
  );
}

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  const { t } = useApp();
  return (
    <div className="flex flex-col items-center justify-center py-16 text-neutral-500">
      <AlertCircle className="w-8 h-8 text-red-400 mb-3" />
      <p className="text-sm mb-4">{t.errorLoading}</p>
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
      >
        <RefreshCw className="w-4 h-4" />
        {t.retry}
      </button>
    </div>
  );
}

export function Toast() {
  const { toast } = useApp();
  if (!toast) return null;
  return (
    <div className="fixed bottom-24 inset-x-0 flex justify-center px-6 z-50 pointer-events-none">
      <div
        className={`flex items-center gap-2 rounded-full px-4 py-2.5 text-sm font-medium shadow-lg animate-[toastIn_0.25s_ease-out] ${
          toast.kind === 'success' ? 'bg-neutral-900 text-white' : 'bg-red-600 text-white'
        }`}
      >
        {toast.kind === 'success' ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
        ) : (
          <XCircle className="w-4 h-4" />
        )}
        {toast.message}
      </div>
    </div>
  );
}
