import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  History,
  Minus,
  Plus,
  RotateCcw,
  Shield,
  ShoppingBag,
  Target,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  DECODER_TIERS,
  RAID_BUILDINGS,
  formatDecodersCompact,
  formatUsd,
  getDecoderSpentCost,
  getOptimalDecodersByMode,
  getRarityColorVar,
} from '../data/catalog';
import type { DecoderOptimizeMode, RaidBuildingSpec, RaidLogEntry } from '../types';
import {
  BUNKER_DEFENSE_BONUS,
  computeDecoderSummary,
  computeTargetDefense,
  computeTargetRemaining,
  type DecoderCounts,
  type DefensePreset,
} from '../utils/raidMath';
import { copyToClipboard, hapticNotify, hapticTap } from '../utils/telegram';
import { BottomSheet } from './BottomSheet';
import { ItemIcon } from './ItemIcon';

const STORAGE_LOG_KEY = 'robrun_raid_logs_v1';
const STORAGE_DECODER_COUNTS_KEY = 'robrun_decoder_counts_v2';
const STORAGE_TARGET_STATE_KEY = 'robrun_raid_target_v1';

type RaidSubMode = 'breach' | 'journal';
type BreachCalcMode = 'target' | 'free';

const DEFENSE_PRESETS: { key: DefensePreset; label: string }[] = [
  { key: '0', label: '0%' },
  { key: '25', label: '25%' },
  { key: '50', label: '50%' },
  { key: '100', label: '100%' },
  { key: 'custom', label: 'Своё' },
];

const BUILDING_CATEGORIES: RaidBuildingSpec['category'][] = ['Жильё', 'Постройки', 'Заборы'];

const TIER_POINTS = [
  DECODER_TIERS[0].points,
  DECODER_TIERS[1].points,
  DECODER_TIERS[2].points,
] as const;

const TIER_COSTS = [
  DECODER_TIERS[0].estCost,
  DECODER_TIERS[1].estCost,
  DECODER_TIERS[2].estCost,
] as const;

interface SavedTargetState {
  calcMode: BreachCalcMode;
  buildingId: string;
  preset: DefensePreset;
  customDefense: number;
  nearBunker: boolean;
  optimizeMode: DecoderOptimizeMode;
}

interface RaidCounterProps {
  onAddToLoadout: (items: Record<string, number>, label: string) => void;
  onBurnedCostChange: (cost: number) => void;
}

function readSavedTargetState(): SavedTargetState {
  const fallback: SavedTargetState = {
    calcMode: 'target',
    buildingId: 'home_2',
    preset: '0',
    customDefense: 15,
    nearBunker: false,
    optimizeMode: 'slots',
  };
  try {
    const saved = localStorage.getItem(STORAGE_TARGET_STATE_KEY);
    if (!saved) return fallback;
    const parsed = JSON.parse(saved) as Partial<SavedTargetState>;
    const validBuilding = RAID_BUILDINGS.some((b) => b.id === parsed.buildingId)
      ? parsed.buildingId!
      : fallback.buildingId;
    const validPreset: DefensePreset =
      parsed.preset && ['0', '25', '50', '100', 'custom'].includes(parsed.preset)
        ? parsed.preset
        : fallback.preset;
    return {
      calcMode: parsed.calcMode === 'free' ? 'free' : 'target',
      buildingId: validBuilding,
      preset: validPreset,
      customDefense: Math.max(1, Math.min(999, Number(parsed.customDefense) || 15)),
      nearBunker: Boolean(parsed.nearBunker),
      optimizeMode: parsed.optimizeMode === 'cheap' ? 'cheap' : 'slots',
    };
  } catch {
    return fallback;
  }
}

