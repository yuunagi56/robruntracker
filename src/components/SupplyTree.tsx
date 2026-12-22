import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  GitBranch,
  Layers,
  List,
  Lock,
  RotateCcw,
  Search,
  ShoppingBag,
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
import type { ResolvedThemeId, SupplyBranchId, SupplyNode } from '../types';
import {
  SUPPLY_BRANCHES,
  buildBranchGraphLayout,
  calculateUnlockPath,
  formatTraderTier,
} from '../utils/supplyTree';
import { hapticTap } from '../utils/telegram';
import { BottomSheet } from './BottomSheet';
import { ItemIcon } from './ItemIcon';
import { SupplyNode3DViewer } from './SupplyNode3DViewer';

interface SupplyTreeProps {
  theme: ResolvedThemeId;
  onAddToLoadout?: (itemId: string, qty?: number) => void;
}

const STORAGE_UNLOCKED_KEY = 'robrun_supply_unlocked_v1';

type ViewMode = 'graph' | 'list';
type TierFilter = 'all' | 0 | 1 | 2 | 3;

function loadUnlockedIds(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_UNLOCKED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((id): id is string => typeof id === 'string' && Boolean(SUPPLY_NODES_BY_ID[id])));
    }
    return new Set();
  } catch {
    return new Set();
  }
}

