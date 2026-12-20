import type { BagSpec, RaidBuildingSpec } from '../types';

export type DefensePreset = '0' | '25' | '50' | '100' | 'custom';

export interface DecoderCounts {
  d1: number;
  d2: number;
  d3: number;
}

export const BUNKER_DEFENSE_BONUS = 3;

export function computeTargetDefense(
  building: Pick<RaidBuildingSpec, 'baseDefense' | 'maxDefense'>,
  preset: DefensePreset,
  customDefense: number,
  nearBunker: boolean
): number {
  const bunkerBonus = nearBunker ? BUNKER_DEFENSE_BONUS : 0;
  if (preset === 'custom') {
    return Math.max(1, Math.min(999, Math.round(customDefense) || 1));
  }
  const extraRange = Math.max(0, building.maxDefense - building.baseDefense);
  const ratio =
    preset === '0' ? 0 : preset === '25' ? 0.25 : preset === '50' ? 0.5 : 1;
  return Math.round(building.baseDefense + extraRange * ratio) + bunkerBonus;
}

export function computeDecoderSummary(
  counts: DecoderCounts,
  tierPoints: readonly [number, number, number],
  tierCosts: readonly [number, number, number]
) {
  const pts1 = counts.d1 * tierPoints[0];
  const pts2 = counts.d2 * tierPoints[1];
  const pts3 = counts.d3 * tierPoints[2];
  const totalPoints = pts1 + pts2 + pts3;
  const totalPieces = counts.d1 + counts.d2 + counts.d3;
  const totalCost =
    counts.d1 * tierCosts[0] +
    counts.d2 * tierCosts[1] +
    counts.d3 * tierCosts[2];

  return { pts1, pts2, pts3, totalPoints, totalPieces, totalCost };
}

export function computeTargetRemaining(targetDefense: number, spentPoints: number) {
  const safeTarget = Math.max(0, targetDefense);
  const remaining = Math.max(0, safeTarget - Math.max(0, spentPoints));
  const breached = safeTarget > 0 && remaining === 0;
  const progressPct =
    safeTarget > 0 ? Math.min(100, (Math.max(0, spentPoints) / safeTarget) * 100) : 0;
  return { remaining, breached, progressPct };
}

export function formatBagShortName(bag: Pick<BagSpec, 'id' | 'nameRu'>): string {
  if (bag.id === 'none') return 'Карманы';
  const cleaned = bag.nameRu.replace(/^Спортивная\s+/i, '').trim();
  if (!cleaned) return bag.nameRu;
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}
