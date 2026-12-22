import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Flame, Play, ShieldAlert, TrendingUp } from 'lucide-react';
import { formatUsd } from '../../../data/catalog';
import { hapticNotify, hapticTap } from '../../../utils/telegram';
import { BetControls } from '../BetControls';
import {
  crashElapsedForMultiplier,
  crashMultiplierAtElapsed,
  generateCrashPoint,
} from '../casinoStorage';

interface CrashGameProps {
  balance: number;
  onDebit: (amount: number) => boolean;
  onCredit: (amount: number, meta: { netProfit: number; crashMultiplier?: number }) => void;
}

type CrashPhase = 'idle' | 'running' | 'cashed' | 'crashed';

const INITIAL_HISTORY = [1.42, 2.85, 1.09, 6.4, 2.12, 1.31, 3.65, 1.88];

export function CrashGame({ balance, onDebit, onCredit }: CrashGameProps) {
  const [bet, setBet] = useState<number>(5_000);
  const [autoCashoutInput, setAutoCashoutInput] = useState<string>('2.00');
  const [phase, setPhase] = useState<CrashPhase>('idle');
  const [multiplier, setMultiplier] = useState<number>(1.0);
  const [crashPoint, setCrashPoint] = useState<number>(1.0);
  const [cashedAt, setCashedAt] = useState<number | null>(null);
  const [history, setHistory] = useState<number[]>(INITIAL_HISTORY);
  const [banner, setBanner] = useState<{ kind: 'win' | 'loss'; text: string } | null>(null);

  const rafRef = useRef<number | null>(null);
  const revealTimeoutRef = useRef<number | null>(null);
  const activeBetRef = useRef<number>(0);
  const cashedRef = useRef<boolean>(false);
  const settledRef = useRef<boolean>(false);
  const crashPointRef = useRef<number>(1.0);
  const autoCashoutRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  const onCreditRef = useRef(onCredit);
  onCreditRef.current = onCredit;

  const stopLoops = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (revealTimeoutRef.current !== null) {
      window.clearTimeout(revealTimeoutRef.current);
      revealTimeoutRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      stopLoops();
    };
  }, [stopLoops]);

  const parsedAutoCashout = useMemo(() => {
    const normalized = autoCashoutInput.replace(',', '.').trim();
    if (!normalized) return null;
    const n = Number(normalized);
    if (!Number.isFinite(n) || n < 1.05 || n > 100) return null;
    return Math.round(n * 100) / 100;
  }, [autoCashoutInput]);

  const executeCashout = useCallback((atMult: number) => {
    if (cashedRef.current || settledRef.current) return;
    cashedRef.current = true;
    settledRef.current = true;

    const lockedMult = Math.max(1.01, Math.min(crashPointRef.current, Math.floor(atMult * 100) / 100));
    const payout = Math.round(activeBetRef.current * lockedMult);
    const profit = payout - activeBetRef.current;

    setCashedAt(lockedMult);
    setPhase('cashed');
    setBanner({
      kind: 'win',
      text: `Успел уйти на ${lockedMult.toFixed(2)}× · +${formatUsd(profit)}`,
    });
    hapticNotify('success');
    onCreditRef.current(payout, {
      netProfit: profit,
      crashMultiplier: lockedMult,
    });

    // Let curve smoothly ride ~1.2s toward actual crash point so player sees how close they were
    const truePoint = crashPointRef.current;
    const remainingMs = Math.max(
      0,
      crashElapsedForMultiplier(truePoint) - (performance.now() - startTimeRef.current)
    );
    const revealDuration = Math.min(1300, Math.max(450, remainingMs));
    const fromMult = lockedMult;
    const revealStart = performance.now();

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }

    const tickReveal = (now: number) => {
      const progress = Math.min(1, (now - revealStart) / revealDuration);
      const eased = 1 - Math.pow(1 - progress, 2);
      const cur = fromMult + (truePoint - fromMult) * eased;
      setMultiplier(Math.floor(cur * 100) / 100);
      if (progress < 1) {
        rafRef.current = requestAnimationFrame(tickReveal);
      } else {
        rafRef.current = null;
        setMultiplier(truePoint);
        setHistory((prev) => [truePoint, ...prev].slice(0, 10));
      }
    };
    rafRef.current = requestAnimationFrame(tickReveal);
  }, []);

  const handleStart = () => {
    if (phase === 'running') return;
    if (bet <= 0 || bet > balance) return;
    if (!onDebit(bet)) return;

    stopLoops();
    hapticTap('medium');

    const nextCrash = generateCrashPoint();
    activeBetRef.current = bet;
    crashPointRef.current = nextCrash;
    autoCashoutRef.current = parsedAutoCashout;
    cashedRef.current = false;
    settledRef.current = false;

    setCrashPoint(nextCrash);
    setCashedAt(null);
    setMultiplier(1.0);
    setBanner(null);
    setPhase('running');

    // Instant 1.00x bust edge case
    if (nextCrash <= 1.0) {
      settledRef.current = true;
      setPhase('crashed');
      setMultiplier(1.0);
      setHistory((prev) => [1.0, ...prev].slice(0, 10));
      setBanner({
        kind: 'loss',
        text: `Облава на 1.00× · −${formatUsd(bet)}`,
      });
      hapticNotify('error');
      onCreditRef.current(0, { netProfit: -bet });
      return;
    }

    startTimeRef.current = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTimeRef.current;
      const cur = crashMultiplierAtElapsed(elapsed);

      if (autoCashoutRef.current !== null && !cashedRef.current && cur >= autoCashoutRef.current && autoCashoutRef.current <= crashPointRef.current) {
        executeCashout(autoCashoutRef.current);
        return;
      }

      if (cur >= crashPointRef.current) {
        rafRef.current = null;
        setMultiplier(crashPointRef.current);
        if (!settledRef.current) {
          settledRef.current = true;
          setPhase('crashed');
          setHistory((prev) => [crashPointRef.current, ...prev].slice(0, 10));
          setBanner({
            kind: 'loss',
            text: `Облава на ${crashPointRef.current.toFixed(2)}× · −${formatUsd(activeBetRef.current)}`,
          });
          hapticNotify('error');
          onCreditRef.current(0, { netProfit: -activeBetRef.current });
        }
        return;
      }

      setMultiplier(cur);
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
  };

  // Build smooth SVG curve path normalized to current multiplier
  const svgGraph = useMemo(() => {
    const w = 320;
    const h = 152;
    const padX = 14;
    const padY = 16;
    const maxY = Math.max(2.2, multiplier * 1.18);
    const steps = 28;
    const progress =
      phase === 'idle' ? 0 : Math.min(1, Math.log(Math.max(1, multiplier)) / Math.log(Math.max(2.2, maxY)));
    const endX = padX + (w - padX * 2) * Math.max(0.06, progress);

    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = padX + (endX - padX) * t;
      const yMult = 1 + (multiplier - 1) * Math.pow(t, 1.75);
      const yNorm = (yMult - 1) / (maxY - 1);
      const y = h - padY - yNorm * (h - padY * 2);
      pts.push({ x, y });
    }

    const linePath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L ${pts[pts.length - 1].x.toFixed(1)} ${(h - padY).toFixed(1)} L ${padX} ${(h - padY).toFixed(1)} Z`;
    const tip = pts[pts.length - 1];

    return { w, h, padY, linePath, areaPath, tip };
  }, [multiplier, phase]);

  const currentPayout = Math.round(activeBetRef.current * multiplier);
  const isLocked = phase === 'running';
  const strokeColor =
    phase === 'crashed'
      ? 'var(--danger)'
      : phase === 'cashed'
      ? 'var(--success)'
      : 'var(--warning)';

  return (
    <div data-testid="casino-game-crash" className="space-y-3">
      {/* Last 10 Multipliers History Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        {history.map((m, idx) => {
          const color =
            m >= 5
              ? 'var(--rarity-epic)'
              : m >= 1.5
              ? 'var(--success)'
              : 'var(--ink-muted)';
          return (
            <span
              key={`${m}-${idx}`}
              className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] font-mono-num text-[11px] font-bold whitespace-nowrap shrink-0"
              style={{ color }}
            >
              {m.toFixed(2)}×
            </span>
          );
        })}
      </div>

      {/* Live Exponential SVG Chart Stage */}
      <div
        className={`relative rounded-2xl border bg-[var(--surface)] overflow-hidden transition-colors ${
          phase === 'crashed'
            ? 'border-[var(--danger)]/70'
            : phase === 'cashed'
            ? 'border-[var(--success)]/70'
            : 'border-[var(--border)]'
        }`}
      >
        <svg
          viewBox={`0 0 ${svgGraph.w} ${svgGraph.h}`}
          className="w-full h-[168px] block select-none"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="crashAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={strokeColor} stopOpacity="0.32" />
              <stop offset="100%" stopColor={strokeColor} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Subtle Horizontal Grid Hairlines */}
          {[0.25, 0.5, 0.75].map((ratio) => {
            const y = svgGraph.padY + (svgGraph.h - svgGraph.padY * 2) * ratio;
            return (
              <line
                key={ratio}
                x1={10}
                x2={svgGraph.w - 10}
                y1={y}
                y2={y}
                stroke="var(--border)"
                strokeDasharray="3 4"
                strokeWidth="1"
              />
            );
          })}

          {phase !== 'idle' && (
            <>
              <path d={svgGraph.areaPath} fill="url(#crashAreaGrad)" />
              <path
                d={svgGraph.linePath}
                fill="none"
                stroke={strokeColor}
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <circle
                cx={svgGraph.tip.x}
                cy={svgGraph.tip.y}
                r="5"
                fill={strokeColor}
                stroke="var(--surface)"
                strokeWidth="2"
              />
            </>
          )}
        </svg>

        {/* Center Multiplier Readout */}
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
          <div
            data-testid="crash-multiplier-value"
            className="font-mono-num text-4xl font-bold tracking-tight drop-shadow-sm"
            style={{
              color:
                phase === 'crashed'
                  ? 'var(--danger)'
                  : phase === 'cashed'
                  ? 'var(--success)'
                  : 'var(--ink)',
            }}
          >
            {multiplier.toFixed(2)}×
          </div>
          <div className="mt-1 text-xs font-medium text-[var(--ink-secondary)]">
            {phase === 'idle' && 'Укажите взнос и успейте уйти до облавы'}
            {phase === 'running' && (
              <span className="inline-flex items-center gap-1 text-[var(--warning)] font-semibold">
                <TrendingUp className="w-3.5 h-3.5" /> В бегах · забрать {formatUsd(currentPayout)}
              </span>
            )}
            {phase === 'cashed' && cashedAt !== null && (
              <span className="text-[var(--success)] font-semibold">
                Забрано на {cashedAt.toFixed(2)}× (облава на {crashPoint.toFixed(2)}×)
              </span>
            )}
            {phase === 'crashed' && (
              <span className="inline-flex items-center gap-1 text-[var(--danger)] font-semibold">
                <ShieldAlert className="w-3.5 h-3.5" /> Облава накрыла точку!
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Outcome Banner */}
      {banner && (
        <div
          data-testid="crash-banner"
          className={`rounded-xl border px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 ${
            banner.kind === 'win'
              ? 'border-[var(--success)]/50 bg-[var(--success)]/12 text-[var(--success)]'
              : 'border-[var(--danger)]/50 bg-[var(--danger)]/12 text-[var(--danger)]'
          }`}
        >
          <span>{banner.text}</span>
          <Flame className="w-3.5 h-3.5 shrink-0" />
        </div>
      )}

      {/* Auto Cashout Row */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <label htmlFor="crash-auto-cashout" className="text-xs font-semibold text-[var(--ink)]">
            Автовывод
          </label>
          <div className="text-[10.5px] text-[var(--ink-muted)]">
            Необязательно (от 1.05×)
          </div>
        </div>
        <div className="relative flex items-center w-24 shrink-0">
          <input
            id="crash-auto-cashout"
            type="text"
            inputMode="decimal"
            disabled={isLocked}
            value={autoCashoutInput}
            onChange={(e) => setAutoCashoutInput(e.target.value.replace(/[^0-9.,]/g, ''))}
            placeholder="Выкл"
            className="w-full h-9 pl-2.5 pr-6 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-right font-mono-num text-xs font-bold text-[var(--ink)] disabled:opacity-50"
          />
          <span className="pointer-events-none absolute right-2.5 font-mono-num text-xs font-semibold text-[var(--ink-muted)]">
            ×
          </span>
        </div>
      </div>

      <BetControls bet={bet} onChangeBet={setBet} balance={balance} disabled={isLocked} />

      {/* Primary Action CTA */}
      {phase === 'running' ? (
        <button
          type="button"
          data-testid="crash-cashout-btn"
          onClick={() => executeCashout(multiplier)}
          className="w-full min-h-[48px] rounded-2xl bg-[var(--success)] text-[var(--success-ink)] text-sm font-bold inline-flex items-center justify-center gap-2 shadow-lg active:scale-[0.99] transition-transform"
        >
          <span>Забрать (+{formatUsd(currentPayout)})</span>
        </button>
      ) : (
        <button
          type="button"
          data-testid="crash-start-btn"
          disabled={bet <= 0 || bet > balance}
          onClick={handleStart}
          className="w-full min-h-[48px] rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-40 active:scale-[0.99] transition-transform"
        >
          <Play className="w-4 h-4 fill-current" />
          <span>Поехали</span>
        </button>
      )}
    </div>
  );
}