export function SupplyTree({ theme, onAddToLoadout }: SupplyTreeProps) {
  const [branchId, setBranchId] = useState<SupplyBranchId>('weapons');
  const [viewMode, setViewMode] = useState<ViewMode>('graph');
  const [tierFilter, setTierFilter] = useState<TierFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [zoom, setZoom] = useState(0.92);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [unlockedIds, setUnlockedIds] = useState<Set<string>>(() => loadUnlockedIds());
  const [justAddedId, setJustAddedId] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_UNLOCKED_KEY, JSON.stringify([...unlockedIds]));
    } catch {
      // ignore storage quota errors
    }
  }, [unlockedIds]);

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
    const pct = SUPPLY_NODES.length > 0 ? Math.round((unlockedIds.size / SUPPLY_NODES.length) * 100) : 0;
    return {
      unlockedCount: unlockedIds.size,
      totalCount: SUPPLY_NODES.length,
      spentResearch,
      pct,
      perBranch,
    };
  }, [unlockedIds]);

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
          .sort((a, b) => a.researchCost - b.researchCost || a.nameRu.localeCompare(b.nameRu, 'ru')),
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

  const selectedWeaponStats = selectedNode?.weaponId
    ? WEAPONS_BY_ID[selectedNode.weaponId] ?? null
    : null;

  const isSelectedUnlocked = selectedNode ? unlockedIds.has(selectedNode.id) : false;

  const effectiveViewMode: ViewMode = isGlobalSearch ? 'list' : viewMode;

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
              {SUPPLY_META.totalNodes} узлов · 8 веток · v{SUPPLY_META.gameVersion}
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
              style={{ width: `${Math.max(progressStats.pct, progressStats.unlockedCount > 0 ? 2 : 0)}%` }}
            />
          </div>
        </div>
      </section>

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
                    active ? 'opacity-80' : unlockedInBranch > 0 ? 'text-[var(--success)]' : 'text-[var(--ink-muted)]'
                  }`}
                >
                  {unlockedInBranch > 0 ? `${unlockedInBranch}/${totalInBranch}` : totalInBranch}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Search & Tier Filter */}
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

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
            {(
              [
                { value: 'all', label: 'Все тиры' },
                { value: 0, label: 'Старт' },
                { value: 1, label: 'Тир I' },
                { value: 2, label: 'Тир II' },
                { value: 3, label: 'Тир III' },
              ] as const
            ).map((opt) => {
              const active = tierFilter === opt.value;
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    setTierFilter(opt.value);
                  }}
                  className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium whitespace-nowrap transition-colors ${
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

          {effectiveViewMode === 'graph' && (
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setZoom((z) => Math.max(0.65, Math.round((z - 0.12) * 100) / 100));
                }}
                aria-label="Уменьшить масштаб дерева"
                className="w-7 h-7 rounded-lg border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink)]"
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
                className="w-7 h-7 rounded-lg border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center text-[var(--ink-secondary)] hover:text-[var(--ink)]"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Main Content: Interactive DAG Graph or Compact List */}
      {effectiveViewMode === 'graph' ? (
        <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-[var(--border)] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--ink)] truncate">
                {currentBranchMeta.label}
              </div>
              <div className="text-[11px] text-[var(--ink-muted)] truncate">
                {currentBranchMeta.description}
              </div>
            </div>
            <span className="text-[10px] text-[var(--ink-muted)] whitespace-nowrap shrink-0">
              Тапните узел → 3D
            </span>
          </div>

          <div
            className="overflow-auto max-h-[58vh] min-h-[340px] relative"
            style={{
              backgroundImage:
                theme === 'paper'
                  ? 'radial-gradient(rgba(9,9,11,0.08) 1px, transparent 1px)'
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
                          : inHighlightedPath
                          ? 'bg-[var(--surface-hover)] border-[var(--ink-secondary)] z-10'
                          : 'bg-[var(--surface)] border-[var(--border)] hover:border-[var(--border-strong)] z-10'
                      } ${matchesTier ? 'opacity-100' : 'opacity-30'}`}
                    >
                      {/* Rarity accent stripe on left edge */}
                      <span
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full"
                        style={{ backgroundColor: unlocked ? 'var(--success)' : rarityColor }}
                        aria-hidden="true"
                      />

                      <div className="relative shrink-0 ml-0.5">
                        <ItemIcon id={node.iconId} alt={node.nameRu} size="sm" />
                        {unlocked && (
                          <span className="absolute -right-1 -bottom-1 w-4 h-4 rounded-full bg-[var(--success)] text-black flex items-center justify-center shadow">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                        )}
                        {!unlocked && !canUnlockNow && col > 0 && (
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
                          <span className="font-mono-num text-[10px] text-[var(--ink-secondary)] whitespace-nowrap truncate">
                            {node.researchCost > 0 ? formatUsd(node.researchCost) : 'Старт'}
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
        /* Fast Scan List View */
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
                            : 'bg-[var(--surface)] border-[var(--border)]'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleOpenNode(node)}
                          className="min-w-0 flex-1 flex items-center gap-2.5 text-left"
                        >
                          <ItemIcon id={node.iconId} alt={node.nameRu} size="sm" />
                          <div className="min-w-0 flex-1">
                            <div
                              className="text-sm font-semibold leading-snug truncate"
                              style={{ color: rarityColor }}
                            >
                              {node.nameRu}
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
                          aria-label={unlocked ? 'Снять отметку изучения' : 'Отметить изученным'}
                          className={`w-9 h-9 rounded-xl border shrink-0 flex items-center justify-center transition-colors ${
                            unlocked
                              ? 'bg-[var(--success)] border-[var(--success)] text-black'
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
                SUPPLY_BRANCHES.find((b) => b.id === selectedNode.branchId)?.label ?? selectedNode.wikiCategory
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
              <ItemIcon id={selectedNode.iconId} alt={selectedNode.nameRu} size="md" />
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

            {/* Economy Metrics Grid */}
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

            {/* Prerequisites & Downstream Unlocks (clickable navigation inside tree) */}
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
                            <ItemIcon id={reqNode.iconId} alt={reqNode.nameRu} size="xs" className="!w-6 !h-6 !rounded-lg !p-0.5" />
                            <span className="truncate max-w-[170px] font-medium">{reqNode.nameRu}</span>
                            {done && <Check className="w-3.5 h-3.5 text-[var(--success)] shrink-0" />}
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
                            <ItemIcon id={childNode.iconId} alt={childNode.nameRu} size="xs" className="!w-6 !h-6 !rounded-lg !p-0.5" />
                            <span className="truncate max-w-[170px] font-medium">{childNode.nameRu}</span>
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
                  <Check className="w-4 h-4" />
                  {isSelectedUnlocked ? 'Изучено (снять)' : 'Отметить изученным'}
                </button>

                {onAddToLoadout &&
                  selectedNode.buyPrice !== null &&
                  selectedNode.buyPrice > 0 &&
                  (selectedNode.weaponId || selectedNode.catalogItemId) && (
                    <button
                      type="button"
                      onClick={() => handleAddNodeToLoadout(selectedNode)}
                      className="h-11 px-3.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)] flex items-center gap-1.5 shrink-0 transition-colors"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      {justAddedId === selectedNode.id ? 'Добавлено' : 'В закуп'}
                    </button>
                  )}
              </div>

              {selectedPath.missingNodeIds.length > 1 && (
                <button
                  type="button"
                  onClick={() => unlockPathToNode(selectedNode.id)}
                  className="w-full h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-xs font-semibold text-[var(--ink)] hover:border-[var(--accent)] transition-colors"
                >
                  Изучить всю цепочку до сюда ({selectedPath.missingNodeIds.length}{' '}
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
