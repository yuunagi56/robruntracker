import test from 'node:test';
import assert from 'node:assert/strict';
import mapPinsRaw from '../data/map-pins.json';
import type { MapPin } from '../types';
import { buildMapClusters } from './mapClustering';

const ALL_PINS = mapPinsRaw as unknown as MapPin[];

test('buildMapClusters keeps every pair of clusters separated >= 11.2% at zoom 1.0', () => {
  const clusters = buildMapClusters(ALL_PINS, 1);
  assert.ok(clusters.length > 0);
  const totalPins = clusters.reduce((s, c) => s + c.pins.length, 0);
  assert.equal(totalPins, ALL_PINS.length);

  for (let i = 0; i < clusters.length; i++) {
    for (let j = i + 1; j < clusters.length; j++) {
      const dist = Math.hypot(
        clusters[i].xPct - clusters[j].xPct,
        clusters[i].yPct - clusters[j].yPct
      );
      assert.ok(
        dist >= 11.2 - 1e-6,
        `Clusters ${clusters[i].id} and ${clusters[j].id} too close: ${dist.toFixed(2)}%`
      );
    }
  }
});

test('buildMapClusters splits all pins individually at zoom >= 1.75', () => {
  const clusters = buildMapClusters(ALL_PINS, 2.0);
  assert.equal(clusters.length, ALL_PINS.length);
  assert.ok(clusters.every((c) => c.pins.length === 1));
});
