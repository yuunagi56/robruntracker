import { formatUsd } from '../../data/catalog';
import { hapticTap } from '../../utils/telegram';

interface BetControlsProps {
  bet: number;
  onChangeBet: (next: number) => void;
  balance: number;
  disabled?: boolean;
}

const FIXED_CHIPS = [
  { label: '1k', amount: 1_000 },
  { label: '5k', amount: 5_000 },
  { label: '25k', amount: 25_000 },
] as const;

export function BetControls({
  bet,
  onChangeBet,
  balance,
  disabled = false,
}: BetControlsProps) {
  const maxBet = Math.max(0, Math.floor(balance));
  const isInvalid = bet <= 0 || bet > maxBet;

  const clampBet = (raw: number) => {
    if (!Number.isFinite(raw) || raw <= 0) return 0;
    return Math.min(999_999_999, Math.round(raw));
  };

  const applyQuick = (next: number) => {
    if (disabled) return;
    hapticTap('light');
    if (maxBet <= 0) {
      onChangeBet(0);
      return;
    }
    const clamped = Math.max(100, Math.min(maxBet, Math.round(next)));
    onChangeBet(clamped);
  };

  return (
    <div
      data-testid="casino-bet-controls"
      className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2.5 space-y-2"
    >
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="minigames-entry-input"
          className="text-xs font-semibold text-[var(--ink-secondary)] whitespace-nowrap"
        >
          Взнос
        </label>
        <div className="relative flex items-center flex-1 max-w-[190px]">
          <input
            id="minigames-entry-input"
            data-testid="minigames-entry-input"
            type="text"
            inputMode="numeric"
            disabled={disabled}
            value={bet > 0 ? String(bet) : ''}
            onChange={(e) => {
              const digits = e.target.value.replace(/[^\d]/g, '');
              onChangeBet(digits ? clampBet(parseInt(digits, 10)) : 0);
            }}
            placeholder="0"
            className={`w-full h-9 pl-2.5 pr-6 rounded-xl border bg-[var(--bg)] text-right font-mono-num text-xs font-bold text-[var(--ink)] disabled:opacity-50 ${
              isInvalid && !disabled ? 'border-[var(--danger)]' : 'border-[var(--border)]'
            }`}
          />
          <span className="pointer-events-none absolute right-2.5 font-mono-num text-xs font-semibold text-[var(--ink-muted)]">
            $
          </span>
        </div>
      </div>

      {/* 6 Compact Mobile Quick Chips in 1 Clean Row at 360px */}
      <div className="grid grid-cols-6 gap-1">
        {FIXED_CHIPS.map((chip) => (
          <button
            key={chip.label}
            type="button"
            disabled={disabled || maxBet < 100}
            onClick={() => applyQuick(chip.amount)}
            className="h-8 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] font-mono-num text-[11px] font-semibold text-[var(--ink)] disabled:opacity-40 transition-colors"
          >
            {chip.label}
          </button>
        ))}
        <button
          type="button"
          disabled={disabled || maxBet < 100}
          onClick={() => applyQuick(Math.max(100, Math.floor((bet || 1_000) / 2)))}
          className="h-8 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] font-mono-num text-[11px] font-semibold text-[var(--ink)] disabled:opacity-40 transition-colors"
        >
          ½
        </button>
        <button
          type="button"
          disabled={disabled || maxBet < 100}
          onClick={() => applyQuick((bet || 1_000) * 2)}
          className="h-8 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] font-mono-num text-[11px] font-semibold text-[var(--ink)] disabled:opacity-40 transition-colors"
        >
          ×2
        </button>
        <button
          type="button"
          disabled={disabled || maxBet <= 0}
          onClick={() => applyQuick(maxBet)}
          className="h-8 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] font-mono-num text-[11px] font-bold text-[var(--ink)] disabled:opacity-40 transition-colors"
        >
          MAX
        </button>
      </div>

      {isInvalid && !disabled && (
        <div className="text-[11px] text-[var(--danger)] leading-snug">
          {maxBet <= 0
            ? 'Фишки закончились — нажмите «+50k $» в шапке для бесплатного пополнения.'
            : bet <= 0
            ? 'Укажите взнос больше 0 $.'
            : `Взнос превышает доступные фишки (${formatUsd(maxBet)}).`}
        </div>
      )}
    </div>
  );
}
