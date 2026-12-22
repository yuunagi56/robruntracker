import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  GitBranch,
  Layers,
  List,
  Lock,
  Pencil,
  RotateCcw,
  Search,
  ShoppingBag,
  Target,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  WEAPONS_BY_ID,
  formatUsd,
  formatUsdRange,
  getRarityColorVar,
  pluralizeRu,
} from '../data/catalog';
import {
  SUPPLY_META,
  SUPPLY_NODES,
  SUPPLY_NODES_BY_BRANCH,
  SUPPLY_NODES_BY_ID,
} from '../data/supplyCatalog';
import { isLightTheme } from '../data/themes';
import type { ResolvedThemeId, SupplyBranchId, SupplyNode, WipeGoalState } from '../types';
import {
  SUPPLY_BRANCHES,
  buildBranchGraphLayout,
  calculateMultiGoalCost,
  calculateUnlockPath,
  formatTraderTier,
  formatUsdCompact,
} from '../utils/supplyTree';
import { hapticTap } from '../utils/telegram';
import { BottomSheet } from './BottomSheet';
import { ItemIcon } from './ItemIcon';
import { SupplyNode3DViewer } from './SupplyNode3DViewer';

interface SupplyTreeProps {
  theme: ResolvedThemeId;
  unlockedIds: ReadonlySet<string>;
  setUnlockedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  wipeGoal: WipeGoalState;
  setWipeGoal: React.Dispatch<React.SetStateAction<WipeGoalState>>;
  onAddToLoadout?: (itemId: string, qty?: number) => void;
}

type ViewMode = 'graph' | 'list';
type TierFilter = 'all' | 0 | 1 | 2 | 3;

const TIER_OPTIONS: { value: TierFilter; label: string }[] = [
  { value: 'all', label: 'Все' },
  { value: 0, label: 'Старт' },
  { value: 1, label: 'Тир I' },
  { value: 2, label: 'Тир II' },
  { value: 3, label: 'Тир III' },
];

