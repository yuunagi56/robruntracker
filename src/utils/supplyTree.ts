import type { SupplyBranchId, SupplyModelArchetype, SupplyNode } from '../types';

export interface SupplyBranchMeta {
  id: SupplyBranchId;
  label: string;
  shortLabel: string;
  description: string;
}

export const SUPPLY_BRANCHES: SupplyBranchMeta[] = [
  {
    id: 'weapons',
    label: 'Оружие',
    shortLabel: 'Оружие',
    description: 'Пистолеты, дробовики, ПП, винтовки и Mk2–Mk3',
  },
  {
    id: 'gear',
    label: 'Снаряжение',
    shortLabel: 'Снаряжение',
    description: 'Броня, пластины, рюкзаки, пояса, гранаты и мед',
  },
  {
    id: 'gadgets',
    label: 'Взлом и гаджеты',
    shortLabel: 'Взлом',
    description: 'Отмычки, бур, планшет, USB-взломщик и камеры',
  },
  {
    id: 'vehicles',
    label: 'Транспорт',
    shortLabel: 'Транспорт',
    description: 'Автомобили, ECU, турбо, подвеска и багажники',
  },
  {
    id: 'buildings',
    label: 'Постройки и защита',
    shortLabel: 'Постройки',
    description: 'Жильё, гаражи, заборы, предохранители и охрана',
  },
  {
    id: 'furniture',
    label: 'Мебель и верстаки',
    shortLabel: 'Верстаки',
    description: 'Сейфы, стеллажи, счётчик банкнот и верстаки',
  },
  {
    id: 'production',
    label: 'Производство',
    shortLabel: 'Производство',
    description: 'Плантация, хим. лаборатория и верстаки I–III',
  },
  {
    id: 'documents',
    label: 'Документы',
    shortLabel: 'Документы',
    description: 'Участки, поселения и жетоны сержанта',
  },
];

export const SUPPLY_NODE_WIDTH = 148;
export const SUPPLY_NODE_HEIGHT = 72;
export const SUPPLY_COL_GAP = 42;
export const SUPPLY_ROW_GAP = 16;
export const SUPPLY_PAD_X = 16;
export const SUPPLY_PAD_Y = 16;

export interface PositionedSupplyNode {
  node: SupplyNode;
  col: number;
  row: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SupplyGraphEdge {
  id: string;
  fromId: string;
  toId: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  pathD: string;
}

export interface BranchGraphLayout {
  nodes: PositionedSupplyNode[];
  edges: SupplyGraphEdge[];
  width: number;
  height: number;
  maxCol: number;
}

export interface UnlockPathSummary {
  pathNodeIds: string[];
  missingNodeIds: string[];
  alreadyUnlockedCount: number;
  totalResearchCost: number;
  totalBuyCost: number;
  maxRequiredTier: number;
  maxImprisonmentYears: number;
}

/**
 * Collects all prerequisite ancestors of nodeId in topological order (roots first),
 * excluding nodeId itself. Cycle-safe.
 */
export function getAncestors(
  nodeId: string,
  byId: Record<string, SupplyNode>
): string[] {
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: string[] = [];

  const dfs = (id: string, isTarget: boolean) => {
    if (visited.has(id) || visiting.has(id)) return;
    const node = byId[id];
    if (!node) return;
    visiting.add(id);
    for (const parentId of node.requires) {
      if (byId[parentId]) {
        dfs(parentId, false);
      }
    }
    visiting.delete(id);
    visited.add(id);
    if (!isTarget) {
      ordered.push(id);
    }
  };

  dfs(nodeId, true);
  return ordered;
}

/**
 * Collects all downstream descendant nodes unlocked after nodeId. Cycle-safe.
 */
export function getDescendants(
  nodeId: string,
  byId: Record<string, SupplyNode>
): string[] {
  const visited = new Set<string>([nodeId]);
  const result: string[] = [];
  const queue: string[] = [...(byId[nodeId]?.children ?? [])];

  while (queue.length > 0) {
    const cur = queue.shift()!;
    if (visited.has(cur) || !byId[cur]) continue;
    visited.add(cur);
    result.push(cur);
    for (const childId of byId[cur].children) {
      if (!visited.has(childId)) {
        queue.push(childId);
      }
    }
  }

  return result;
}

/**
 * Calculates the remaining unlock cost, tier, and prerequisite nodes needed
 * to unlock target nodeId given the set of currently unlocked node IDs.
 */
export function calculateUnlockPath(
  nodeId: string,
  byId: Record<string, SupplyNode>,
  unlockedIds: ReadonlySet<string>
): UnlockPathSummary {
  const target = byId[nodeId];
  if (!target) {
    return {
      pathNodeIds: [],
      missingNodeIds: [],
      alreadyUnlockedCount: 0,
      totalResearchCost: 0,
      totalBuyCost: 0,
      maxRequiredTier: 0,
      maxImprisonmentYears: 0,
    };
  }

  const ancestors = getAncestors(nodeId, byId);
  const pathNodeIds = [...ancestors, nodeId];
  const missingNodeIds = pathNodeIds.filter((id) => !unlockedIds.has(id));

  let totalResearchCost = 0;
  let totalBuyCost = 0;
  let maxRequiredTier = 0;
  let maxImprisonmentYears = 0;

  for (const id of pathNodeIds) {
    const n = byId[id];
    if (!n) continue;
    if (n.requiredTier > maxRequiredTier) maxRequiredTier = n.requiredTier;
  }

  for (const id of missingNodeIds) {
    const n = byId[id];
    if (!n) continue;
    totalResearchCost += n.researchCost;
    if (n.buyPrice !== null && n.buyPrice > 0) {
      totalBuyCost += n.buyPrice;
    }
    if (n.imprisonmentYears > maxImprisonmentYears) {
      maxImprisonmentYears = n.imprisonmentYears;
    }
  }

  return {
    pathNodeIds,
    missingNodeIds,
    alreadyUnlockedCount: pathNodeIds.length - missingNodeIds.length,
    totalResearchCost,
    totalBuyCost,
    maxRequiredTier,
    maxImprisonmentYears,
  };
}

/**
 * Formats trader tier label consistently in Russian.
 */
export function formatTraderTier(tier: number): string {
  if (tier <= 0) return 'Старт';
  if (tier === 1) return 'Тир I';
  if (tier === 2) return 'Тир II';
  return 'Тир III';
}

/**
 * Compact price formatting strictly for narrow graph node cards (e.g. 1.6M $, 400k $, 15k $).
 */
export function formatUsdCompact(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value) || value <= 0) {
    return 'Старт';
  }
  if (value >= 1_000_000) {
    const num = Number((value / 1_000_000).toFixed(2));
    return `${num}M\u00A0$`;
  }
  if (value >= 1_000) {
    const num = Number((value / 1_000).toFixed(1));
    return `${num}k\u00A0$`;
  }
  return `${Math.round(value)}\u00A0$`;
}

