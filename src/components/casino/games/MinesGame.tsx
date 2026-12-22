import { useMemo, useState } from 'react';
import { Lock, Play } from 'lucide-react';
import { formatUsd } from '../../../data/catalog';
import { hapticNotify, hapticTap } from '../../../utils/telegram';
import { ItemIcon } from '../../ItemIcon';
import { BetControls } from '../BetControls';
import {
  MINES_GRID_SIZE,
  MINES_OPTIONS,
  calculateMinesMultiplier,
  generateMinePositions,
  type MinesCountOption,
} from '../casinoStorage';

interface MinesGameProps {
  balance: number;
  onDebit: (amount: number) => boolean;
  onCredit: (amount: number, meta: { netProfit: number }) => void;
}

type MinesPhase = 'idle' | 'playing' | 'won' | 'lost';

export function MinesGame({ balance, onDebit, onCredit }: MinesGameProps) {
  const [bet, setBet] = useState<number>(5_000);
  const [minesCount, setMinesCount] = useState<MinesCountOption>(5);
  const [phase, setPhase] = useState<MinesPhase>('idle');
  const [activeBet, setActiveBet] = useState<number>(0);
  const [mines, setMines] = useState<Set<number>>(() => new Set());
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set());
  const [hitMineIndex, setHitMineIndex] = useState<number | null>(null);
  const [banner, setBanner] = useState<{ kind: 'win' | 'loss'; text: string } | null>(null);

  const safeOpened = revealed.size;
  const maxSafe = MINES_GRID_SIZE - minesCount;

  const currentMult = useMemo(
    () => calculateMinesMultiplier(minesCount, safeOpened),
    [minesCount, safeOpened]
  );

  const nextMult = useMemo(
    () =>
      safeOpened < maxSafe
        ? calculateMinesMultiplier(minesCount, safeOpened + 1)
        : currentMult,
    [minesCount, safeOpened, maxSafe, currentMult]
  );

  const currentPayout = Math.round(activeBet * currentMult);

  const handleStart = () => {
    if (phase === 'playing') return;
    if (bet <= 0 || bet > balance) return;
    if (!onDebit(bet)) return;

    hapticTap('medium');
    setActiveBet(bet);
    setMines(generateMinePositions(minesCount));
    setRevealed(new Set());
    setHitMineIndex(null);
    setBanner(null);
    setPhase('playing');
  };

  const handleCashout = (finalSafeCount = safeOpened) => {
    if (phase !== 'playing' || finalSafeCount <= 0) return;
    const mult = calculateMinesMultiplier(minesCount, finalSafeCount);
    const payout = Math.round(activeBet * mult);
    const profit = payout - activeBet;

    hapticNotify('success');
    setPhase('won');
    setBanner({
      kind: 'win',
      text: `Сейфы вскрыты (${mult.toFixed(2)}×) · +${formatUsd(profit)}`,
    });
    onCredit(payout, { netProfit: profit });
  };

  const handleCellClick = (index: number) => {
    if (phase !== 'playing') return;
    if (revealed.has(index)) return;

    if (mines.has(index)) {
      hapticNotify('error');
      setHitMineIndex(index);
      setPhase('lost');
      setBanner({
        kind: 'loss',
        text: `Сработала сигналка! −${formatUsd(activeBet)}`,
      });
      onCredit(0, { netProfit: -activeBet });
      return;
    }

    hapticTap('light');
    const nextRevealed = new Set(revealed);
    nextRevealed.add(index);
    setRevealed(nextRevealed);

    // Auto-cashout if all safe cells are cleared
    if (nextRevealed.size >= maxSafe) {
      handleCashout(nextRevealed.size);
    }
  };

  const isPlaying = phase === 'playing';
  const revealAll = phase === 'won' || phase === 'lost';

  return (
    <div data-testid="casino-game-mines" className="space-y-2">
      {/* Top Multiplier Bar: Current & Next Step */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5">
          <div className="text-[10.5px] text-[var(--ink-muted)]">Текущий множитель</div>
          <div
            data-testid="mines-current-mult"
            className="font-mono-num text-base font-bold text-[var(--ink)]"
          >
            ×{currentMult.toFixed(2)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-right">
          <div className="text-[10.5px] text-[var(--ink-muted)]">Следующий шаг</div>
          <div className="font-mono-num text-base font-bold text-[var(--success)]">
            ×{nextMult.toFixed(2)}
          </div>
        </div>
      </div>

      {/* 5×5 Safe Grid */}
      <div
        data-testid="mines-grid"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 grid grid-cols-5 gap-1.5"
      >
        {Array.from({ length: MINES_GRID_SIZE }, (_, idx) => {
          const isSafeRevealed = revealed.has(idx);
          const isTrap = mines.has(idx);
          const isExploded = hitMineIndex === idx;
          const showHiddenTrap = revealAll && isTrap && !isExploded;
          const showSafeLootIcon = idx % 3 === 0 ? 'gold_bar_1' : 'cash_1';

          return (
            <button
              key={idx}
              type="button"
              data-testid={`mines-cell-${idx}`}
              disabled={!isPlaying || isSafeRevealed}
              aria-label={`Ячейка ${idx + 1}`}
              onClick={() => handleCellClick(idx)}
              className={`aspect-square rounded-xl border flex items-center justify-center transition-transform duration-150 ${
                isExploded
                  ? 'border-[var(--danger)] bg-[var(--danger)]/20 scale-95'
                  : isSafeRevealed
                  ? 'border-[var(--success)]/70 bg-[var(--success)]/12 scale-[0.98]'
                  : showHiddenTrap
                  ? 'border-[var(--danger)]/35 bg-[var(--danger)]/8 opacity-65'
                  : isPlaying
                  ? 'border-[var(--border-strong)] bg-[var(--surface-elevated)] hover:border-[var(--accent)] active:scale-95'
                  : 'border-[var(--border)] bg-[var(--bg)] opacity-70'
              }`}
            >
              {isSafeRevealed ? (
                <ItemIcon
                  id={showSafeLootIcon}
                  alt="Добыча"
                  size="xs"
                  rarity={showSafeLootIcon === 'gold_bar_1' ? 'Легендарный' : 'Необычный'}
                  className="!w-8 !h-8 !p-0.5 !border-0 !bg-transparent"
                />
              ) : isExploded || showHiddenTrap ? (
                <ItemIcon
                  id={isExploded ? 'frag_grenade_1' : 'location_alarm_1'}
                  alt="Ловушка"
                  size="xs"
                  rarity="Экзотический"
                  className="!w-8 !h-8 !p-0.5 !border-0 !bg-transparent"
                />
              ) : (
                <Lock className="w-4 h-4 text-[var(--ink-muted)]" strokeWidth={1.8} />
              )}
            </button>
          );
        })}
      </div>

      {/* Outcome Banner */}
      {banner && (
        <div
          data-testid="mines-banner"
          className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
            banner.kind === 'win'
              ? 'border-[var(--success)]/50 bg-[var(--success)]/12 text-[var(--success)]'
              : 'border-[var(--danger)]/50 bg-[var(--danger)]/12 text-[var(--danger)]'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* Trap Count Selector (3 / 5 / 7 / 10) */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--ink-secondary)] whitespace-nowrap">
          Сигналок:
        </span>
        <div className="grid grid-cols-4 gap-1.5 flex-1 max-w-[200px]">
          {MINES_OPTIONS.map((count) => {
            const active = minesCount === count;
            return (
              <button
                key={count}
                type="button"
                disabled={isPlaying}
                onClick={() => {
                  hapticTap('light');
                  setMinesCount(count);
                }}
                className={`h-8 rounded-lg border font-mono-num text-xs font-bold transition-colors disabled:opacity-45 ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-secondary)]'
                }`}
              >
                {count}
              </button>
            );
          })}
        </div>
      </div>

      <BetControls bet={bet} onChangeBet={setBet} balance={balance} disabled={isPlaying} />

      {/* Primary Action CTA */}
      {isPlaying ? (
        <button
          type="button"
          data-testid="mines-cashout-btn"
          disabled={safeOpened <= 0}
          onClick={() => handleCashout()}
          className="w-full min-h-[48px] rounded-2xl bg-[var(--success)] text-[var(--success-ink)] text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-45 active:scale-[0.99] transition-transform"
        >
          <span>
            {safeOpened > 0
              ? `Забрать (+${formatUsd(currentPayout)})`
              : 'Откройте хотя бы 1 ячейку'}
          </span>
        </button>
      ) : (
        <button
          type="button"
          data-testid="mines-start-btn"
          disabled={bet <= 0 || bet > balance}
          onClick={handleStart}
          className="w-full min-h-[48px] rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-40 active:scale-[0.99] transition-transform"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Начать взлом</span>
        </button>
      )}
    </div>
  );
}
