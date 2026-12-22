import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCw } from 'lucide-react';
import { formatUsd } from '../../../data/catalog';
import { hapticNotify, hapticTap } from '../../../utils/telegram';
import { ItemIcon } from '../../ItemIcon';
import { BetControls } from '../BetControls';
import {
  ROULETTE_WHEEL,
  evaluateRoulettePayout,
  type RouletteColor,
} from '../casinoStorage';

interface RouletteGameProps {
  balance: number;
  onDebit: (amount: number) => boolean;
  onCredit: (amount: number, meta: { netProfit: number }) => void;
}

const TILE_WIDTH = 60;
const TILE_GAP = 6;
const TILE_STEP = TILE_WIDTH + TILE_GAP;
const REPEATS = 8; // 8 * 15 = 120 tiles in the strip

const INITIAL_HISTORY: RouletteColor[] = [
  'red',
  'black',
  'red',
  'red',
  'black',
  'green',
  'black',
  'red',
  'black',
  'red',
  'black',
  'black',
];

const COLOR_LABELS: Record<RouletteColor, string> = {
  red: 'Красный ×2',
  green: 'Зелёный ×14',
  black: 'Чёрный ×2',
};

export function RouletteGame({ balance, onDebit, onCredit }: RouletteGameProps) {
  const [bet, setBet] = useState<number>(5_000);
  const [selectedColor, setSelectedColor] = useState<RouletteColor>('red');
  const [spinning, setSpinning] = useState(false);
  const [offsetX, setOffsetX] = useState<number>(0);
  const [useTransition, setUseTransition] = useState(false);
  const [history, setHistory] = useState<RouletteColor[]>(INITIAL_HISTORY);
  const [banner, setBanner] = useState<{ kind: 'win' | 'loss'; text: string } | null>(null);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const onCreditRef = useRef(onCredit);
  onCreditRef.current = onCredit;

  const strip = useMemo(() => {
    const arr = [];
    for (let r = 0; r < REPEATS; r++) {
      for (const slot of ROULETTE_WHEEL) {
        arr.push({ ...slot, key: `${r}_${slot.index}` });
      }
    }
    return arr;
  }, []);

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  const handleSpin = () => {
    if (spinning) return;
    if (bet <= 0 || bet > balance) return;
    if (!onDebit(bet)) return;

    clearTimers();
    hapticTap('medium');
    setSpinning(true);
    setBanner(null);

    const activeBet = bet;
    const activePick = selectedColor;
    const winnerSlotIdx = Math.floor(Math.random() * ROULETTE_WHEEL.length);
    const winnerSlot = ROULETTE_WHEEL[winnerSlotIdx];

    const viewportW = viewportRef.current?.clientWidth || 320;
    const startLoop = 1;
    const targetLoop = 5;
    const startTileIndex = startLoop * ROULETTE_WHEEL.length + Math.floor(Math.random() * ROULETTE_WHEEL.length);
    const targetTileIndex = targetLoop * ROULETTE_WHEEL.length + winnerSlotIdx;

    // Slight natural random jitter inside tile (±32% of tile width) for suspense near borders
    const jitter = (Math.random() - 0.5) * (TILE_WIDTH * 0.64);
    const startX = -(startTileIndex * TILE_STEP + TILE_WIDTH / 2 - viewportW / 2);
    const targetX = -(targetTileIndex * TILE_STEP + TILE_WIDTH / 2 + jitter - viewportW / 2);

    // Snap silently to start position, then smoothly decelerate to target
    setUseTransition(false);
    setOffsetX(startX);

    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = requestAnimationFrame(() => {
        setUseTransition(true);
        setOffsetX(targetX);
      });
    });

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setSpinning(false);
      setHistory((prev) => [winnerSlot.color, ...prev].slice(0, 12));

      const payout = evaluateRoulettePayout(activeBet, activePick, winnerSlot.color);
      const netProfit = payout - activeBet;
      if (payout > 0) {
        hapticNotify('success');
        setBanner({
          kind: 'win',
          text: `Выпало ${winnerSlot.num} (${COLOR_LABELS[winnerSlot.color]}) · +${formatUsd(netProfit)}`,
        });
      } else {
        hapticNotify('error');
        setBanner({
          kind: 'loss',
          text: `Выпало ${winnerSlot.num} (${COLOR_LABELS[winnerSlot.color]}) · −${formatUsd(activeBet)}`,
        });
      }
      onCreditRef.current(payout, { netProfit });
    }, 3800);
  };

  return (
    <div data-testid="casino-game-roulette" className="space-y-3">
      {/* Last 12 Landed Colors History Dots */}
      <div className="flex items-center justify-between gap-2 px-0.5">
        <span className="text-[11px] font-semibold text-[var(--ink-muted)] whitespace-nowrap">
          Последние 12:
        </span>
        <div className="flex items-center gap-1.5 p-1 overflow-x-auto no-scrollbar">
          {history.map((c, idx) => (
            <span
              key={`${c}-${idx}`}
              title={COLOR_LABELS[c]}
              className={`w-4 h-4 rounded-full shrink-0 border ${
                idx === 0 ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--bg)]' : ''
              }`}
              style={{
                backgroundColor:
                  c === 'red' ? '#dc2626' : c === 'green' ? '#16a34a' : '#18181c',
                borderColor:
                  c === 'black' ? 'var(--border-strong)' : 'rgba(255,255,255,0.2)',
              }}
            />
          ))}
        </div>
      </div>

      {/* Horizontal Roulette Drum with Center Vertical Pointer */}
      <div className="relative rounded-2xl border border-[var(--border)] bg-[var(--surface)] py-4 overflow-hidden">
        {/* Top & Bottom Pointer Triangle + Center Hairline */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center justify-between"
        >
          <div className="w-0 h-0 border-l-[6px] border-r-[6px] border-t-[8px] border-l-transparent border-r-transparent border-t-[var(--warning)]" />
          <div className="w-0.5 flex-1 bg-[var(--warning)]/85" />
          <div className="w-0 h-0 border-l-[6px] border-r-[6px] border-b-[8px] border-l-transparent border-r-transparent border-b-[var(--warning)]" />
        </div>

        {/* Left / Right Vignette Edges */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-10 z-10 bg-gradient-to-r from-[var(--surface)] to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-10 z-10 bg-gradient-to-l from-[var(--surface)] to-transparent"
        />

        <div ref={viewportRef} className="w-full overflow-hidden">
          <div
            className="flex items-center will-change-transform"
            style={{
              gap: `${TILE_GAP}px`,
              transform: `translate3d(${offsetX}px, 0, 0)`,
              transition: useTransition
                ? 'transform 3.7s cubic-bezier(0.12, 0.8, 0.18, 1)'
                : 'none',
            }}
          >
            {strip.map((slot) => (
              <div
                key={slot.key}
                className="shrink-0 rounded-xl border flex flex-col items-center justify-center select-none"
                style={{
                  width: `${TILE_WIDTH}px`,
                  height: '68px',
                  backgroundColor:
                    slot.color === 'red'
                      ? '#b91c1c'
                      : slot.color === 'green'
                      ? '#15803d'
                      : '#141418',
                  borderColor:
                    slot.color === 'green'
                      ? '#facc15'
                      : slot.color === 'red'
                      ? '#ef4444'
                      : '#3f3f46',
                }}
              >
                {slot.color === 'green' ? (
                  <div className="flex flex-col items-center">
                    <ItemIcon
                      id="egg_faberge_1"
                      alt="Зелёный сектор"
                      size="xs"
                      rarity="Экзотический"
                      eager
                      className="!w-8 !h-8 !p-0.5 !bg-black/35 !border-yellow-300/60"
                    />
                    <span className="font-mono-num text-[10px] font-bold text-yellow-200 leading-none mt-0.5">
                      ×14
                    </span>
                  </div>
                ) : (
                  <span className="font-mono-num text-lg font-bold text-white leading-none">
                    {slot.num}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Result Banner */}
      {banner && (
        <div
          data-testid="roulette-banner"
          className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
            banner.kind === 'win'
              ? 'border-[var(--success)]/50 bg-[var(--success)]/12 text-[var(--success)]'
              : 'border-[var(--danger)]/50 bg-[var(--danger)]/12 text-[var(--danger)]'
          }`}
        >
          {banner.text}
        </div>
      )}

      {/* 3 Large Color Bet Buttons */}
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            { id: 'red', title: 'Красный', mult: '×2', bg: '#b91c1c' },
            { id: 'green', title: 'Зелёный', mult: '×14', bg: '#15803d' },
            { id: 'black', title: 'Чёрный', mult: '×2', bg: '#18181c' },
          ] as const
        ).map((opt) => {
          const active = selectedColor === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              data-testid={`roulette-pick-${opt.id}`}
              disabled={spinning}
              onClick={() => {
                hapticTap('light');
                setSelectedColor(opt.id);
              }}
              className={`min-h-[54px] rounded-2xl border px-2 py-2 flex flex-col items-center justify-center gap-0.5 transition-all disabled:opacity-60 ${
                active
                  ? 'border-[var(--accent)] ring-2 ring-[var(--accent)]/40 scale-[1.01]'
                  : 'border-[var(--border)] opacity-80 hover:opacity-100'
              }`}
              style={{ backgroundColor: opt.bg }}
            >
              <span className="text-xs font-bold text-white whitespace-nowrap">{opt.title}</span>
              <span className="font-mono-num text-[11px] font-bold text-white/85 whitespace-nowrap">
                {opt.mult}
              </span>
            </button>
          );
        })}
      </div>

      <BetControls bet={bet} onChangeBet={setBet} balance={balance} disabled={spinning} />

      <button
        type="button"
        data-testid="roulette-spin-btn"
        disabled={spinning || bet <= 0 || bet > balance}
        onClick={handleSpin}
        className="w-full min-h-[48px] rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-40 active:scale-[0.99] transition-transform"
      >
        <RotateCw className={`w-4 h-4 ${spinning ? 'animate-spin' : ''}`} />
        <span>
          {spinning ? 'Лента в движении...' : `Запустить (${COLOR_LABELS[selectedColor]})`}
        </span>
      </button>
    </div>
  );
}