export interface MultiGoalSummary {
  activeGoalIds: string[];
  missingNodeIds: string[];
  totalRequiredUsd: number;
  savedUsd: number;
  remainingUsd: number;
  progressPct: number;
}

/**
 * Computes deduplicated remaining research cost across 1–3 wipe goals,
 * ensuring shared prerequisites are never double-counted.
 */
export function calculateMultiGoalCost(
  goalNodeIds: string[],
  byId: Record<string, SupplyNode>,
  unlockedIds: ReadonlySet<string>,
  savedUsd: number
): MultiGoalSummary {
  const validGoals = goalNodeIds.filter((id) => Boolean(byId[id]) && !unlockedIds.has(id));
  const missingSet = new Set<string>();

  for (const goalId of validGoals) {
    const path = calculateUnlockPath(goalId, byId, unlockedIds);
    for (const id of path.missingNodeIds) {
      missingSet.add(id);
    }
  }

  let totalRequiredUsd = 0;
  for (const id of missingSet) {
    totalRequiredUsd += byId[id]?.researchCost ?? 0;
  }

  const safeSaved = Math.max(0, Math.round(savedUsd));
  const remainingUsd = Math.max(0, totalRequiredUsd - safeSaved);
  const progressPct =
    totalRequiredUsd <= 0
      ? validGoals.length === 0
        ? 0
        : 100
      : Math.min(100, Math.round((safeSaved / totalRequiredUsd) * 100));

  return {
    activeGoalIds: validGoals,
    missingNodeIds: [...missingSet],
    totalRequiredUsd,
    savedUsd: safeSaved,
    remainingUsd,
    progressPct,
  };
}

/**
 * Builds a reverse lookup from catalog/weapon itemId -> SupplyNode so Loadout Builder
 * can accurately determine whether any shop item requires research in the Supply Tree.
 */
export function buildSupplyLookupByItemId(
  nodes: SupplyNode[]
): Record<string, SupplyNode> {
  const map: Record<string, SupplyNode> = {};
  for (const node of nodes) {
    map[node.id] = node;
    if (node.weaponId) map[node.weaponId] = node;
    if (node.catalogItemId) map[node.catalogItemId] = node;
  }
  return map;
}

/**
 * Returns true if a loadout item is available to the player given their unlocked supply nodes.
 * Items with no Supply Tree requirement or starter nodes (Tier 0, cost 0) are always available.
 */
