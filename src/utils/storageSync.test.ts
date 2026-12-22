import assert from 'node:assert/strict';
import test from 'node:test';
import { VERIFIED_BARTER_RECIPES, evaluateBarterRecipe } from '../data/barters';
import { buildLoadoutForBudgetFiltered } from '../data/catalog';
import { SUPPLY_BY_ITEM_ID, SUPPLY_NODE_IDS, SUPPLY_NODES_BY_ID } from '../data/supplyCatalog';
import {
  decodeBackupCode,
  decodeUnlockedBitmask,
  encodeBackupCode,
  encodeUnlockedBitmask,
} from './storageSync';
import {
  calculateMultiGoalCost,
  formatUsdCompact,
  isLoadoutItemUnlocked,
} from './supplyTree';

test('formatUsdCompact formats small, thousands, and millions cleanly for graph nodes', () => {
  assert.equal(formatUsdCompact(0), 'Старт');
  assert.equal(formatUsdCompact(null), 'Старт');
  assert.equal(formatUsdCompact(750), '750\u00A0$');
  assert.equal(formatUsdCompact(15_000), '15k\u00A0$');
  assert.equal(formatUsdCompact(400_000), '400k\u00A0$');
  assert.equal(formatUsdCompact(1_000_000), '1M\u00A0$');
  assert.equal(formatUsdCompact(1_600_000), '1.6M\u00A0$');
});

test('calculateMultiGoalCost deduplicates shared prerequisites across multiple wipe goals', () => {
  // longhorn_wild is a prerequisite of buletti_soltempra
  const parent = SUPPLY_NODES_BY_ID['longhorn_wild'];
  const child = SUPPLY_NODES_BY_ID['buletti_soltempra'];
  assert.ok(parent && child, 'expected longhorn_wild & buletti_soltempra in supply catalog');

  const combined = calculateMultiGoalCost(
    ['longhorn_wild', 'buletti_soltempra'],
    SUPPLY_NODES_BY_ID,
    new Set(),
    200_000
  );
  const justChild = calculateMultiGoalCost(
    ['buletti_soltempra'],
    SUPPLY_NODES_BY_ID,
    new Set(),
    200_000
  );

  // Since longhorn_wild is an ancestor of buletti_soltempra, targeting both must cost the same as targeting buletti_soltempra alone
  assert.equal(combined.totalRequiredUsd, justChild.totalRequiredUsd);
  assert.equal(combined.remainingUsd, Math.max(0, justChild.totalRequiredUsd - 200_000));
  assert.equal(new Set(combined.missingNodeIds).size, combined.missingNodeIds.length);
});

test('isLoadoutItemUnlocked unlocks starter items by default and gates researched items', () => {
  const emptyUnlocked = new Set<string>();
  // Ammo is not gated by a Supply Tree node -> always unlocked
  assert.equal(isLoadoutItemUnlocked('ammo_9mm', emptyUnlocked, SUPPLY_BY_ITEM_ID), true);

  // High-tier weapon requires its supply node
  const gatedNode = SUPPLY_BY_ITEM_ID['srreaper_m1'];
  assert.ok(gatedNode, 'expected srreaper_m1 supply node');
  assert.equal(isLoadoutItemUnlocked('srreaper_m1', emptyUnlocked, SUPPLY_BY_ITEM_ID), false);
  assert.equal(
    isLoadoutItemUnlocked('srreaper_m1', new Set([gatedNode.id]), SUPPLY_BY_ITEM_ID),
    true
  );
});

test('buildLoadoutForBudgetFiltered respects allowed-item filter strictly', () => {
  const allowedSet = new Set(['pistol_1_1', 'ammo_9mm', 'afak_1', 'vest_1']);
  const result = buildLoadoutForBudgetFiltered(200_000, (id) => allowedSet.has(id));
  for (const itemId of Object.keys(result)) {
    assert.ok(allowedSet.has(itemId), `Unexpected locked item selected: ${itemId}`);
  }
});

