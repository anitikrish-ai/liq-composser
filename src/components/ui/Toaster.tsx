import { useStore } from '@nanostores/react';
import { CheckCircle, WarningCircle, Info } from '@phosphor-icons/react';
import { $toasts } from '../../store/toastStore';

export function Toaster() {
  const toasts = useStore($toasts);
  return (
    <div className="toaster" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className="toast" data-kind={t.kind}>
          {t.kind === 'success' ? <CheckCircle size={16} weight="fill" /> : t.kind === 'error' ? <WarningCircle size={16} weight="fill" /> : <Info size={16} weight="fill" />}
          <span>{t.message}</span>
        </div>
      ))}
    </div>
  );
}