export function isLoadoutItemUnlocked(
  itemId: string,
  unlockedIds: ReadonlySet<string>,
  supplyByItemId: Record<string, SupplyNode>
): boolean {
  const node = supplyByItemId[itemId];
  if (!node) return true;
  if (node.requiredTier === 0 && node.researchCost === 0) return true;
  return unlockedIds.has(node.id);
}

/**
 * Builds a deterministic, collision-free left-to-right DAG layout for a branch's nodes.
 * Each subtree claims contiguous vertical slots so Bezier edges remain crisp and readable.
 */
export function buildBranchGraphLayout(nodes: SupplyNode[]): BranchGraphLayout {
  if (nodes.length === 0) {
    return { nodes: [], edges: [], width: 0, height: 0, maxCol: 0 };
  }

  const byId = new Map<string, SupplyNode>(nodes.map((n) => [n.id, n]));
  const branchIds = new Set(nodes.map((n) => n.id));

  // Build local parent/child adjacency restricted to this branch
  const localParents = new Map<string, string[]>();
  const localChildren = new Map<string, string[]>();
  for (const n of nodes) {
    localParents.set(
      n.id,
      n.requires.filter((r) => branchIds.has(r))
    );
    localChildren.set(n.id, []);
  }
  for (const n of nodes) {
    for (const p of localParents.get(n.id) ?? []) {
      localChildren.get(p)!.push(n.id);
    }
  }

  // Compute topological column depth (longest path from any root, cycle-safe)
  const colMemo = new Map<string, number>();
  const computeCol = (id: string, stack = new Set<string>()): number => {
    if (colMemo.has(id)) return colMemo.get(id)!;
    if (stack.has(id)) return 0;
    stack.add(id);
    const parents = localParents.get(id) ?? [];
    let col = 0;
    for (const p of parents) {
      col = Math.max(col, computeCol(p, stack) + 1);
    }
    stack.delete(id);
    colMemo.set(id, col);
    return col;
  };
  for (const n of nodes) {
    computeCol(n.id);
  }

  // Build spanning forest (each non-root attaches to its first local parent) for clean vertical lanes
  const treeChildren = new Map<string, string[]>();
  for (const n of nodes) treeChildren.set(n.id, []);
  const roots: string[] = [];

  const sortIds = (ids: string[]) =>
    [...ids].sort((a, b) => {
      const na = byId.get(a)!;
      const nb = byId.get(b)!;
      if (na.requiredTier !== nb.requiredTier) return na.requiredTier - nb.requiredTier;
      if (na.researchCost !== nb.researchCost) return na.researchCost - nb.researchCost;
      return na.nameRu.localeCompare(nb.nameRu, 'ru');
    });

  for (const n of nodes) {
    const parents = localParents.get(n.id) ?? [];
    if (parents.length === 0) {
      roots.push(n.id);
    } else {
      treeChildren.get(parents[0])!.push(n.id);
    }
  }

  const orderedRoots = sortIds(roots);
  for (const [id, kids] of treeChildren.entries()) {
    treeChildren.set(id, sortIds(kids));
  }

  // Assign vertical integer row index using contiguous leaf allocation (zero cell collisions)
  const rowOf = new Map<string, number>();
  const occupied = new Set<string>();
  let nextFreeRow = 0;

  const placeSubtree = (id: string): { minRow: number; maxRow: number } => {
    const kids = treeChildren.get(id) ?? [];
    const col = colMemo.get(id) ?? 0;

    if (kids.length === 0) {
      let r = nextFreeRow;
      while (occupied.has(`${col}:${r}`)) r++;
      rowOf.set(id, r);
      occupied.add(`${col}:${r}`);
      nextFreeRow = Math.max(nextFreeRow, r + 1);
      return { minRow: r, maxRow: r };
    }

    let minRow = Infinity;
    let maxRow = -Infinity;
    for (const kid of kids) {
      const bounds = placeSubtree(kid);
      minRow = Math.min(minRow, bounds.minRow);
      maxRow = Math.max(maxRow, bounds.maxRow);
    }

    // Center parent vertically across its children on a free integer row
    let preferred = Math.floor((minRow + maxRow) / 2);
    while (occupied.has(`${col}:${preferred}`)) {
      preferred++;
    }
    rowOf.set(id, preferred);
    occupied.add(`${col}:${preferred}`);
    nextFreeRow = Math.max(nextFreeRow, preferred + 1);
    return {
      minRow: Math.min(minRow, preferred),
      maxRow: Math.max(maxRow, preferred),
    };
  };

  for (let i = 0; i < orderedRoots.length; i++) {
    placeSubtree(orderedRoots[i]);
  }

  // Fallback for any disconnected/cyclic node not reached from roots
  for (const n of nodes) {
    if (!rowOf.has(n.id)) {
      const col = colMemo.get(n.id) ?? 0;
      let r = nextFreeRow;
      while (occupied.has(`${col}:${r}`)) r++;
      rowOf.set(n.id, r);
      occupied.add(`${col}:${r}`);
      nextFreeRow = r + 1;
    }
  }

  const colStep = SUPPLY_NODE_WIDTH + SUPPLY_COL_GAP;
  const rowStep = SUPPLY_NODE_HEIGHT + SUPPLY_ROW_GAP;

  let maxCol = 0;
  let maxRow = 0;
  const positionedById = new Map<string, PositionedSupplyNode>();
  const positioned: PositionedSupplyNode[] = [];

  for (const n of nodes) {
    const col = colMemo.get(n.id) ?? 0;
    const row = rowOf.get(n.id) ?? 0;
    if (col > maxCol) maxCol = col;
    if (row > maxRow) maxRow = row;

    const item: PositionedSupplyNode = {
      node: n,
      col,
      row,
      x: Math.round(SUPPLY_PAD_X + col * colStep),
      y: Math.round(SUPPLY_PAD_Y + row * rowStep),
      width: SUPPLY_NODE_WIDTH,
      height: SUPPLY_NODE_HEIGHT,
    };
    positionedById.set(n.id, item);
    positioned.push(item);
  }

  const edges: SupplyGraphEdge[] = [];
  for (const n of nodes) {
    const target = positionedById.get(n.id)!;
    for (const parentId of localParents.get(n.id) ?? []) {
      const src = positionedById.get(parentId);
      if (!src) continue;
      const x1 = src.x + src.width;
      const y1 = src.y + src.height / 2;
      const x2 = target.x;
      const y2 = target.y + target.height / 2;
      const dx = Math.max(24, (x2 - x1) * 0.55);
      const pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
      edges.push({
        id: `${parentId}->${n.id}`,
        fromId: parentId,
        toId: n.id,
        x1,
        y1,
        x2,
        y2,
        pathD,
      });
    }
  }

  const width = Math.round(SUPPLY_PAD_X * 2 + (maxCol + 1) * SUPPLY_NODE_WIDTH + maxCol * SUPPLY_COL_GAP);
  const height = Math.round(SUPPLY_PAD_Y * 2 + (maxRow + 1) * SUPPLY_NODE_HEIGHT + maxRow * SUPPLY_ROW_GAP);

  return { nodes: positioned, edges, width, height, maxCol };
}

