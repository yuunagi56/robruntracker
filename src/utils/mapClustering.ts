import type { MapPin } from '../types';

export interface PinCluster {
  id: string;
  pins: MapPin[];
  xPct: number;
  yPct: number;
  topTier: MapPin['tier'];
}

export const TIER_RANK: Record<MapPin['tier'], number> = {
  S: 4,
  A: 3,
  B: 2,
  C: 1,
};

function getTopTier(pins: MapPin[]): MapPin['tier'] {
  return pins.reduce<MapPin['tier']>(
    (best, p) => (TIER_RANK[p.tier] > TIER_RANK[best] ? p.tier : best),
    pins[0].tier
  );
}

/**
 * Iterative centroid-merging clusterer.
 * Guarantees no two rendered clusters/pins are closer than the merge threshold
 * so circular markers never visually overlap on narrow 360px screens.
 */
export function buildMapClusters(pins: MapPin[], zoom: number): PinCluster[] {
  if (pins.length === 0) return [];
  if (zoom >= 1.75) {
    return pins.map((p) => ({
      id: p.id,
      pins: [p],
      xPct: p.xPct,
      yPct: p.yPct,
      topTier: p.tier,
    }));
  }

  const threshold = zoom < 1.35 ? 11.2 : 6.8;

  // Start with one cluster per pin
  let groups: { pins: MapPin[]; xPct: number; yPct: number }[] = pins.map((p) => ({
    pins: [p],
    xPct: p.xPct,
    yPct: p.yPct,
  }));

  // Repeatedly merge the closest pair of clusters until every pair is separated >= threshold
  while (groups.length > 1) {
    let bestI = -1;
    let bestJ = -1;
    let bestDist = Infinity;

    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const dist = Math.hypot(
          groups[i].xPct - groups[j].xPct,
          groups[i].yPct - groups[j].yPct
        );
        if (dist < bestDist) {
          bestDist = dist;
          bestI = i;
          bestJ = j;
        }
      }
    }

    if (bestDist >= threshold || bestI === -1 || bestJ === -1) break;

    const mergedPins = [...groups[bestI].pins, ...groups[bestJ].pins];
    const avgX = mergedPins.reduce((s, p) => s + p.xPct, 0) / mergedPins.length;
    const avgY = mergedPins.reduce((s, p) => s + p.yPct, 0) / mergedPins.length;

    groups[bestI] = { pins: mergedPins, xPct: avgX, yPct: avgY };
    groups.splice(bestJ, 1);
  }

  return groups.map((g) => {
    const sortedPins = [...g.pins].sort(
      (a, b) => TIER_RANK[b.tier] - TIER_RANK[a.tier] || b.totalPoints - a.totalPoints
    );
    return {
      id:
        sortedPins.length === 1
          ? sortedPins[0].id
          : `cluster-${sortedPins.map((p) => p.id).join('_')}`,
      pins: sortedPins,
      xPct: g.xPct,
      yPct: g.yPct,
      topTier: getTopTier(sortedPins),
    };
  });
}
