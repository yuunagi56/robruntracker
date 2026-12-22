import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, PackageOpen, Zap } from 'lucide-react';
import { formatUsd, getRarityColorVar } from '../../../data/catalog';
import { hapticNotify, hapticTap } from '../../../utils/telegram';
import { ItemIcon } from '../../ItemIcon';
import {
  CASE_TIERS,
  getCaseTierPool,
  rollCaseDrop,
  type BestCaseDrop,
  type CaseLootEntry,
  type CaseTierId,
} from '../casinoStorage';

interface LootCaseGameProps {
  balance: number;
  onDebit: (amount: number) => boolean;
  onCredit: (
    amount: number,
    meta: { netProfit: number; caseDrop?: BestCaseDrop }
  ) => void;
}

const STRIP_LEN = 42;
const WINNER_INDEX = 33;
const CARD_WIDTH = 86;
const CARD_GAP = 8;
const CARD_STEP = CARD_WIDTH + CARD_GAP;

function buildPreviewStrip(tierId: CaseTierId): CaseLootEntry[] {
  const pool = getCaseTierPool(tierId);
  const out: CaseLootEntry[] = [];
  for (let i = 0; i < 16; i++) {
    out.push(pool[i % pool.length]);
  }
  return out;
}

export function LootCaseGame({ balance, onDebit, onCredit }: LootCaseGameProps) {
  const [tierId, setTierId] = useState<CaseTierId>('street');
  const [fastMode, setFastMode] = useState(false);
  const [opening, setOpening] = useState(false);
  const [strip, setStrip] = useState<CaseLootEntry[]>(() => buildPreviewStrip('street'));
  const [offsetX, setOffsetX] = useState(0);
  const [useTransition, setUseTransition] = useState(false);
  const [lastDrop, setLastDrop] = useState<{ item: CaseLootEntry; cost: number } | null>(null);
  const [showOdds, setShowOdds] = useState(false);

  const viewportRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);
  const onCreditRef = useRef(onCredit);
  onCreditRef.current = onCredit;

  const activeTier = useMemo(
    () => CASE_TIERS.find((t) => t.id === tierId) ?? CASE_TIERS[0],
    [tierId]
  );

  const tierPool = useMemo(() => getCaseTierPool(tierId), [tierId]);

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

  const handleSelectTier = (next: CaseTierId) => {
    if (opening) return;
    hapticTap('light');
    setTierId(next);
    setUseTransition(false);
    setOffsetX(0);
    setStrip(buildPreviewStrip(next));
    setLastDrop(null);
  };

  const finalizeDrop = useCallback((item: CaseLootEntry, cost: number) => {
    setOpening(false);
    setLastDrop({ item, cost });
    const netProfit = item.value - cost;
    if (netProfit >= 0) {
      hapticNotify('success');
    } else {
      hapticNotify('error');
    }
    onCreditRef.current(item.value, {
      netProfit,
      caseDrop: {
        itemId: item.id,
        nameRu: item.nameRu,
        rarity: item.rarity,
        value: item.value,
      },
    });
  }, []);

  const handleOpenCase = () => {
    if (opening) return;
    if (balance < activeTier.price) return;
    if (!onDebit(activeTier.price)) return;

    clearTimers();
    hapticTap('medium');

    const winner = rollCaseDrop(activeTier.id);
    const cost = activeTier.price;

    if (fastMode) {
      const quickStrip = Array.from({ length: 12 }, (_, idx) =>
        idx === 5 ? winner : rollCaseDrop(activeTier.id)
      );
      const viewportW = viewportRef.current?.clientWidth || 320;
      const snapX = -(5 * CARD_STEP + CARD_WIDTH / 2 - viewportW / 2);
      setStrip(quickStrip);
      setUseTransition(false);
      setOffsetX(snapX);
      finalizeDrop(winner, cost);
      return;
    }

    const nextStrip = Array.from({ length: STRIP_LEN }, (_, idx) =>
      idx === WINNER_INDEX ? winner : rollCaseDrop(activeTier.id)
    );
    const viewportW = viewportRef.current?.clientWidth || 320;
    const jitter = (Math.random() - 0.5) * (CARD_WIDTH * 0.52);
    const targetX = -(WINNER_INDEX * CARD_STEP + CARD_WIDTH / 2 + jitter - viewportW / 2);

    setOpening(true);
    setLastDrop(null);
    setStrip(nextStrip);
    setUseTransition(false);
    setOffsetX(0);

    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = requestAnimationFrame(() => {
        setUseTransition(true);
        setOffsetX(targetX);
      });
    });

    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      finalizeDrop(winner, cost);
    }, 4050);
  };

  const canAfford = balance >= activeTier.price;

  return (
    <div data-testid="casino-game-cases" className="space-y-3">
      {/* 3 Case Tier Tabs */}
      <div className="grid grid-cols-3 gap-1.5">
        {CASE_TIERS.map((t) => {
          const active = t.id === tierId;
          return (
            <button
              key={t.id}
              type="button"
              data-testid={`case-tier-${t.id}`}
              disabled={opening}
              onClick={() => handleSelectTier(t.id)}
              className={`rounded-xl border px-2 py-2 flex flex-col items-center justify-center gap-0.5 text-center transition-colors disabled:opacity-50 ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)]'
              }`}
            >
              <span className="text-[11px] font-bold leading-tight whitespace-nowrap">
                {t.shortName}
              </span>
              <span
                className={`font-mono-num text-[10px] font-semibold whitespace-nowrap ${
                  active ? 'opacity-85' : 'text-[var(--ink-muted)]'
                }`}
              >
                {formatUsd(t.price)}
              </span>
            </button>
          );
        })}
      </div>

      {/* Selected Case Header + Fast Toggle */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <ItemIcon
            id={activeTier.iconId}
            alt={activeTier.nameRu}
            size="sm"
            rarity={
              activeTier.id === 'federal'
                ? 'Экзотический'
                : activeTier.id === 'contraband'
                ? 'Легендарный'
                : 'Эпический'
            }
          />
          <div className="min-w-0 flex-1">
            <div className="text-xs sm:text-sm font-bold text-[var(--ink)] leading-tight">
              {activeTier.nameRu}
            </div>
            <div className="text-[10.5px] text-[var(--ink-muted)] leading-snug mt-0.5">
              {activeTier.subtitle}
            </div>
          </div>
        </div>
        <button
          type="button"
          data-testid="case-fast-toggle"
          aria-pressed={fastMode}
          disabled={opening}
          onClick={() => {
            hapticTap('light');
            setFastMode((v) => !v);
          }}
          className={`h-8 px-2.5 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
            fastMode
              ? 'border-[var(--warning)] bg-[var(--warning)]/15 text-[var(--warning)]'
              : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)]'
          }`}
        >
          <Zap className="w-3 h-3" />
          <span>Быстро</span>
        </button>
      </div>

      {/* Horizontal Loot Case Roulette Strip */}
      <div className="relative rounded-2xl border border-[var(--border)] bg-[var(--surface)] py-3.5 overflow-hidden">
        {/* Center Vertical Pointer */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-1 left-1/2 -translate-x-1/2 z-20 flex flex-col items-center justify-between"
        >
          <div className="w-0 h-0 border-l-[6px] border-r-[6px] border-t-[8px] border-l-transparent border-r-transparent border-t-[var(--warning)]" />
          <div className="w-0.5 flex-1 bg-[var(--warning)]/85" />
          <div className="w-0 h-0 border-l-[6px] border-r-[6px] border-b-[8px] border-l-transparent border-r-transparent border-b-[var(--warning)]" />
        </div>

        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 left-0 w-9 z-10 bg-gradient-to-r from-[var(--surface)] to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0 w-9 z-10 bg-gradient-to-l from-[var(--surface)] to-transparent"
        />

        <div ref={viewportRef} className="w-full overflow-hidden">
          <div
            className="flex items-stretch will-change-transform"
            style={{
              gap: `${CARD_GAP}px`,
              transform: `translate3d(${offsetX}px, 0, 0)`,
              transition: useTransition
                ? 'transform 3.95s cubic-bezier(0.11, 0.82, 0.16, 1)'
                : 'none',
            }}
          >
            {strip.map((entry, idx) => {
              const rColor = getRarityColorVar(entry.rarity);
              return (
                <div
                  key={`${entry.id}_${idx}`}
                  className="shrink-0 rounded-xl border bg-[var(--bg)] p-1.5 flex flex-col items-center justify-between text-center select-none"
                  style={{
                    width: `${CARD_WIDTH}px`,
                    height: '96px',
                    borderColor: `color-mix(in srgb, ${rColor} 55%, var(--border))`,
                    boxShadow: `inset 0 -18px 20px -14px color-mix(in srgb, ${rColor} 28%, transparent)`,
                  }}
                >
                  <ItemIcon
                    id={entry.id}
                    alt={entry.nameRu}
                    size="sm"
                    rarity={entry.rarity}
                    eager={idx < 10 || Math.abs(idx - WINNER_INDEX) <= 3}
                    className="!w-11 !h-11"
                  />
                  <div className="w-full text-[9.5px] font-semibold text-[var(--ink)] leading-tight line-clamp-2">
                    {entry.nameRu}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Dropped Item Result Card */}
      {lastDrop && (
        <div
          data-testid="case-result-card"
          className="rounded-2xl border bg-[var(--surface)] p-3 flex items-center gap-3 animate-node-reveal"
          style={{
            borderColor: `color-mix(in srgb, ${getRarityColorVar(lastDrop.item.rarity)} 65%, var(--border))`,
          }}
        >
          <ItemIcon
            id={lastDrop.item.id}
            alt={lastDrop.item.nameRu}
            size="lg"
            rarity={lastDrop.item.rarity}
            eager
          />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-[var(--ink)] leading-snug break-words">
              {lastDrop.item.nameRu}
            </div>
            <div
              className="text-[11px] font-semibold mt-0.5"
              style={{ color: getRarityColorVar(lastDrop.item.rarity) }}
            >
              {lastDrop.item.rarity}
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 font-mono-num text-xs">
              <span className="font-bold text-[var(--ink)] whitespace-nowrap">
                Скупщик: {formatUsd(lastDrop.item.value)}
              </span>
              <span
                className="font-bold whitespace-nowrap"
                style={{
                  color:
                    lastDrop.item.value - lastDrop.cost >= 0
                      ? 'var(--success)'
                      : 'var(--danger)',
                }}
              >
                {lastDrop.item.value - lastDrop.cost >= 0 ? '+' : '−'}
                {formatUsd(Math.abs(lastDrop.item.value - lastDrop.cost))}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Open Case CTA */}
      <button
        type="button"
        data-testid="case-open-btn"
        disabled={opening || !canAfford}
        onClick={handleOpenCase}
        className="w-full min-h-[48px] rounded-2xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-40 active:scale-[0.99] transition-transform"
      >
        <PackageOpen className="w-4 h-4" />
        <span>
          {opening
            ? 'Вскрываем груз...'
            : canAfford
            ? `Вскрыть за ${formatUsd(activeTier.price)}`
            : `Нужно ${formatUsd(activeTier.price)}`}
        </span>
      </button>

      {/* Collapsible «Что может выпасть» Drop Table */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
        <button
          type="button"
          data-testid="case-odds-toggle"
          aria-expanded={showOdds}
          onClick={() => {
            hapticTap('light');
            setShowOdds((v) => !v);
          }}
          className="w-full px-3 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-[var(--ink)]"
        >
          <span>Что может выпасть ({tierPool.length} предм.)</span>
          {showOdds ? (
            <ChevronUp className="w-4 h-4 text-[var(--ink-muted)]" />
          ) : (
            <ChevronDown className="w-4 h-4 text-[var(--ink-muted)]" />
          )}
        </button>

        {showOdds && (
          <div className="px-3 pb-3 pt-1 border-t border-[var(--border)] space-y-2.5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
              {activeTier.weights.map((w) => (
                <span key={w.rarity} className="inline-flex items-center gap-1 whitespace-nowrap">
                  <span
                    className="font-semibold"
                    style={{ color: getRarityColorVar(w.rarity) }}
                  >
                    {w.rarity}
                  </span>
                  <span className="font-mono-num text-[var(--ink-muted)]">
                    {w.chancePct}%
                  </span>
                </span>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5 max-h-[210px] overflow-y-auto pr-0.5">
              {tierPool.slice(0, 24).map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-1.5 flex items-center gap-2 min-w-0"
                >
                  <ItemIcon
                    id={item.id}
                    alt={item.nameRu}
                    size="xs"
                    rarity={item.rarity}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[11px] font-semibold text-[var(--ink)] truncate">
                      {item.nameRu}
                    </div>
                    <div className="font-mono-num text-[10px] text-[var(--ink-muted)] whitespace-nowrap">
                      {formatUsd(item.value)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