/**
 * Classifies any Supply Tree node into one of 12 procedural 3D model archetypes.
 */
export function classifySupplyModelArchetype(node: Pick<SupplyNode, 'id' | 'branchId' | 'nameRu' | 'nameEn'>): SupplyModelArchetype {
  const id = node.id.toLowerCase();
  const name = `${node.nameRu} ${node.nameEn}`.toLowerCase();

  if (node.branchId === 'weapons') return 'weapon';
  if (node.branchId === 'documents' || id.includes('plot_sale') || id.includes('settlement_sale') || id.includes('police_badge') || id.includes('manifest')) {
    return 'document';
  }
  if (node.branchId === 'production' || id.includes('meth_lab') || id.includes('narco_farm') || id.includes('lab_') || id.includes('freezer') || id.includes('fan_') || id.includes('uv_lamp') || id.includes('water_pump') || id.includes('evaporator') || id.includes('refrigerant') || id.includes('production_workbench')) {
    return 'lab';
  }
  if (node.branchId === 'vehicles') {
    if (
      id.startsWith('car_') ||
      name.includes('ecu') ||
      name.includes('турбо') ||
      name.includes('рейка') ||
      name.includes('подвеск') ||
      name.includes('диск') ||
      name.includes('охлажд') ||
      name.includes('багаж') ||
      name.includes('рация')
    ) {
      return 'car-part';
    }
    return 'vehicle';
  }
  if (id.includes('vest') || id.includes('armor_plate')) return 'armor';
  if (id.includes('backpack') || id.includes('belt_') || id.includes('pouch')) return 'bag';
  if (id.includes('afak') || id.includes('painkiller') || id.includes('injector') || id.includes('first_aid')) return 'med';
  if (id.includes('defense_module') || id.includes('alarm') || id.includes('camera_') || id.includes('barbed_wire')) return 'security';
  if (node.branchId === 'gadgets' || id.includes('lockpick') || id.includes('drill') || id.includes('tablet') || id.includes('usb_') || id.includes('deposit_box') || id.includes('grenade') || id.includes('action_camera') || id.includes('radio')) {
    return 'breach';
  }
  if (node.branchId === 'buildings' || id.includes('home_') || id.includes('wall_') || id.includes('garage') || id.includes('workshop_building') || id.includes('storage_building')) {
    return id.includes('car_lift') ? 'car-part' : 'building';
  }
  return 'storage';
}