export function RaidCounter({ onAddToLoadout, onBurnedCostChange }: RaidCounterProps) {
  const [mode, setMode] = useState<RaidSubMode>('breach');
  const [targetState, setTargetState] = useState<SavedTargetState>(readSavedTargetState);
  const [buildingSheetOpen, setBuildingSheetOpen] = useState(false);

  const [counts, setCounts] = useState<DecoderCounts>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_DECODER_COUNTS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<DecoderCounts>;
        return {
          d1: Math.max(0, Math.min(999, Number(parsed.d1) || 0)),
          d2: Math.max(0, Math.min(999, Number(parsed.d2) || 0)),
          d3: Math.max(0, Math.min(999, Number(parsed.d3) || 0)),
        };
      }
    } catch {
      // ignore
    }
    return { d1: 0, d2: 0, d3: 0 };
  });
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [undoBanner, setUndoBanner] = useState<{
    message: string;
    prevCounts: DecoderCounts;
    savedLogId?: string;
  } | null>(null);

  useEffect(() => {
    if (!undoBanner) return;
    const timer = window.setTimeout(() => setUndoBanner(null), 6000);
    return () => window.clearTimeout(timer);
  }, [undoBanner]);

  const [raidLogs, setRaidLogs] = useState<RaidLogEntry[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_LOG_KEY);
      return saved ? (JSON.parse(saved) as RaidLogEntry[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_TARGET_STATE_KEY, JSON.stringify(targetState));
    } catch {
      // ignore
    }
  }, [targetState]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DECODER_COUNTS_KEY, JSON.stringify(counts));
    } catch {
      // ignore
    }
  }, [counts]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LOG_KEY, JSON.stringify(raidLogs.slice(0, 30)));
    } catch {
      // ignore
    }
  }, [raidLogs]);

  const selectedBuilding = useMemo(
    () => RAID_BUILDINGS.find((b) => b.id === targetState.buildingId) ?? RAID_BUILDINGS[1],
    [targetState.buildingId]
  );

  const targetDefense = useMemo(
    () =>
      computeTargetDefense(
        selectedBuilding,
        targetState.preset,
        targetState.customDefense,
        targetState.nearBunker
      ),
    [selectedBuilding, targetState.preset, targetState.customDefense, targetState.nearBunker]
  );

  const decoderTotals = useMemo(
    () => computeDecoderSummary(counts, TIER_POINTS, TIER_COSTS),
    [counts]
  );

  const targetProgress = useMemo(
    () => computeTargetRemaining(targetDefense, decoderTotals.totalPoints),
    [targetDefense, decoderTotals.totalPoints]
  );

  const optimalFinish = useMemo(
    () => getOptimalDecodersByMode(targetProgress.remaining, targetState.optimizeMode),
    [targetProgress.remaining, targetState.optimizeMode]
  );

  useEffect(() => {
    onBurnedCostChange(decoderTotals.totalCost);
  }, [decoderTotals.totalCost, onBurnedCostChange]);

  const setDecoderCount = (key: keyof DecoderCounts, raw: number) => {
    const clamped = Math.max(0, Math.min(999, Math.floor(raw) || 0));
    setCounts((prev) => ({ ...prev, [key]: clamped }));
  };

  const stepDecoderCount = (key: keyof DecoderCounts, delta: number) => {
    hapticTap('light');
    setCounts((prev) => ({
      ...prev,
      [key]: Math.max(0, Math.min(999, prev[key] + delta)),
    }));
  };

  const handleResetDecoders = () => {
    if (decoderTotals.totalPieces === 0) return;
    hapticTap('medium');
    setUndoBanner({
      message: 'Счётчики декодеров сброшены',
      prevCounts: { ...counts },
    });
    setCounts({ d1: 0, d2: 0, d3: 0 });
  };

  const handleUndo = () => {
    if (!undoBanner) return;
    hapticTap('medium');
    setCounts(undoBanner.prevCounts);
    if (undoBanner.savedLogId) {
      const targetId = undoBanner.savedLogId;
      setRaidLogs((prev) => prev.filter((x) => x.id !== targetId));
    }
    setUndoBanner(null);
  };

  const handleSendOptimalToLoadout = () => {
    if (optimalFinish.totalPieces === 0) return;
    const items: Record<string, number> = {};
    if (optimalFinish.d3 > 0) items.decoder_3 = optimalFinish.d3;
    if (optimalFinish.d2 > 0) items.decoder_2 = optimalFinish.d2;
    if (optimalFinish.d1 > 0) items.decoder_1 = optimalFinish.d1;
    onAddToLoadout(
      items,
      `${selectedBuilding.nameRu} (${targetProgress.remaining} очк.): ${formatDecodersCompact(
        optimalFinish.d3,
        optimalFinish.d2,
        optimalFinish.d1
      )}`
    );
  };

  const handleSendDecodersToLoadout = () => {
    const items: Record<string, number> = {};
    if (counts.d3 > 0) items.decoder_3 = counts.d3;
    if (counts.d2 > 0) items.decoder_2 = counts.d2;
    if (counts.d1 > 0) items.decoder_1 = counts.d1;
    if (Object.keys(items).length === 0) return;
    onAddToLoadout(
      items,
      `Декодеры (${decoderTotals.totalPoints} очк.): ${formatDecodersCompact(
        counts.d3,
        counts.d2,
        counts.d1
      )}`
    );
  };

  const handleSaveRaidLog = () => {
    if (decoderTotals.totalPieces === 0) return;
    hapticNotify('success');
    const isTarget = targetState.calcMode === 'target';
    const entryId = `${Date.now()}`;
    const entry: RaidLogEntry = {
      id: entryId,
      buildingName: isTarget
        ? `${selectedBuilding.nameRu}${targetState.nearBunker ? ' (+Бункер)' : ''}`
        : `Рейд (${decoderTotals.totalPoints} очк.)`,
      targetDefense: isTarget ? targetDefense : decoderTotals.totalPoints,
      spentD1: counts.d1,
      spentD2: counts.d2,
      spentD3: counts.d3,
      spentCost: decoderTotals.totalCost,
      completed: isTarget ? targetProgress.breached : true,
      timestamp: Date.now(),
    };
    setUndoBanner({
      message: 'Запись сохранена в журнал',
      prevCounts: { ...counts },
      savedLogId: entryId,
    });
    setRaidLogs((prev) => [entry, ...prev].slice(0, 30));
    setCounts({ d1: 0, d2: 0, d3: 0 });
  };

  const handleCopyRaidPlan = async () => {
    const isTarget = targetState.calcMode === 'target';
    if (!isTarget && decoderTotals.totalPieces === 0) return;

    const lines: string[] = [];
    if (isTarget) {
      lines.push(
        `ROB RUN · Рейд: ${selectedBuilding.nameRu}${targetState.nearBunker ? ' (Бункер +3)' : ''}`
      );
      lines.push(`Цель защиты: ${targetDefense} очк.`);
      if (decoderTotals.totalPieces > 0) {
        lines.push(
          `Потрачено: ${formatDecodersCompact(counts.d3, counts.d2, counts.d1)} (−${decoderTotals.totalPoints} очк. · ≈ ${formatUsd(decoderTotals.totalCost)})`
        );
      }
      if (targetProgress.remaining > 0) {
        lines.push(
          `Осталось добить (${targetProgress.remaining} очк.): ${formatDecodersCompact(
            optimalFinish.d3,
            optimalFinish.d2,
            optimalFinish.d1
          )} · ${optimalFinish.slots} сл. · ≈ ${formatUsd(optimalFinish.estCost)}`
        );
      } else {
        lines.push('Статус: Цель пробита!');
      }
    } else {
      lines.push('ROB RUN · Декодеры');
      if (counts.d1 > 0) lines.push(`Декодер I: ${counts.d1} шт. (−${decoderTotals.pts1} очк.)`);
      if (counts.d2 > 0) lines.push(`Декодер II: ${counts.d2} шт. (−${decoderTotals.pts2} очк.)`);
      if (counts.d3 > 0) lines.push(`Декодер III: ${counts.d3} шт. (−${decoderTotals.pts3} очк.)`);
      lines.push(`Сносят защиты: ${decoderTotals.totalPoints} очк.`);
      lines.push(
        `Всего: ${decoderTotals.totalPieces} шт. (${decoderTotals.totalPieces} сл.) · ≈ ${formatUsd(decoderTotals.totalCost)}`
      );
    }

    const ok = await copyToClipboard(lines.join('\n'));
    if (ok) {
      hapticNotify('success');
      setCopiedId('raid-plan');
      setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const canSendSpentLoadout = decoderTotals.totalPieces > 0;
  const canCopy = decoderTotals.totalPieces > 0 || targetState.calcMode === 'target';

  const progressBase =
    targetState.calcMode === 'target'
      ? Math.max(targetDefense, decoderTotals.totalPoints, 1)
      : Math.max(decoderTotals.totalPoints, 1);

  return (
    <div className="space-y-3.5 pb-6">
      {/* Top Sub-tabs: Взлом | Журнал */}
      <div className="grid grid-cols-2 p-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
        <button
          type="button"
          onClick={() => {
            hapticTap('light');
            setMode('breach');
          }}
          className={`min-h-[40px] px-2 text-xs sm:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap ${
            mode === 'breach'
              ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
          }`}
        >
          Взлом
        </button>
        <button
          type="button"
          onClick={() => {
            hapticTap('light');
            setMode('journal');
          }}
          className={`min-h-[40px] px-2 text-xs sm:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap inline-flex items-center justify-center gap-1.5 ${
            mode === 'journal'
              ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
          }`}
        >
          <History className="w-3.5 h-3.5 shrink-0" />
          <span>Журнал{raidLogs.length > 0 ? ` · ${raidLogs.length}` : ''}</span>
        </button>
      </div>

      {mode === 'breach' && (
        <div className="space-y-3">
          {/* Mode Switcher: По цели | Свободный счёт */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                setTargetState((prev) => ({ ...prev, calcMode: 'target' }));
              }}
              className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                targetState.calcMode === 'target'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Target className="w-3.5 h-3.5 shrink-0" />
              <span>По цели</span>
            </button>
            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                setTargetState((prev) => ({ ...prev, calcMode: 'free' }));
              }}
              className={`min-h-[38px] px-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors ${
                targetState.calcMode === 'free'
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              <Shield className="w-3.5 h-3.5 shrink-0" />
              <span>Свободный счёт</span>
            </button>
          </div>

          {/* Target Building Selector + Bunker Toggle + Presets (in "По цели" mode) */}
          {targetState.calcMode === 'target' && (
            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    setBuildingSheetOpen(true);
                  }}
                  aria-label={`Выбрать цель рейда: ${selectedBuilding.nameRu}`}
                  className="min-w-0 flex-1 min-h-[48px] px-2.5 py-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] flex items-center justify-between gap-2 text-left transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <ItemIcon
                      id={selectedBuilding.iconId}
                      alt={selectedBuilding.nameRu}
                      size="xs"
                      eager
                    />
                    <div className="min-w-0">
                      <div className="text-xs sm:text-sm font-semibold text-[var(--ink)] truncate leading-tight">
                        {selectedBuilding.nameRu}
                      </div>
                      <div className="text-[11px] font-mono-num text-[var(--ink-muted)] whitespace-nowrap mt-0.5">
                        {selectedBuilding.baseDefense}–{selectedBuilding.maxDefense}&nbsp;очк.
                      </div>
                    </div>
                  </div>
                  <ChevronDown className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    setTargetState((prev) => ({ ...prev, nearBunker: !prev.nearBunker }));
                  }}
                  aria-pressed={targetState.nearBunker}
                  className={`min-h-[48px] px-3 rounded-2xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    targetState.nearBunker
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  Бункер +{BUNKER_DEFENSE_BONUS}
                </button>
              </div>

              {/* Defense Preset Strip: 0% / 25% / 50% / 100% / Своё */}
              <div className="grid grid-cols-5 gap-1.5">
                {DEFENSE_PRESETS.map((preset) => {
                  const active = targetState.preset === preset.key;
                  return (
                    <button
                      key={preset.key}
                      type="button"
                      onClick={() => {
                        hapticTap('light');
                        setTargetState((prev) => ({
                          ...prev,
                          preset: preset.key,
                          customDefense:
                            preset.key === 'custom' && prev.preset !== 'custom'
                              ? targetDefense
                              : prev.customDefense,
                        }));
                      }}
                      className={`min-h-[36px] px-1 rounded-xl border text-xs font-semibold font-mono-num whitespace-nowrap transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                          : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              {targetState.preset === 'custom' && (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 flex items-center justify-between gap-2">
                  <label
                    htmlFor="custom-target-defense"
                    className="text-xs font-medium text-[var(--ink-secondary)] whitespace-nowrap"
                  >
                    Защита цели (очк.):
                  </label>
                  <input
                    id="custom-target-defense"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={999}
                    value={targetState.customDefense}
                    onChange={(e) => {
                      const val = Math.max(1, Math.min(999, Number(e.target.value) || 1));
                      setTargetState((prev) => ({ ...prev, customDefense: val }));
                    }}
                    className="w-20 h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-center font-mono-num text-sm font-bold text-[var(--ink)]"
                  />
                </div>
              )}
            </div>
          )}

          {/* Readout Card (Target Mode or Free Counter Mode) */}
          <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 sm:p-4 space-y-3">
            {targetState.calcMode === 'target' ? (
              <>
                <div className="flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs text-[var(--ink-muted)]">
                      {targetProgress.breached ? 'Цель пробита!' : 'Осталось защиты'}
                    </div>
                    <div className="flex items-baseline gap-1.5 mt-1">
                      <span
                        className="font-display text-4xl sm:text-5xl font-bold font-mono-num tracking-tight leading-none"
                        style={{
                          color: targetProgress.breached ? 'var(--success)' : 'var(--ink)',
                        }}
                      >
                        {targetProgress.remaining}
                      </span>
                      <span className="text-xs sm:text-sm font-mono-num text-[var(--ink-muted)] whitespace-nowrap">
                        / {targetDefense}&nbsp;очк.
                      </span>
                    </div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <div className="text-[11px] text-[var(--ink-muted)]">Потрачено</div>
                    <div className="text-sm font-bold text-[var(--ink)] whitespace-nowrap">
                      {formatUsd(decoderTotals.totalCost)}
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 whitespace-nowrap">
                      {decoderTotals.totalPieces}&nbsp;шт. · −{decoderTotals.totalPoints}&nbsp;очк.
                    </div>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="h-2 w-full rounded-full bg-[var(--bg)] overflow-hidden flex">
                  {decoderTotals.pts1 > 0 && (
                    <div
                      className="h-full transition-all duration-150"
                      style={{
                        width: `${Math.min(100, (decoderTotals.pts1 / progressBase) * 100)}%`,
                        backgroundColor: 'var(--rarity-uncommon)',
                      }}
                    />
                  )}
                  {decoderTotals.pts2 > 0 && (
                    <div
                      className="h-full transition-all duration-150"
                      style={{
                        width: `${Math.min(100, (decoderTotals.pts2 / progressBase) * 100)}%`,
                        backgroundColor: 'var(--rarity-epic)',
                      }}
                    />
                  )}
                  {decoderTotals.pts3 > 0 && (
                    <div
                      className="h-full transition-all duration-150"
                      style={{
                        width: `${Math.min(100, (decoderTotals.pts3 / progressBase) * 100)}%`,
                        backgroundColor: 'var(--rarity-legendary)',
                      }}
                    />
                  )}
                </div>

                {/* Optimal Finish Recommendation */}
                <div className="pt-2.5 border-t border-[var(--border)] space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--ink-muted)] whitespace-nowrap">
                      Добить
                    </span>
                    <div className="inline-flex p-0.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          hapticTap('light');
                          setTargetState((prev) => ({ ...prev, optimizeMode: 'cheap' }));
                        }}
                        className={`min-h-[26px] px-2 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                          targetState.optimizeMode === 'cheap'
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        Дешевле ($)
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          hapticTap('light');
                          setTargetState((prev) => ({ ...prev, optimizeMode: 'slots' }));
                        }}
                        className={`min-h-[26px] px-2 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                          targetState.optimizeMode === 'slots'
                            ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                            : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                        }`}
                      >
                        Меньше слотов
                      </button>
                    </div>
                  </div>

                  {targetProgress.breached ? (
                    <div className="rounded-xl bg-[var(--bg)] border border-[var(--border)] px-3 py-2 text-xs font-semibold text-[var(--success)]">
                      Защита полностью снята — можно заходить.
                    </div>
                  ) : (
                    <div className="rounded-xl bg-[var(--bg)] border border-[var(--border)] px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-bold font-mono-num text-[var(--ink)] leading-snug">
                          {formatDecodersCompact(
                            optimalFinish.d3,
                            optimalFinish.d2,
                            optimalFinish.d1
                          )}
                        </div>
                        <div className="text-[11px] font-mono-num text-[var(--ink-muted)] mt-0.5 whitespace-nowrap">
                          ≈ {formatUsd(optimalFinish.estCost)} · {optimalFinish.slots}&nbsp;сл.
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleSendOptimalToLoadout}
                        className="min-h-[34px] px-2.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] font-semibold whitespace-nowrap shrink-0 inline-flex items-center gap-1 hover:opacity-90"
                      >
                        <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                        <span>Добить в закуп</span>
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="flex items-end justify-between gap-3">
                  <div>
                    <div className="text-xs text-[var(--ink-muted)]">Сносят защиты</div>
                    <div className="font-display text-4xl sm:text-5xl font-bold font-mono-num tracking-tight text-[var(--ink)] leading-none mt-1">
                      {decoderTotals.totalPoints}{' '}
                      <span className="text-sm sm:text-base font-normal text-[var(--ink-muted)]">
                        очк.
                      </span>
                    </div>
                  </div>
                  <div className="text-right font-mono-num shrink-0">
                    <div className="text-[11px] text-[var(--ink-muted)]">Стоимость</div>
                    <div className="text-sm font-bold text-[var(--ink)] whitespace-nowrap">
                      {formatUsd(decoderTotals.totalCost)}
                    </div>
                    <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 whitespace-nowrap">
                      {decoderTotals.totalPieces}&nbsp;шт. · {decoderTotals.totalPieces}&nbsp;сл.
                    </div>
                  </div>
                </div>

                {/* 3-color proportional contribution bar */}
                <div className="h-2 w-full rounded-full bg-[var(--bg)] overflow-hidden flex">
                  {decoderTotals.totalPoints > 0 && (
                    <>
                      {decoderTotals.pts1 > 0 && (
                        <div
                          className="h-full transition-all duration-150"
                          style={{
                            width: `${(decoderTotals.pts1 / decoderTotals.totalPoints) * 100}%`,
                            backgroundColor: 'var(--rarity-uncommon)',
                          }}
                        />
                      )}
                      {decoderTotals.pts2 > 0 && (
                        <div
                          className="h-full transition-all duration-150"
                          style={{
                            width: `${(decoderTotals.pts2 / decoderTotals.totalPoints) * 100}%`,
                            backgroundColor: 'var(--rarity-epic)',
                          }}
                        />
                      )}
                      {decoderTotals.pts3 > 0 && (
                        <div
                          className="h-full transition-all duration-150"
                          style={{
                            width: `${(decoderTotals.pts3 / decoderTotals.totalPoints) * 100}%`,
                            backgroundColor: 'var(--rarity-legendary)',
                          }}
                        />
                      )}
                    </>
                  )}
                </div>
              </>
            )}
          </section>

          {/* Direct Input for 3 Decoders — clean separation & rarity-colored titles */}
          <div className="space-y-2">
            {DECODER_TIERS.map((dec, idx) => {
              const tier = (idx + 1) as 1 | 2 | 3;
              const key = (tier === 1 ? 'd1' : tier === 2 ? 'd2' : 'd3') as keyof DecoderCounts;
              const qty = counts[key];
              const subPoints = qty * dec.points;
              const rarityColor = getRarityColorVar(dec.rarity);

              return (
                <div
                  key={dec.id}
                  data-testid={`decoder-card-${tier}`}
                  className={`rounded-2xl border p-2.5 sm:p-3 flex items-center justify-between gap-2 transition-colors ${
                    qty > 0
                      ? 'border-[var(--border-strong)] bg-[var(--surface-elevated)]'
                      : 'border-[var(--border)] bg-[var(--surface)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <ItemIcon id={dec.id} alt={dec.shortName} size="sm" rarity={dec.rarity} eager />
                    <div className="min-w-0 flex-1">
                      <div
                        className="text-sm font-bold leading-tight truncate"
                        style={{ color: rarityColor }}
                      >
                        {dec.shortName}
                      </div>
                      <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs font-mono-num text-[var(--ink-muted)] mt-0.5">
                        <span className="whitespace-nowrap">{dec.points}&nbsp;очк.</span>
                        <span aria-hidden="true">·</span>
                        <span className="whitespace-nowrap">{formatUsd(dec.estCost)}</span>
                      </div>
                      {qty > 0 && (
                        <div className="text-[11px] font-mono-num font-semibold text-[var(--ink)] mt-0.5 whitespace-nowrap">
                          Сносит: −{subPoints}&nbsp;очк.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Quantity Stepper + Editable Numeric Input */}
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Уменьшить ${dec.shortName}`}
                      disabled={qty <= 0}
                      onClick={() => stepDecoderCount(key, -1)}
                      className="w-8 h-9 sm:w-9 sm:h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--border-strong)] disabled:opacity-35 flex items-center justify-center text-[var(--ink)]"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={999}
                      aria-label={`Количество: ${dec.shortName}`}
                      value={qty === 0 ? '' : qty}
                      placeholder="0"
                      onChange={(e) => {
                        const val = e.target.value;
                        setDecoderCount(key, val === '' ? 0 : Number(val));
                      }}
                      className="w-10 h-9 sm:w-11 sm:h-10 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-center font-mono-num text-sm font-bold text-[var(--ink)] placeholder:text-[var(--ink-muted)] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                    />
                    <button
                      type="button"
                      aria-label={`Увеличить ${dec.shortName}`}
                      onClick={() => stepDecoderCount(key, 1)}
                      className="w-8 h-9 sm:w-9 sm:h-10 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] hover:opacity-90 flex items-center justify-center"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Undo Banner after saving to journal or resetting decoders */}
          {undoBanner && (
            <div
              role="status"
              data-testid="raid-undo-banner"
              className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 flex items-center justify-between gap-2"
            >
              <span className="text-xs font-medium text-[var(--ink)] truncate">
                {undoBanner.message}
              </span>
              <button
                type="button"
                onClick={handleUndo}
                className="min-h-[30px] px-2.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Undo2 className="w-3.5 h-3.5 shrink-0" />
                <span>Отменить</span>
              </button>
            </div>
          )}

          {/* Action Controls */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSendDecodersToLoadout}
              disabled={!canSendSpentLoadout}
              className="min-h-[44px] px-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] sm:text-xs font-semibold disabled:opacity-35 inline-flex items-center justify-center gap-1.5 hover:opacity-90 whitespace-nowrap"
            >
              <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
              <span>
                {targetState.calcMode === 'target' ? 'Потраченное в закуп' : 'В закуп'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleSaveRaidLog}
              disabled={decoderTotals.totalPieces === 0}
              className="min-h-[44px] px-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] text-xs sm:text-sm font-semibold text-[var(--ink)] disabled:opacity-35 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <History className="w-4 h-4 shrink-0" />
              <span>В журнал</span>
            </button>

            <button
              type="button"
              onClick={handleResetDecoders}
              disabled={decoderTotals.totalPieces === 0}
              className="min-h-[42px] px-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] disabled:opacity-35 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <RotateCcw className="w-3.5 h-3.5 shrink-0" />
              <span>Сброс</span>
            </button>

            <button
              type="button"
              onClick={handleCopyRaidPlan}
              disabled={!canCopy}
              className="min-h-[42px] px-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--ink)] disabled:opacity-35 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {copiedId === 'raid-plan' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[var(--success)] shrink-0" /> Готово
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 shrink-0" /> Скопировать
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {mode === 'journal' && (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-[var(--ink)]">Журнал рейдов</h2>
              <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                История сохранённых взломов и потраченных декодеров
              </p>
            </div>
            {raidLogs.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  hapticTap('medium');
                  setRaidLogs([]);
                }}
                className="text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--danger)]"
              >
                Очистить
              </button>
            )}
          </div>

          {raidLogs.length === 0 ? (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-8 text-center space-y-2">
              <div className="text-sm font-medium text-[var(--ink)]">Журнал пока пуст</div>
              <p className="text-xs text-[var(--ink-muted)]">
                Введите декодеры на вкладке «Взлом» и нажмите «В журнал».
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {raidLogs.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--ink)] leading-snug">
                      {log.buildingName}
                    </div>
                    <div className="text-xs text-[var(--ink-muted)] mt-0.5">
                      {new Date(log.timestamp).toLocaleString('ru-RU', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}{' '}
                      · {log.targetDefense} очк.
                    </div>
                    <div className="text-xs font-mono-num text-[var(--ink-secondary)] mt-1">
                      {formatDecodersCompact(log.spentD3, log.spentD2, log.spentD1)} ·{' '}
                      <span className="font-semibold text-[var(--ink)] whitespace-nowrap">
                        ≈{' '}
                        {formatUsd(
                          log.spentCost ??
                            getDecoderSpentCost(log.spentD1, log.spentD2, log.spentD3)
                        )}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Удалить запись"
                    onClick={() => {
                      hapticTap('light');
                      setRaidLogs((prev) => prev.filter((x) => x.id !== log.id));
                    }}
                    className="w-9 h-9 rounded-lg border border-[var(--border)] flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--danger)] shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Building Selector BottomSheet — all 12 buildings */}
      <BottomSheet
        open={buildingSheetOpen}
        onClose={() => setBuildingSheetOpen(false)}
        title="Выбор цели рейда"
        subtitle={`${RAID_BUILDINGS.length} построек · база и максимум с предохранителями`}
      >
        <div className="space-y-4">
          {BUILDING_CATEGORIES.map((category) => {
            const list = RAID_BUILDINGS.filter((b) => b.category === category);
            return (
              <div key={category} className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  {category}
                </div>
                <div className="space-y-2">
                  {list.map((b) => {
                    const active = b.id === selectedBuilding.id;
                    return (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => {
                          hapticTap('medium');
                          setTargetState((prev) => ({
                            ...prev,
                            buildingId: b.id,
                            customDefense:
                              prev.preset === 'custom' ? b.baseDefense : prev.customDefense,
                          }));
                          setBuildingSheetOpen(false);
                        }}
                        className={`w-full min-h-[58px] rounded-xl border p-2.5 flex items-center justify-between gap-2.5 text-left transition-colors ${
                          active
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <ItemIcon id={b.iconId} alt={b.nameRu} size="sm" />
                          <div className="min-w-0">
                            <div className="text-sm font-semibold text-[var(--ink)] truncate">
                              {b.nameRu}
                            </div>
                            <div className="text-xs text-[var(--ink-muted)] mt-0.5 whitespace-nowrap">
                              Слотов пред.: {b.fuseSlots}
                            </div>
                          </div>
                        </div>
                        <div className="text-right font-mono-num shrink-0">
                          <div className="text-xs sm:text-sm font-bold text-[var(--ink)] whitespace-nowrap">
                            {b.baseDefense}–{b.maxDefense}&nbsp;очк.
                          </div>
                          {active && (
                            <div className="text-[11px] font-semibold text-[var(--success)]">
                              Выбрано
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </BottomSheet>
    </div>
  );
}
