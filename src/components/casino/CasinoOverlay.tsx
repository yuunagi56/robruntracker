import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Disc3,
  Grid3x3,
  PackageOpen,
  Plus,
  RotateCcw,
  Spade,
  TrendingUp,
} from 'lucide-react';
import { formatUsd, getRarityColorVar } from '../../data/catalog';
import { hapticNotify, hapticTap } from '../../utils/telegram';
import { BottomSheet } from '../BottomSheet';
import { ItemIcon } from '../ItemIcon';
import {
  FREE_TOPUP_AMOUNT,
  FREE_TOPUP_THRESHOLD,
  INITIAL_FUN_BALANCE,
  applyRoundOutcome,
  loadCasinoState,
  saveCasinoState,
  type BestCaseDrop,
  type CasinoGameId,
  type CasinoState,
} from './casinoStorage';
import { BlackjackGame } from './games/BlackjackGame';
import { CrashGame } from './games/CrashGame';
import { LootCaseGame } from './games/LootCaseGame';
import { MinesGame } from './games/MinesGame';
import { RouletteGame } from './games/RouletteGame';

interface CasinoOverlayProps {
  onClose: () => void;
}

const CASINO_GAMES: {
  id: CasinoGameId;
  label: string;
  title: string;
  icon: typeof TrendingUp;
}[] = [
  { id: 'crash', label: 'Облава', title: 'Уход от облавы', icon: TrendingUp },
  { id: 'roulette', label: 'Барабан', title: 'Лента Лути-Бея', icon: Disc3 },
  { id: 'mines', label: 'Сейфы', title: 'Взлом сейфов', icon: Grid3x3 },
  { id: 'cases', label: 'Груз', title: 'Вскрытие груза', icon: PackageOpen },
  { id: 'blackjack', label: '21', title: 'Стол у Ленни', icon: Spade },
];