export function SupplyTree({
  theme,
  unlockedIds,
  setUnlockedIds,
  wipeGoal,
  setWipeGoal,
  onAddToLoadout,
}: SupplyTreeProps) {
  const [branchId, setBranchId] = useState<SupplyBranchId>('weapons');
  const [viewMode, setViewMode] = useState<ViewMode>('graph');
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [zoom, setZoom] = useState(0.92);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  // Wipe Goal banner UI state
  const [goalExpanded, setGoalExpanded] = useState<boolean>(true);
  const [editingSavings, setEditingSavings] = useState<boolean>(false);
  const [savingsInput, setSavingsInput] = useState<string>('');

  const graphScrollRef = useRef<HTMLDivElement | null>(null);

  const currentBranchMeta = useMemo(
    () => SUPPLY_BRANCHES.find((b) => b.id === branchId) ?? SUPPLY_BRANCHES[0],
    [branchId]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isGlobalSearch = normalizedQuery.length > 0;

  const branchNodes = SUPPLY_NODES_BY_BRANCH[branchId];

  const graphLayout = useMemo(
    () => buildBranchGraphLayout(branchNodes),
    [branchNodes]
  );

  const effectiveViewMode: ViewMode = isGlobalSearch ? 'list' : viewMode;

  // Tier match nodes inside current graph branch
  const tierMatchedGraphNodes = useMemo(() => {
    if (tierFilter === 'all') return graphLayout.nodes;
    return graphLayout.nodes
      .filter((item) => item.node.requiredTier === tierFilter)
      .sort((a, b) => a.x - b.x || a.y - b.y);
  }, [graphLayout.nodes, tierFilter]);

  // Smoothly scroll graph canvas to the selected tier's first matching node
  useEffect(() => {
    if (effectiveViewMode !== 'graph' || tierFilter === 'all') return;
    const scroller = graphScrollRef.current;
    if (!scroller || tierMatchedGraphNodes.length === 0) return;

    const target = tierMatchedGraphNodes[0];
    const centerX = (target.x + target.width / 2) * zoom;
    const centerY = (target.y + target.height / 2) * zoom;
    const maxLeft = Math.max(0, scroller.scrollWidth - scroller.clientWidth);
    const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const nextLeft = Math.max(0, Math.min(maxLeft, centerX - scroller.clientWidth / 2));
    const nextTop = Math.max(0, Math.min(maxTop, centerY - scroller.clientHeight / 2));

    scroller.scrollTo({ left: nextLeft, top: nextTop, behavior: 'smooth' });
  }, [tierFilter, branchId, effectiveViewMode, zoom, tierMatchedGraphNodes]);

  // Compute global stats
  const progressStats = useMemo(() => {
    let spentResearch = 0;
    const perBranch: Record<SupplyBranchId, number> = {
      weapons: 0,
      gear: 0,
      gadgets: 0,
      vehicles: 0,
      buildings: 0,
      furniture: 0,
      production: 0,
      documents: 0,
    };
    for (const id of unlockedIds) {
      const node = SUPPLY_NODES_BY_ID[id];
      if (!node) continue;
      spentResearch += node.researchCost;
      perBranch[node.branchId]++;
    }
    const pct =
      SUPPLY_NODES.length > 0
        ? Math.round((unlockedIds.size / SUPPLY_NODES.length) * 100)
        : 0;
    return {
      unlockedCount: unlockedIds.size,
      totalCount: SUPPLY_NODES.length,
      spentResearch,
      pct,
      perBranch,
    };
  }, [unlockedIds]);

  // Wipe Goal calculation
  const goalSummary = useMemo(
    () =>
      calculateMultiGoalCost(
        wipeGoal.nodeIds,
        SUPPLY_NODES_BY_ID,
        unlockedIds,
        wipeGoal.savedUsd
      ),
    [wipeGoal.nodeIds, wipeGoal.savedUsd, unlockedIds]
  );

  const goalIdSet = useMemo(() => new Set(wipeGoal.nodeIds), [wipeGoal.nodeIds]);

  const showGoalBanner = wipeGoal.nodeIds.length > 0 || wipeGoal.savedUsd > 0;

  const selectedNode: SupplyNode | null = selectedNodeId
    ? SUPPLY_NODES_BY_ID[selectedNodeId] ?? null
    : null;

  const selectedPath = useMemo(() => {
    if (!selectedNode) return null;
    return calculateUnlockPath(selectedNode.id, SUPPLY_NODES_BY_ID, unlockedIds);
  }, [selectedNode, unlockedIds]);

  const highlightedNodeIds = useMemo(() => {
    if (!selectedPath) return new Set<string>();
    return new Set(selectedPath.pathNodeIds);
  }, [selectedPath]);

  const highlightedEdgeIds = useMemo(() => {
    if (!selectedPath) return new Set<string>();
    const set = new Set<string>();
    const pathSet = new Set(selectedPath.pathNodeIds);
    for (const id of selectedPath.pathNodeIds) {
      const n = SUPPLY_NODES_BY_ID[id];
      if (!n) continue;
      for (const req of n.requires) {
        if (pathSet.has(req)) {
          set.add(`${req}->${id}`);
        }
      }
    }
    return set;
  }, [selectedPath]);

  // Filtered nodes for List mode or Global Search
  const listNodes = useMemo(() => {
    const source = isGlobalSearch ? SUPPLY_NODES : branchNodes;
    return source.filter((n) => {
      if (tierFilter !== 'all' && n.requiredTier !== tierFilter) return false;
      if (!normalizedQuery) return true;
      return (
        n.nameRu.toLowerCase().includes(normalizedQuery) ||
        n.nameEn.toLowerCase().includes(normalizedQuery) ||
        n.wikiCategory.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [isGlobalSearch, branchNodes, tierFilter, normalizedQuery]);

  const groupedListByTier = useMemo(() => {
    const tiers = [0, 1, 2, 3];
    return tiers
      .map((tier) => ({
        tier,
        label: formatTraderTier(tier),
        items: listNodes
          .filter((n) => n.requiredTier === tier)
          .sort(
            (a, b) =>
              a.researchCost - b.researchCost || a.nameRu.localeCompare(b.nameRu, 'ru')
          ),
      }))
      .filter((g) => g.items.length > 0);
  }, [listNodes]);

  const toggleNodeUnlock = (id: string) => {
    hapticTap('medium');
    setUnlockedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const unlockPathToNode = (id: string) => {
    const path = calculateUnlockPath(id, SUPPLY_NODES_BY_ID, unlockedIds);
    if (path.missingNodeIds.length === 0) return;
    hapticTap('heavy');
    setUnlockedIds((prev) => {
      const next = new Set(prev);
      for (const nodeId of path.missingNodeIds) {
        next.add(nodeId);
      }
      return next;
    });
  };

  const toggleNodeGoal = (id: string) => {
    hapticTap('medium');
    setWipeGoal((prev) => {
      const exists = prev.nodeIds.includes(id);
      if (exists) {
        return { ...prev, nodeIds: prev.nodeIds.filter((n) => n !== id) };
      }
      if (prev.nodeIds.length >= 3) return prev;
      return { ...prev, nodeIds: [...prev.nodeIds, id] };
    });
    setGoalExpanded(true);
  };

  const handleOpenNode = (node: SupplyNode) => {
    hapticTap('light');
    if (node.branchId !== branchId) {
      setBranchId(node.branchId);
    }
    setSelectedNodeId(node.id);
  };

  const handleAddNodeToLoadout = (node: SupplyNode) => {
    if (!onAddToLoadout) return;
    const targetId = node.weaponId || node.catalogItemId;
    if (!targetId) return;
    hapticTap('medium');
    onAddToLoadout(targetId, 1);
    setJustAddedId(node.id);
    window.setTimeout(() => {
      setJustAddedId((cur) => (cur === node.id ? null : cur));
    }, 1500);
  };

  const handleApplySavings = () => {
    const digits = savingsInput.replace(/[^\d]/g, '');
    const parsed = digits ? Math.min(999_999_999, parseInt(digits, 10)) : 0;
    hapticTap('medium');
    setWipeGoal((prev) => ({ ...prev, savedUsd: parsed }));
    setEditingSavings(false);
    setSavingsInput('');
  };

  const selectedWeaponStats = selectedNode?.weaponId
    ? WEAPONS_BY_ID[selectedNode.weaponId] ?? null
    : null;

  const isSelectedUnlocked = selectedNode ? unlockedIds.has(selectedNode.id) : false;
  const isSelectedGoal = selectedNode ? goalIdSet.has(selectedNode.id) : false;
  const canAddSelectedGoal =
    selectedNode !== null &&
    !isSelectedUnlocked &&
    (isSelectedGoal || wipeGoal.nodeIds.length < 3);

  return (
    <div className="space-y-3">
      {/* Header + Progress Summary */}
      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <GitBranch className="w-4 h-4 text-[var(--ink)] shrink-0" />
              <h2 className="font-display text-lg font-bold tracking-wide uppercase text-[var(--ink)] leading-tight">
                Дерево поставок
              </h2>
            </div>
            <p className="text-[11px] text-[var(--ink-muted)] mt-0.5">
              {SUPPLY_META.totalNodes}{' '}
              {pluralizeRu(SUPPLY_META.totalNodes, 'узел', 'узла', 'узлов')} · 8 веток · v
              {SUPPLY_META.gameVersion}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] p-0.5">
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setViewMode('graph');
                }}
                aria-label="Режим дерева"
                className={`h-7 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1 transition-colors ${
                  effectiveViewMode === 'graph'
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                Граф
              </button>
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setViewMode('list');
                }}
                aria-label="Режим списка"
                className={`h-7 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1 transition-colors ${
                  effectiveViewMode === 'list'
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                Список
              </button>
            </div>
          </div>
        </div>

        {/* Overall Progress Bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="text-[var(--ink-secondary)]">
              Изучено:{' '}
              <strong className="font-mono-num text-[var(--ink)]">
                {progressStats.unlockedCount} / {progressStats.totalCount}
              </strong>{' '}
              <span className="text-[var(--ink-muted)]">({progressStats.pct}%)</span>
            </span>
            <div className="flex items-center gap-2 shrink-0">
              {progressStats.spentResearch > 0 && (
                <span className="font-mono-num text-[11px] text-[var(--success)] font-semibold whitespace-nowrap">
                  {formatUsd(progressStats.spentResearch)}
                </span>
              )}
              {progressStats.unlockedCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('medium');
                    setUnlockedIds(new Set());
                  }}
                  title="Сбросить прогресс изучения"
                  aria-label="Сбросить прогресс изучения"
                  className="text-[11px] text-[var(--ink-muted)] hover:text-[var(--danger)] flex items-center gap-0.5 transition-colors"
                >
                  <RotateCcw className="w-3 h-3" />
                  Сброс
                </button>
              )}
            </div>
          </div>
          <div className="h-1.5 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
            <div
              className="h-full rounded-full bg-[var(--success)] transition-all duration-300"
              style={{
                width: `${Math.max(progressStats.pct, progressStats.unlockedCount > 0 ? 2 : 0)}%`,
              }}
            />
          </div>
        </div>
      </section>

      {/* Collapsible Wipe Goal («Цель на вайп») Banner */}
      {showGoalBanner && (
        <section
          data-testid="wipe-goal-banner"
          className="rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] overflow-hidden"
        >
          <button
            type="button"
            onClick={() => {
              hapticTap('light');
              setGoalExpanded((v) => !v);
            }}
            className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-left"
          >
            <div className="flex items-center gap-2 min-w-0">
              <Target className="w-4 h-4 text-[var(--warning)] shrink-0" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--ink)] flex items-center gap-1.5">
                  <span>Цель на вайп</span>
                  <span className="font-mono-num text-[10px] text-[var(--ink-muted)]">
                    {wipeGoal.nodeIds.length}/3
                  </span>
                </div>
                <div className="font-mono-num text-[11px] text-[var(--ink-secondary)] whitespace-nowrap">
                  {goalSummary.activeGoalIds.length === 0 && wipeGoal.nodeIds.length > 0
                    ? 'Все цели изучены ✓'
                    : goalSummary.activeGoalIds.length === 0
                    ? `Копилка: ${formatUsd(goalSummary.savedUsd)} · выберите цель`
                    : goalSummary.remainingUsd === 0
                    ? `Хватает на изучение! (${formatUsd(goalSummary.savedUsd)})`
                    : `Осталось нафармить: ${formatUsd(goalSummary.remainingUsd)}`}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {goalSummary.activeGoalIds.length > 0 && (
                <span className="font-mono-num text-[11px] font-bold text-[var(--warning)]">
                  {goalSummary.progressPct}%
                </span>
              )}
              {goalExpanded ? (
                <ChevronUp className="w-4 h-4 text-[var(--ink-muted)]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[var(--ink-muted)]" />
              )}
            </div>
          </button>

          {goalExpanded && (
            <div className="px-3.5 pb-3 pt-1 border-t border-[var(--border)] space-y-2.5">
              {/* Target chips */}
              {wipeGoal.nodeIds.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {wipeGoal.nodeIds.map((gid) => {
                    const node = SUPPLY_NODES_BY_ID[gid];
                    if (!node) return null;
                    const done = unlockedIds.has(gid);
                    return (
                      <div
                        key={gid}
                        className={`inline-flex items-center gap-1 pl-2 pr-1 py-1 rounded-xl border text-[11px] ${
                          done
                            ? 'border-[var(--success)]/50 bg-[var(--success)]/10 text-[var(--success)]'
                            : 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--ink)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenNode(node)}
                          className="font-medium truncate max-w-[165px]"
                        >
                          {node.nameRu}
                        </button>
                        {done && <Check className="w-3 h-3 shrink-0" />}
                        <button
                          type="button"
                          aria-label={`Убрать цель ${node.nameRu}`}
                          onClick={() => toggleNodeGoal(gid)}
                          className="w-5 h-5 rounded-lg flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--danger)]"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Progress bar + numbers */}
              <div className="space-y-1.5">
                <div className="h-2 rounded-full bg-[var(--surface-elevated)] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-300"
                    style={{
                      width: `${goalSummary.progressPct}%`,
                      backgroundColor:
                        goalSummary.remainingUsd === 0 && goalSummary.activeGoalIds.length > 0
                          ? 'var(--success)'
                          : 'var(--warning)',
                    }}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[11px] font-mono-num">
                  <span className="text-[var(--ink-secondary)]">
                    Накоплено:{' '}
                    <strong className="text-[var(--ink)]">{formatUsd(goalSummary.savedUsd)}</strong>
                  </span>
                  {goalSummary.activeGoalIds.length > 0 && (
                    <span className="text-[var(--ink-secondary)]">
                      Нужно ({goalSummary.missingNodeIds.length}{' '}
                      {pluralizeRu(goalSummary.missingNodeIds.length, 'узел', 'узла', 'узлов')}):{' '}
                      <strong className="text-[var(--ink)]">
                        {formatUsd(goalSummary.totalRequiredUsd)}
                      </strong>
                    </span>
                  )}
                </div>
              </div>

              {/* Savings editor controls */}
              {editingSavings ? (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={savingsInput}
                    onChange={(e) => setSavingsInput(e.target.value)}
                    placeholder={String(goalSummary.savedUsd)}
                    aria-label="Сумма в копилке в долларах"
                    className="flex-1 min-w-0 h-9 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] font-mono-num text-xs text-[var(--ink)]"
                  />
                  <button
                    type="button"
                    onClick={handleApplySavings}
                    className="h-9 px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold shrink-0"
                  >
                    Задать
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingSavings(false);
                      setSavingsInput('');
                    }}
                    aria-label="Отмена"
                    className="w-9 h-9 rounded-xl border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center text-[var(--ink-muted)] shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      hapticTap('light');
                      setSavingsInput(String(goalSummary.savedUsd));
                      setEditingSavings(true);
                    }}
                    className="h-8 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-[11px] font-medium text-[var(--ink-secondary)] hover:text-[var(--ink)] inline-flex items-center gap-1.5"
                  >
                    <Pencil className="w-3 h-3" />
                    Изменить копилку
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      hapticTap('medium');
                      setWipeGoal({ nodeIds: [], savedUsd: 0 });
                    }}
                    className="h-8 px-2.5 rounded-xl text-[11px] font-medium text-[var(--ink-muted)] hover:text-[var(--danger)] inline-flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Сбросить цель
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Branch Selector Chips */}
      <div className="-mx-3 px-3 overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 w-max pb-0.5">
          {SUPPLY_BRANCHES.map((branch) => {
            const active = !isGlobalSearch && branch.id === branchId;
            const totalInBranch = SUPPLY_NODES_BY_BRANCH[branch.id].length;
            const unlockedInBranch = progressStats.perBranch[branch.id];
            return (
              <button
                key={branch.id}
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setBranchId(branch.id);
                  if (searchQuery) setSearchQuery('');
                }}
                className={`h-9 px-3 rounded-xl border text-xs font-medium whitespace-nowrap flex items-center gap-1.5 transition-all ${
                  active
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)] border-[var(--accent)] shadow-sm'
                    : 'bg-[var(--surface)] text-[var(--ink-secondary)] border-[var(--border)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]'
                }`}
              >
                <span>{branch.shortLabel}</span>
                <span
                  className={`font-mono-num text-[10px] ${
                    active
                      ? 'opacity-80'
                      : unlockedInBranch > 0
                      ? 'text-[var(--success)]'
                      : 'text-[var(--ink-muted)]'
                  }`}
                >
                  {unlockedInBranch > 0 ? `${unlockedInBranch}/${totalInBranch}` : totalInBranch}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search & Full-Width Tier Filter Row (Zoom controls moved into Canvas Header) */}
      <div className="flex flex-col gap-2">
        <div className="relative">
          <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Найти поставку по всем 8 веткам..."
            aria-label="Поиск по дереву поставок"
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] transition-colors"
          />
        </div>

        {/* 5 equal-width tier chips across full 360px — zero overlap, zero clipping */}
        <div
          data-testid="supply-tier-row"
          className="grid grid-cols-5 gap-1"
        >
          {TIER_OPTIONS.map((opt) => {
            const active = tierFilter === opt.value;
            return (
              <button
                key={String(opt.value)}
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setTierFilter(opt.value);
                }}
                className={`h-8 px-1 rounded-lg border text-[11px] font-medium whitespace-nowrap text-center transition-colors ${
                  active
                    ? 'bg-[var(--surface-elevated)] border-[var(--accent)] text-[var(--ink)]'
                    : 'bg-transparent border-[var(--border)] text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Content: Interactive DAG Graph or Compact List */}
      {effectiveViewMode === 'graph' ? (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          {/* Canvas Header: Branch title + full wrapped subtitle + zoom controls in top-right */}
          <div className="px-3.5 py-2.5 border-b border-[var(--border)] space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center flex-wrap gap-1.5">
                <div className="text-xs font-semibold text-[var(--ink)]">
                  {currentBranchMeta.label}
                </div>
                {tierFilter !== 'all' && (
                  <span
                    data-testid="supply-tier-count-badge"
                    className="px-1.5 py-0.5 rounded-md border border-[var(--accent)]/50 bg-[var(--surface-elevated)] font-mono-num text-[10px] font-semibold text-[var(--ink)] whitespace-nowrap"
                  >
                    {formatTraderTier(tierFilter)} · {tierMatchedGraphNodes.length}{' '}
                    {pluralizeRu(tierMatchedGraphNodes.length, 'узел', 'узла', 'узлов')}
                  </span>
                )}
              </div>

              <div
                data-testid="supply-zoom-controls"
                className="flex items-center gap-1 shrink-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    setZoom((z) => Math.max(0.65, Math.round((z - 0.12) * 100) / 100));
                  }}
                  aria-label="Уменьшить масштаб дерева"
                  className="w-7 h-7 rounded-lg border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                >
                  <ZoomOut className="w-3.5 h-3.5" />
                </button>
                <span className="font-mono-num text-[10px] text-[var(--ink-muted)] w-8 text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    setZoom((z) => Math.min(1.2, Math.round((z + 0.12) * 100) / 100));
                  }}
                  aria-label="Увеличить масштаб дерева"
                  className="w-7 h-7 rounded-lg border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="flex items-start justify-between gap-2">
              <p className="text-[11px] text-[var(--ink-muted)] leading-snug whitespace-normal">
                {currentBranchMeta.description}
              </p>
              <span className="text-[10px] text-[var(--ink-muted)] whitespace-nowrap shrink-0 pt-0.5">
                Тап → 3D
              </span>
            </div>
          </div>

          <div
            ref={graphScrollRef}
            data-testid="supply-graph-scroller"
            className="overflow-auto max-h-[58vh] min-h-[340px] relative"
            style={{
              backgroundImage: isLightTheme(theme)
                ? 'radial-gradient(rgba(28,25,23,0.11) 1px, transparent 1px)'
                : 'radial-gradient(rgba(255,255,255,0.08) 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }}
          >
            <div
              key={branchId}
              className="relative origin-top-left transition-transform duration-200"
              style={{
                width: `${Math.round(graphLayout.width * zoom)}px`,
                height: `${Math.round(graphLayout.height * zoom)}px`,
              }}
            >
              <div
                className="relative origin-top-left"
                style={{
                  width: `${graphLayout.width}px`,
                  height: `${graphLayout.height}px`,
                  transform: `scale(${zoom})`,
                }}
              >
                {/* SVG Connectors */}
                <svg
                  width={graphLayout.width}
                  height={graphLayout.height}
                  className="absolute inset-0 pointer-events-none"
                  aria-hidden="true"
                >
                  {graphLayout.edges.map((edge) => {
                    const isHighlighted = highlightedEdgeIds.has(edge.id);
                    const bothUnlocked =
                      unlockedIds.has(edge.fromId) && unlockedIds.has(edge.toId);
                    const fromUnlocked = unlockedIds.has(edge.fromId);

                    return (
                      <g key={edge.id}>
                        <path
                          d={edge.pathD}
                          fill="none"
                          stroke={
                            isHighlighted
                              ? 'var(--accent)'
                              : bothUnlocked
                              ? 'var(--success)'
                              : fromUnlocked
                              ? 'var(--ink-secondary)'
                              : 'var(--border-strong)'
                          }
                          strokeWidth={isHighlighted ? 2.6 : bothUnlocked ? 2.1 : 1.5}
                          strokeOpacity={isHighlighted ? 1 : bothUnlocked ? 0.9 : 0.65}
                          className={isHighlighted ? 'animate-edge-flow' : undefined}
                        />
                        <circle
                          cx={edge.x2 - 1}
                          cy={edge.y2}
                          r={isHighlighted ? 3.2 : 2.3}
                          fill={
                            isHighlighted
                              ? 'var(--accent)'
                              : bothUnlocked
                              ? 'var(--success)'
                              : 'var(--border-strong)'
                          }
                        />
                      </g>
                    );
                  })}
                </svg>

                {/* Interactive Supply Node Cards */}
                {graphLayout.nodes.map(({ node, x, y, width, height, col }, idx) => {
                  const unlocked = unlockedIds.has(node.id);
                  const isGoal = goalIdSet.has(node.id);
                  const isSelected = selectedNodeId === node.id;
                  const inHighlightedPath = highlightedNodeIds.has(node.id);
                  const matchesTier =
                    tierFilter === 'all' || node.requiredTier === tierFilter;
                  const rarityColor = getRarityColorVar(node.rarity);
                  const canUnlockNow =
                    !unlocked &&
                    node.requires.every((req) => unlockedIds.has(req));

                  return (
                    <button
                      key={node.id}
                      type="button"
                      data-supply-node={node.id}
                      onClick={() => handleOpenNode(node)}
                      style={{
                        left: `${x}px`,
                        top: `${y}px`,
                        width: `${width}px`,
                        height: `${height}px`,
                        animationDelay: `${Math.min(idx * 16, 220)}ms`,
                      }}
                      className={`absolute rounded-xl border text-left p-2 flex items-center gap-2 transition-all duration-150 animate-node-reveal active:scale-[0.97] ${
                        isSelected
                          ? 'bg-[var(--surface-hover)] border-[var(--accent)] ring-1 ring-[var(--accent)] z-20 shadow-lg'
                          : unlocked
                          ? 'bg-[var(--surface-elevated)] border-[var(--success)]/65 z-10'
                          : isGoal
                          ? 'bg-[var(--surface-elevated)] border-[var(--warning)]/80 z-10'
                          : inHighlightedPath
                          ? 'bg-[var(--surface-hover)] border-[var(--ink-secondary)] z-10'
                          : 'bg-[var(--surface)] border-[var(--border)] hover:border-[var(--border-strong)] z-10'
                      } ${matchesTier ? 'opacity-100' : 'opacity-30'}`}
                    >
                      {/* Rarity accent stripe on left edge */}
                      <span
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full"
                        style={{
                          backgroundColor: unlocked
                            ? 'var(--success)'
                            : isGoal
                            ? 'var(--warning)'
                            : rarityColor,
                        }}
                        aria-hidden="true"
                      />

                      <div className="relative shrink-0 ml-0.5">
                        <ItemIcon
                          id={node.iconId}
                          alt={node.nameRu}
                          size="sm"
                          rarity={node.rarity}
                        />
                        {unlocked && (
                          <span className="absolute -right-1 -bottom-1 w-4 h-4 rounded-full bg-[var(--success)] text-[var(--success-ink)] flex items-center justify-center shadow">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                        )}
                        {!unlocked && isGoal && (
                          <span className="absolute -right-1 -bottom-1 w-4 h-4 rounded-full bg-[var(--warning)] text-[var(--warning-ink)] flex items-center justify-center shadow">
                            <Target className="w-2.5 h-2.5 stroke-[2.5]" />
                          </span>
                        )}
                        {!unlocked && !isGoal && !canUnlockNow && col > 0 && (
                          <span className="absolute -right-1 -bottom-1 w-4 h-4 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-strong)] text-[var(--ink-muted)] flex items-center justify-center">
                            <Lock className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 flex flex-col justify-between h-full py-0.5">
                        <div className="text-[11px] font-semibold text-[var(--ink)] leading-tight line-clamp-2">
                          {node.nameRu}
                        </div>
                        <div className="flex items-center justify-between gap-1 mt-0.5">
                          <span className="font-mono-num text-[10px] text-[var(--ink-secondary)] whitespace-nowrap">
                            {formatUsdCompact(node.researchCost)}
                          </span>
                          <span
                            className="text-[9px] font-semibold uppercase tracking-wide shrink-0"
                            style={{ color: rarityColor }}
                          >
                            {node.requiredTier === 0 ? 'Т0' : `Т${node.requiredTier}`}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      ) : (
        /* Fast Scan List View (exact full prices preserved here) */
        <div className="space-y-3">
          {groupedListByTier.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 text-center text-sm text-[var(--ink-muted)]">
              По запросу «{searchQuery}» узлов поставок не найдено.
            </div>
          ) : (
            groupedListByTier.map((group) => (
              <section key={group.tier} className="space-y-1.5">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
                    {group.label}
                  </h3>
                  <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                    {group.items.length}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {group.items.map((node) => {
                    const unlocked = unlockedIds.has(node.id);
                    const isGoal = goalIdSet.has(node.id);
                    const rarityColor = getRarityColorVar(node.rarity);
                    const reqNames = node.requires
                      .map((r) => SUPPLY_NODES_BY_ID[r]?.nameRu)
                      .filter(Boolean);
                    return (
                      <div
                        key={node.id}
                        className={`rounded-2xl border p-2.5 flex items-center justify-between gap-2.5 transition-colors ${
                          unlocked
                            ? 'bg-[var(--surface-elevated)] border-[var(--success)]/50'
                            : isGoal
                            ? 'bg-[var(--surface-elevated)] border-[var(--warning)]/60'
                            : 'bg-[var(--surface)] border-[var(--border)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenNode(node)}
                          className="min-w-0 flex-1 flex items-center gap-2.5 text-left"
                        >
                          <ItemIcon
                            id={node.iconId}
                            alt={node.nameRu}
                            size="sm"
                            rarity={node.rarity}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <div
                                className="text-sm font-semibold leading-snug truncate"
                                style={{ color: rarityColor }}
                              >
                                {node.nameRu}
                              </div>
                              {isGoal && !unlocked && (
                                <Target className="w-3.5 h-3.5 text-[var(--warning)] shrink-0" />
                              )}
                            </div>
                            <div className="text-[11px] text-[var(--ink-muted)] truncate mt-0.5">
                              {reqNames.length > 0
                                ? `После: ${reqNames.join(', ')}`
                                : 'Корневой узел ветки'}
                            </div>
                            <div className="flex items-center gap-2 mt-1 text-[11px] font-mono-num">
                              <span className="text-[var(--ink)] whitespace-nowrap">
                                {node.researchCost > 0 ? formatUsd(node.researchCost) : '0 $'}
                              </span>
                              {node.buyPrice !== null && node.buyPrice > 0 && (
                                <span className="text-[var(--ink-muted)] whitespace-nowrap">
                                  · покупка {formatUsd(node.buyPrice)}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => toggleNodeUnlock(node.id)}
                          aria-label={
                            unlocked ? 'Снять отметку изучения' : 'Отметить изученным'
                          }
                          className={`w-9 h-9 rounded-xl border shrink-0 flex items-center justify-center transition-colors ${
                            unlocked
                              ? 'bg-[var(--success)] border-[var(--success)] text-[var(--success-ink)]'
                              : 'bg-[var(--surface-elevated)] border-[var(--border)] text-[var(--ink-muted)] hover:border-[var(--accent)] hover:text-[var(--ink)]'
                          }`}
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* Animated Node Inspector BottomSheet with Interactive 3D Model */}
      <BottomSheet
        open={selectedNode !== null}
        onClose={() => setSelectedNodeId(null)}
        title={selectedNode?.nameRu ?? ''}
        subtitle={
          selectedNode
            ? `${selectedNode.rarity} · ${formatTraderTier(selectedNode.requiredTier)} · ${
                SUPPLY_BRANCHES.find((b) => b.id === selectedNode.branchId)?.label ??
                selectedNode.wikiCategory
              }`
            : undefined
        }
      >
        {selectedNode && selectedPath && (
          <div className="space-y-3.5">
            {/* Live Interactive 3D Procedural Visualizer */}
            <SupplyNode3DViewer
              node={selectedNode}
              theme={theme}
              unlocked={isSelectedUnlocked}
            />

            {/* Identity + Description */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 flex items-start gap-3">
              <ItemIcon
                id={selectedNode.iconId}
                alt={selectedNode.nameRu}
                size="md"
                rarity={selectedNode.rarity}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center flex-wrap gap-1.5">
                  <span
                    className="text-xs font-semibold"
                    style={{ color: getRarityColorVar(selectedNode.rarity) }}
                  >
                    {selectedNode.rarity}
                  </span>
                  <span className="text-[var(--ink-muted)] text-xs">·</span>
                  <span className="text-xs text-[var(--ink-secondary)]">
                    {formatTraderTier(selectedNode.requiredTier)}
                  </span>
                  {selectedNode.imprisonmentYears > 0 && (
                    <>
                      <span className="text-[var(--ink-muted)] text-xs">·</span>
                      <span className="text-xs font-mono-num text-[var(--danger)] font-medium">
                        Срок +{selectedNode.imprisonmentYears}{' '}
                        {pluralizeRu(selectedNode.imprisonmentYears, 'год', 'года', 'лет')}
                      </span>
                    </>
                  )}
                </div>
                <p className="text-xs text-[var(--ink-secondary)] leading-relaxed mt-1">
                  {selectedNode.descriptionRu ||
                    `Открывает доступ к «${selectedNode.nameRu}» в ветке «${
                      SUPPLY_BRANCHES.find((b) => b.id === selectedNode.branchId)?.label ??
                      selectedNode.wikiCategory
                    }».`}
                </p>
              </div>
            </div>

            {/* Economy Metrics Grid (Exact full prices) */}
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5">
                <div className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Изучение
                </div>
                <div className="font-mono-num text-xs font-semibold text-[var(--ink)] mt-1 whitespace-nowrap">
                  {selectedNode.researchCost > 0
                    ? formatUsd(selectedNode.researchCost)
                    : 'Бесплатно'}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5">
                <div className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Покупка
                </div>
                <div className="font-mono-num text-xs font-semibold text-[var(--ink)] mt-1 whitespace-nowrap">
                  {selectedNode.buyPrice !== null && selectedNode.buyPrice > 0
                    ? formatUsd(selectedNode.buyPrice)
                    : '—'}
                </div>
              </div>
              <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5">
                <div className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                  Скупщик
                </div>
                <div className="font-mono-num text-[11px] font-semibold text-[var(--ink-secondary)] mt-1 leading-tight">
                  {selectedNode.fenceMin !== null &&
                  selectedNode.fenceMax !== null &&
                  selectedNode.fenceMin !== selectedNode.fenceMax ? (
                    <div className="flex flex-col">
                      <span className="whitespace-nowrap">
                        {Math.round(selectedNode.fenceMin).toLocaleString('ru-RU')} –
                      </span>
                      <span className="whitespace-nowrap">
                        {formatUsd(selectedNode.fenceMax)}
                      </span>
                    </div>
                  ) : selectedNode.fenceMin !== null || selectedNode.fenceMax !== null ? (
                    formatUsdRange(selectedNode.fenceMin, selectedNode.fenceMax)
                  ) : (
                    '—'
                  )}
                </div>
              </div>
            </div>

            {/* Weapon Combat Specs (if weapon node) */}
            {selectedWeaponStats && (
              <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                  ТТХ оружия
                </div>
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div className="rounded-lg bg-[var(--surface-elevated)] py-1.5 px-1">
                    <div className="text-[10px] text-[var(--ink-muted)]">Урон</div>
                    <div className="font-mono-num text-xs font-semibold text-[var(--ink)]">
                      {selectedWeaponStats.damage}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[var(--surface-elevated)] py-1.5 px-1">
                    <div className="text-[10px] text-[var(--ink-muted)]">DPS</div>
                    <div className="font-mono-num text-xs font-semibold text-[var(--ink)]">
                      {selectedWeaponStats.dps}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[var(--surface-elevated)] py-1.5 px-1">
                    <div className="text-[10px] text-[var(--ink-muted)]">Магазин</div>
                    <div className="font-mono-num text-xs font-semibold text-[var(--ink)]">
                      {selectedWeaponStats.magazine}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[var(--surface-elevated)] py-1.5 px-1">
                    <div className="text-[10px] text-[var(--ink-muted)]">Дист.</div>
                    <div className="font-mono-num text-xs font-semibold text-[var(--ink)]">
                      {selectedWeaponStats.rangeM} м
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Path-to-Node Calculator */}
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-elevated)] p-3 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--ink)]">
                  Расчёт пути открытия
                </span>
                <span className="font-mono-num text-xs font-bold text-[var(--ink)] whitespace-nowrap">
                  {selectedPath.missingNodeIds.length === 0
                    ? 'Открыто ✓'
                    : formatUsd(selectedPath.totalResearchCost)}
                </span>
              </div>
              <p className="text-[11px] text-[var(--ink-secondary)]">
                {selectedPath.missingNodeIds.length === 0
                  ? 'Этот узел и все требования до него уже отмечены изученными.'
                  : selectedPath.missingNodeIds.length === 1
                  ? `Все предыдущие узлы открыты — осталось изучить только «${selectedNode.nameRu}».`
                  : `Осталось открыть ${selectedPath.missingNodeIds.length} ${pluralizeRu(
                      selectedPath.missingNodeIds.length,
                      'узел',
                      'узла',
                      'узлов'
                    )} (требуется ${formatTraderTier(selectedPath.maxRequiredTier)}).`}
              </p>
            </div>

            {/* Prerequisites & Downstream Unlocks */}
            {(selectedNode.requires.length > 0 || selectedNode.children.length > 0) && (
              <div className="space-y-2.5">
                {selectedNode.requires.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                      Требует открыть
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedNode.requires.map((reqId) => {
                        const reqNode = SUPPLY_NODES_BY_ID[reqId];
                        if (!reqNode) return null;
                        const done = unlockedIds.has(reqId);
                        return (
                          <button
                            key={reqId}
                            type="button"
                            onClick={() => handleOpenNode(reqNode)}
                            className={`h-9 pl-1.5 pr-2.5 rounded-xl border flex items-center gap-1.5 text-xs transition-colors ${
                              done
                                ? 'border-[var(--success)]/50 bg-[var(--success)]/10 text-[var(--ink)]'
                                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'
                            }`}
                          >
                            <ItemIcon
                              id={reqNode.iconId}
                              alt={reqNode.nameRu}
                              size="xs"
                              rarity={reqNode.rarity}
                              className="!w-6 !h-6 !rounded-lg !p-0.5"
                            />
                            <span className="truncate max-w-[170px] font-medium">
                              {reqNode.nameRu}
                            </span>
                            {done && (
                              <Check className="w-3.5 h-3.5 text-[var(--success)] shrink-0" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {selectedNode.children.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                      Открывает далее
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedNode.children.map((childId) => {
                        const childNode = SUPPLY_NODES_BY_ID[childId];
                        if (!childNode) return null;
                        const done = unlockedIds.has(childId);
                        return (
                          <button
                            key={childId}
                            type="button"
                            onClick={() => handleOpenNode(childNode)}
                            className={`h-9 pl-1.5 pr-2.5 rounded-xl border flex items-center gap-1.5 text-xs transition-colors ${
                              done
                                ? 'border-[var(--success)]/50 bg-[var(--success)]/10 text-[var(--ink)]'
                                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'
                            }`}
                          >
                            <ItemIcon
                              id={childNode.iconId}
                              alt={childNode.nameRu}
                              size="xs"
                              rarity={childNode.rarity}
                              className="!w-6 !h-6 !rounded-lg !p-0.5"
                            />
                            <span className="truncate max-w-[170px] font-medium">
                              {childNode.nameRu}
                            </span>
                            <ArrowRight className="w-3 h-3 text-[var(--ink-muted)] shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleNodeUnlock(selectedNode.id)}
                  className={`flex-1 h-11 px-3 rounded-xl font-semibold text-sm flex items-center justify-center gap-1.5 transition-colors ${
                    isSelectedUnlocked
                      ? 'border border-[var(--success)] bg-[var(--success)]/15 text-[var(--success)]'
                      : 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  }`}
                >
                  <Check className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {isSelectedUnlocked ? 'Изучено (снять)' : 'Изучено'}
                  </span>
                </button>

                {!isSelectedUnlocked && (
                  <button
                    type="button"
                    data-testid="supply-goal-toggle-btn"
                    disabled={!canAddSelectedGoal}
                    onClick={() => toggleNodeGoal(selectedNode.id)}
                    className={`h-11 px-3 rounded-xl border text-xs font-semibold flex items-center gap-1.5 shrink-0 transition-colors ${
                      isSelectedGoal
                        ? 'border-[var(--warning)] bg-[var(--warning)]/15 text-[var(--warning)]'
                        : canAddSelectedGoal
                        ? 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--warning)]'
                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-muted)] opacity-50 cursor-not-allowed'
                    }`}
                  >
                    <Target className="w-4 h-4 shrink-0" />
                    <span className="whitespace-nowrap">
                      {isSelectedGoal
                        ? 'В цели ✓'
                        : canAddSelectedGoal
                        ? 'В цель'
                        : 'Макс. 3'}
                    </span>
                  </button>
                )}

                {onAddToLoadout &&
                  selectedNode.buyPrice !== null &&
                  selectedNode.buyPrice > 0 &&
                  (selectedNode.weaponId || selectedNode.catalogItemId) && (
                    <button
                      type="button"
                      onClick={() => handleAddNodeToLoadout(selectedNode)}
                      className="h-11 px-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] flex items-center gap-1.5 shrink-0 transition-colors"
                    >
                      <ShoppingBag className="w-4 h-4 shrink-0" />
                      <span className="whitespace-nowrap">
                        {justAddedId === selectedNode.id ? 'Добавлено' : 'В закуп'}
                      </span>
                    </button>
                  )}
              </div>

              {selectedPath.missingNodeIds.length > 1 && (
                <button
                  type="button"
                  onClick={() => unlockPathToNode(selectedNode.id)}
                  className="w-full h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] transition-colors"
                >
                  Изучить всю цепочку ({selectedPath.missingNodeIds.length}{' '}
                  {pluralizeRu(selectedPath.missingNodeIds.length, 'узел', 'узла', 'узлов')} ·{' '}
                  {formatUsd(selectedPath.totalResearchCost)})
                </button>
              )}
            </div>
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
