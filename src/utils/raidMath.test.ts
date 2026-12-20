import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeDecoderSummary,
  computeTargetDefense,
  computeTargetRemaining,
  formatBagShortName,
} from './raidMath';

const SMALL_HOUSE = { baseDefense: 15, maxDefense: 150 };

test('computeTargetDefense computes preset percentages and bunker bonus accurately', () => {
  assert.equal(computeTargetDefense(SMALL_HOUSE, '0', 15, false), 15);
  assert.equal(computeTargetDefense(SMALL_HOUSE, '0', 15, true), 18);
  assert.equal(computeTargetDefense(SMALL_HOUSE, '25', 15, false), 49);
  assert.equal(computeTargetDefense(SMALL_HOUSE, '50', 15, false), 83);
  assert.equal(computeTargetDefense(SMALL_HOUSE, '100', 15, false), 150);
  assert.equal(computeTargetDefense(SMALL_HOUSE, '100', 15, true), 153);
});

test('computeTargetDefense respects custom defense and clamps bounds', () => {
  assert.equal(computeTargetDefense(SMALL_HOUSE, 'custom', 77, true), 77);
  assert.equal(computeTargetDefense(SMALL_HOUSE, 'custom', 0, false), 1);
  assert.equal(computeTargetDefense(SMALL_HOUSE, 'custom', 1500, false), 999);
});

test('computeDecoderSummary and computeTargetRemaining calculate breach progress', () => {
  const summary = computeDecoderSummary(
    { d1: 2, d2: 1, d3: 2 },
    [1, 3, 5],
    [1250, 13750, 50000]
  );
  assert.equal(summary.totalPoints, 15);
  assert.equal(summary.totalPieces, 5);
  assert.equal(summary.totalCost, 116250);

  const remOpen = computeTargetRemaining(18, summary.totalPoints);
  assert.equal(remOpen.remaining, 3);
  assert.equal(remOpen.breached, false);

  const remBreached = computeTargetRemaining(15, summary.totalPoints);
  assert.equal(remBreached.remaining, 0);
  assert.equal(remBreached.breached, true);
  assert.equal(remBreached.progressPct, 100);
});

test('formatBagShortName capitalizes bag label cleanly for compact pill', () => {
  assert.equal(formatBagShortName({ id: 'none', nameRu: 'Без сумки (карманы)' }), 'Карманы');
  assert.equal(
    formatBagShortName({ id: 'backpack_3', nameRu: 'Спортивная сумка II' }),
    'Сумка II'
  );
  assert.equal(
    formatBagShortName({ id: 'backpack_4', nameRu: 'Спортивная сумка III' }),
    'Сумка III'
  );
});