export function CasinoOverlay({ onClose }: CasinoOverlayProps) {
  const [state, setState] = useState<CasinoState>(() => loadCasinoState());
  const [activeGame, setActiveGame] = useState<CasinoGameId>('crash');
  const [statsOpen, setStatsOpen] = useState(false);
  const [resetDone, setResetDone] = useState(false);

  const balanceRef = useRef<number>(state.balance);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    balanceRef.current = state.balance;
    saveCasinoState(state);
  }, [state]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !statsOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, [onClose, statsOpen]);

  const handleDebit = useCallback((amount: number): boolean => {
    const clean = Math.round(amount);
    if (!Number.isFinite(clean) || clean <= 0) return false;
    if (balanceRef.current < clean) return false;
    balanceRef.current -= clean;
    setState((prev) => ({
      ...prev,
      balance: Math.max(0, prev.balance - clean),
    }));
    return true;
  }, []);

  const handleCredit = useCallback(
    (
      payout: number,
      meta: {
        netProfit: number;
        crashMultiplier?: number;
        caseDrop?: BestCaseDrop;
      }
    ) => {
      const cleanPayout = Math.max(0, Math.round(payout));
      balanceRef.current += cleanPayout;
      setState((prev) => {
        const withPayout: CasinoState = {
          ...prev,
          balance: prev.balance + cleanPayout,
        };
        return applyRoundOutcome(withPayout, meta);
      });
    },
    []
  );

  const handleFreeTopup = () => {
    if (state.balance >= FREE_TOPUP_THRESHOLD) return;
    hapticNotify('success');
    balanceRef.current += FREE_TOPUP_AMOUNT;
    setState((prev) => ({
      ...prev,
      balance: prev.balance + FREE_TOPUP_AMOUNT,
    }));
  };

  const handleResetBalance = () => {
    hapticNotify('success');
    balanceRef.current = INITIAL_FUN_BALANCE;
    setState((prev) => ({
      ...prev,
      balance: INITIAL_FUN_BALANCE,
    }));
    setResetDone(true);
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      setResetDone(false);
    }, 1800);
  };

  const handleSelectGame = (gameId: CasinoGameId) => {
    if (gameId === activeGame) return;
    hapticTap('light');
    setActiveGame(gameId);
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
  };

  const needsTopup = state.balance < FREE_TOPUP_THRESHOLD;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Мини-игры ROB RUN"
      data-testid="minigames-overlay"
      className="fixed inset-0 z-50 bg-[var(--bg)] text-[var(--ink)] flex flex-col overflow-hidden"
    >
      {/* Top Bar + Quick 5-Game Selector */}
      <header className="shrink-0 border-b border-[var(--border)] bg-[var(--tabbar-bg)] backdrop-blur-md pt-safe">
        <div className="max-w-xl mx-auto px-3 h-[54px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              data-testid="minigames-close-btn"
              onClick={() => {
                hapticTap('light');
                onClose();
              }}
              className="min-h-[38px] px-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink)] whitespace-nowrap shrink-0 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Назад</span>
            </button>
            <div className="min-w-0 hidden min-[350px]:block">
              <div className="text-xs font-bold text-[var(--ink)] leading-tight truncate">
                Мини-игры
              </div>
              <div className="text-[9.5px] text-[var(--ink-muted)] leading-tight truncate">
                Симулятор
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 min-w-0 shrink-0">
            <div className="text-right min-w-0">
              <div
                data-testid="minigames-balance"
                className="font-mono-num text-[15px] font-bold tracking-tight text-[var(--ink)] whitespace-nowrap leading-tight"
              >
                {formatUsd(state.balance)}
              </div>
              <div className="text-[9px] font-semibold uppercase tracking-wider text-[var(--ink-muted)] leading-none mt-0.5 whitespace-nowrap">
                Игровые фишки
              </div>
            </div>

            {needsTopup && (
              <button
                type="button"
                data-testid="minigames-topup-btn"
                onClick={handleFreeTopup}
                className="min-h-[34px] px-2 rounded-xl bg-[var(--success)] text-[var(--success-ink)] font-mono-num text-[11px] font-bold inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 active:scale-[0.97] transition-transform"
              >
                <Plus className="w-3 h-3" />
                <span>50k $</span>
              </button>
            )}

            <button
              type="button"
              data-testid="minigames-stats-btn"
              aria-label="Статистика мини-игр"
              onClick={() => {
                hapticTap('light');
                setResetDone(false);
                setStatsOpen(true);
              }}
              className="w-9 h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--ink)] shrink-0 transition-colors"
            >
              <BarChart3 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 5-Game Switcher */}
        <nav
          aria-label="Выбор мини-игры"
          className="max-w-xl mx-auto px-2.5 pb-2 grid grid-cols-5 gap-1"
        >
          {CASINO_GAMES.map((game) => {
            const Icon = game.icon;
            const active = activeGame === game.id;
            return (
              <button
                key={game.id}
                type="button"
                data-testid={`casino-tab-${game.id}`}
                aria-pressed={active}
                onClick={() => handleSelectGame(game.id)}
                className={`min-h-[44px] px-1 py-1.5 rounded-xl border flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" strokeWidth={active ? 2.2 : 1.8} />
                <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap leading-none">
                  {game.label}
                </span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Active Mini-Game Scroll Container */}
      <div
        ref={scrollContainerRef}
        className="flex-1 overflow-y-auto overscroll-contain"
      >
        <div className="max-w-xl mx-auto px-3.5 pt-3 pb-8 pb-safe">
          {activeGame === 'crash' && (
            <CrashGame
              key="crash"
              balance={state.balance}
              onDebit={handleDebit}
              onCredit={handleCredit}
            />
          )}
          {activeGame === 'roulette' && (
            <RouletteGame
              key="roulette"
              balance={state.balance}
              onDebit={handleDebit}
              onCredit={handleCredit}
            />
          )}
          {activeGame === 'mines' && (
            <MinesGame
              key="mines"
              balance={state.balance}
              onDebit={handleDebit}
              onCredit={handleCredit}
            />
          )}
          {activeGame === 'cases' && (
            <LootCaseGame
              key="cases"
              balance={state.balance}
              onDebit={handleDebit}
              onCredit={handleCredit}
            />
          )}
          {activeGame === 'blackjack' && (
            <BlackjackGame
              key="blackjack"
              balance={state.balance}
              onDebit={handleDebit}
              onCredit={handleCredit}
            />
          )}
        </div>
      </div>

      {/* Stats & Virtual Score Reset BottomSheet */}
      <BottomSheet
        open={statsOpen}
        onClose={() => setStatsOpen(false)}
        title="Статистика мини-игр"
        subtitle="Режим ожидания · виртуальные очки"
      >
        <div className="space-y-3.5" data-testid="minigames-stats-sheet">
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5">
              <div className="text-[10px] text-[var(--ink-muted)] leading-tight">Раундов</div>
              <div
                data-testid="minigames-stat-rounds"
                className="font-mono-num text-base font-bold text-[var(--ink)] mt-1"
              >
                {state.stats.roundsPlayed}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5">
              <div className="text-[10px] text-[var(--ink-muted)] leading-tight">Лучший плюс</div>
              <div className="font-mono-num text-sm font-bold text-[var(--success)] mt-1 truncate">
                {state.stats.bestWin > 0 ? `+${formatUsd(state.stats.bestWin)}` : '0 $'}
              </div>
            </div>
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5">
              <div className="text-[10px] text-[var(--ink-muted)] leading-tight">Макс. множ.</div>
              <div className="font-mono-num text-base font-bold text-[var(--warning)] mt-1">
                {state.stats.maxCrashMultiplier > 0
                  ? `${state.stats.maxCrashMultiplier.toFixed(2)}×`
                  : '—'}
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2">
            <div className="text-[11px] font-semibold text-[var(--ink-secondary)]">
              Самый дорогой дроп из груза
            </div>
            {state.stats.bestCaseDrop ? (
              <div className="flex items-center gap-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5">
                <ItemIcon
                  id={state.stats.bestCaseDrop.itemId}
                  alt={state.stats.bestCaseDrop.nameRu}
                  rarity={state.stats.bestCaseDrop.rarity}
                  size="lg"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[var(--ink)] truncate">
                    {state.stats.bestCaseDrop.nameRu}
                  </div>
                  <div className="flex items-center justify-between gap-2 mt-1">
                    <span
                      className="text-[10px] font-semibold"
                      style={{
                        color: `var(${getRarityColorVar(state.stats.bestCaseDrop.rarity)})`,
                      }}
                    >
                      {state.stats.bestCaseDrop.rarity}
                    </span>
                    <span className="font-mono-num text-xs font-bold text-[var(--ink)]">
                      {formatUsd(state.stats.bestCaseDrop.value)}
                    </span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="text-xs text-[var(--ink-muted)]">
                Откройте хотя бы один груз во вкладке «Груз», чтобы зафиксировать рекорд.
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="minigames-reset-btn"
            onClick={handleResetBalance}
            className="w-full min-h-[42px] px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--ink)] inline-flex items-center justify-center gap-1.5 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>
              {resetDone
                ? 'Игровые фишки сброшены до 100 000 $ ✓'
                : `Сбросить фишки до ${formatUsd(INITIAL_FUN_BALANCE)}`}
            </span>
          </button>

          <p className="text-[11px] text-[var(--ink-muted)] leading-snug text-center">
            Симулятор · без реальных денег. Виртуальные очки не влияют на расчёты трекера, цели вайпа и бэкапы.
          </p>
        </div>
      </BottomSheet>
    </div>
  );
}