test('encodeUnlockedBitmask and decodeUnlockedBitmask round-trip compactly for all 173 nodes', () => {
  const sample = [
    SUPPLY_NODE_IDS[0],
    SUPPLY_NODE_IDS[17],
    SUPPLY_NODE_IDS[88],
    SUPPLY_NODE_IDS[SUPPLY_NODE_IDS.length - 1],
  ];
  const mask = encodeUnlockedBitmask(sample, SUPPLY_NODE_IDS);
  assert.ok(mask.length <= 40, `Expected compact bitmask <= 40 chars, got ${mask.length}`);
  const decoded = decodeUnlockedBitmask(mask, SUPPLY_NODE_IDS);
  assert.deepEqual(decoded, sample);
});

test('encodeBackupCode and decodeBackupCode round-trip progress and reject corrupted strings', () => {
  const payload = {
    unlockedIds: [SUPPLY_NODE_IDS[0], SUPPLY_NODE_IDS[5], SUPPLY_NODE_IDS[42]],
    wipeGoal: { nodeIds: [SUPPLY_NODE_IDS[10], SUPPLY_NODE_IDS[20]], savedUsd: 350_000 },
    savedPresets: [
      { id: 'p1', name: 'Бюджетный рейд', items: { afak_1: 2 }, createdAt: 1700000000000 },
    ],
    customBarters: [
      {
        id: 'b1',
        name: 'Тест бартер',
        targetItemId: 'decoder_2',
        cashCost: 10_000,
        ingredients: [{ itemId: 'decoder_1', qty: 3 }],
      },
    ],
    theme: 'noir' as const,
    bagId: 'backpack_4',
  };

  const code = encodeBackupCode(payload, SUPPLY_NODE_IDS);
  assert.ok(code.startsWith('RR1-'));

  const decoded = decodeBackupCode(code, SUPPLY_NODE_IDS);
  assert.equal(decoded.ok, true);
  if (decoded.ok) {
    assert.deepEqual(decoded.data.unlockedIds, payload.unlockedIds);
    assert.deepEqual(decoded.data.wipeGoal, payload.wipeGoal);
    assert.equal(decoded.data.savedPresets.length, 1);
    assert.equal(decoded.data.customBarters.length, 1);
    assert.equal(decoded.data.theme, 'noir');
    assert.equal(decoded.data.bagId, 'backpack_4');
    assert.equal(decoded.stats.unlockedCount, 3);
  }

  assert.equal(decodeBackupCode('', SUPPLY_NODE_IDS).ok, false);
  assert.equal(decodeBackupCode('INVALID-CODE', SUPPLY_NODE_IDS).ok, false);
  assert.equal(decodeBackupCode('RR1-%%%not-base64%%%', SUPPLY_NODE_IDS).ok, false);
});

test('evaluateBarterRecipe computes accurate savings and verdicts on real catalog prices', () => {
  const decoderRecipe = VERIFIED_BARTER_RECIPES.find((r) => r.targetItemId === 'decoder_2');
  assert.ok(decoderRecipe);
  const evalBuy = evaluateBarterRecipe(decoderRecipe, 'buy');
  assert.equal(evalBuy.cashCost, 10_000);
  assert.ok(evalBuy.targetBuyPrice !== null && evalBuy.targetBuyPrice > 0);
  assert.equal(evalBuy.totalCraftCost, evalBuy.ingredientsCost + 10_000);
  assert.equal(evalBuy.savings, evalBuy.targetBuyPrice - evalBuy.totalCraftCost);

  // Profitable custom craft: 1x decoder_1 + 1000 $ for decoder_2 (13 750 $) -> must say 'barter'
  const profitable = evaluateBarterRecipe(
    {
      id: 'cheap',
      name: 'Дешёвый обмен',
      targetItemId: 'decoder_2',
      cashCost: 1_000,
      ingredients: [{ itemId: 'decoder_1', qty: 1 }],
    },
    'fence'
  );
  assert.equal(profitable.verdict, 'barter');
  assert.ok((profitable.savings ?? 0) > 0);
});
