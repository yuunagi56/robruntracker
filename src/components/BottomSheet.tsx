import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { hapticTap } from '../utils/telegram';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  headerRight?: ReactNode;
  children: ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  headerRight,
  children,
}: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end justify-center animate-backdrop-in"
      onClick={() => {
        hapticTap('light');
        onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-xl max-h-[88vh] flex flex-col rounded-t-3xl border-t border-x border-[var(--border)] bg-[var(--bg)] shadow-2xl animate-sheet-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="pt-2.5 pb-2 px-4 shrink-0 border-b border-[var(--border)]">
          <div className="w-10 h-1 rounded-full bg-[var(--border-strong)] mx-auto mb-2.5" />
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="text-base font-semibold text-[var(--ink)] leading-snug">
                {title}
              </h2>
              {subtitle && (
                <p className="text-xs text-[var(--ink-muted)] mt-0.5">{subtitle}</p>
              )}
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {headerRight}
              <button
                type="button"
                aria-label="Закрыть"
                onClick={() => {
                  hapticTap('light');
                  onClose();
                }}
                className="w-10 h-10 rounded-xl border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center text-[var(--ink)] hover:border-[var(--accent)] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
        <div className="overflow-y-auto px-4 pt-3 pb-6 pb-safe flex-1">
          {children}
        </div>
      </div>
    </div>
  );
}
