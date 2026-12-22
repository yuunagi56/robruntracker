import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DECODER_2_BASE_BARTER_COST,
  SUSPICIOUS_DOOR_BARTERS,
  compareDecoder2Variants,
  evaluateSuspiciousDoorDeal,
} from '../data/barters';
import { ITEMS_BY_ID, buildLoadoutForBudgetFiltered } from '../data/catalog';
import { SUPPLY_BY_ITEM_ID, SUPPLY_NODE_IDS, SUPPLY_NODES_BY_ID } from '../data/supplyCatalog';
import { RESOLVED_THEME_IDS, THEMES, THEME_BG_HEX, isLightTheme, normalizeThemeId } from '../data/themes';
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

  assert.equal(combined.totalRequiredUsd, justChild.totalRequiredUsd);
  assert.equal(combined.remainingUsd, Math.max(0, justChild.totalRequiredUsd - 200_000));
  assert.equal(new Set(combined.missingNodeIds).size, combined.missingNodeIds.length);
});

test('isLoadoutItemUnlocked unlocks starter items by default and gates researched items', () => {
  const emptyUnlocked = new Set<string>();
  assert.equal(isLoadoutItemUnlocked('ammo_9mm', emptyUnlocked, SUPPLY_BY_ITEM_ID), true);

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

test('encodeBackupCode and decodeBackupCode keep backward compatibility with legacy custom barters field', () => {
  const legacyPayload = {
    unlockedIds: [SUPPLY_NODE_IDS[0], SUPPLY_NODE_IDS[5], SUPPLY_NODE_IDS[42]],
    wipeGoal: { nodeIds: [SUPPLY_NODE_IDS[10], SUPPLY_NODE_IDS[20]], savedUsd: 350_000 },
    savedPresets: [
      { id: 'p1', name: 'Бюджетный рейд', items: { afak_1: 2 }, createdAt: 1700000000000 },
    ],
    customBarters: [
      {
        id: 'b1',
        name: 'Старый кастомный бартер',
        targetItemId: 'decoder_2',
        cashCost: 10_000,
        ingredients: [{ itemId: 'decoder_1', qty: 3 }],
      },
    ],
    theme: 'crimson' as const,
    bagId: 'backpack_4',
  };

  const legacyCode = encodeBackupCode(legacyPayload, SUPPLY_NODE_IDS);
  assert.ok(legacyCode.startsWith('RR1-'));

  const decodedLegacy = decodeBackupCode(legacyCode, SUPPLY_NODE_IDS);
  assert.equal(decodedLegacy.ok, true);
  if (decodedLegacy.ok) {
    assert.deepEqual(decodedLegacy.data.unlockedIds, legacyPayload.unlockedIds);
    assert.deepEqual(decodedLegacy.data.wipeGoal, legacyPayload.wipeGoal);
    assert.equal(decodedLegacy.data.savedPresets.length, 1);
    assert.equal(decodedLegacy.data.theme, 'crimson');
    assert.equal(decodedLegacy.data.bagId, 'backpack_4');
    assert.equal(decodedLegacy.stats.unlockedCount, 3);
  }

  // Legacy 'noir' and 'paper' backup codes migrate seamlessly to 'dark' and 'light'
  const oldNoirRaw = Buffer.from(
    JSON.stringify({ v: 1, u: '', g: { n: [], s: 0 }, p: [], th: 'noir', bag: 'backpack_3' }),
    'utf8'
  )
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const decodedOldNoir = decodeBackupCode(`RR1-${oldNoirRaw}`, SUPPLY_NODE_IDS);
  assert.equal(decodedOldNoir.ok, true);
  if (decodedOldNoir.ok) {
    assert.equal(decodedOldNoir.data.theme, 'dark');
  }

  const oldPaperRaw = Buffer.from(
    JSON.stringify({ v: 1, u: '', g: { n: [], s: 0 }, p: [], th: 'paper', bag: 'backpack_3' }),
    'utf8'
  )
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const decodedOldPaper = decodeBackupCode(`RR1-${oldPaperRaw}`, SUPPLY_NODE_IDS);
  assert.equal(decodedOldPaper.ok, true);
  if (decodedOldPaper.ok) {
    assert.equal(decodedOldPaper.data.theme, 'light');
  }

  // Unknown theme ID in backup safely falls back to 'auto'
  const unknownThemeRaw = Buffer.from(
    JSON.stringify({ v: 1, u: '', g: { n: [], s: 0 }, p: [], th: 'legacy_neon_999' }),
    'utf8'
  )
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const decodedUnknown = decodeBackupCode(`RR1-${unknownThemeRaw}`, SUPPLY_NODE_IDS);
  assert.equal(decodedUnknown.ok, true);
  if (decodedUnknown.ok) {
    assert.equal(decodedUnknown.data.theme, 'auto');
  }

  // New backup code without customBarters also round-trips cleanly
  const newCode = encodeBackupCode(
    {
      unlockedIds: legacyPayload.unlockedIds,
      wipeGoal: legacyPayload.wipeGoal,
      savedPresets: legacyPayload.savedPresets,
      theme: 'sand',
      bagId: 'backpack_3',
    },
    SUPPLY_NODE_IDS
  );
  const decodedNew = decodeBackupCode(newCode, SUPPLY_NODE_IDS);
  assert.equal(decodedNew.ok, true);
  if (decodedNew.ok) {
    assert.deepEqual(decodedNew.data.unlockedIds, legacyPayload.unlockedIds);
    assert.equal(decodedNew.data.theme, 'sand');
  }

  assert.equal(decodeBackupCode('', SUPPLY_NODE_IDS).ok, false);
  assert.equal(decodeBackupCode('INVALID-CODE', SUPPLY_NODE_IDS).ok, false);
  assert.equal(decodeBackupCode('RR1-%%%not-base64%%%', SUPPLY_NODE_IDS).ok, false);
});

test('9-theme registry has valid hex codes, legacy migration, and safe fallbacks', () => {
  assert.equal(THEMES.length, 9);
  assert.equal(new Set(THEMES.map((t) => t.id)).size, 9);
  for (const id of RESOLVED_THEME_IDS) {
    assert.match(THEME_BG_HEX[id], /^#[0-9a-f]{6}$/i);
  }
  assert.equal(normalizeThemeId('noir'), 'dark');
  assert.equal(normalizeThemeId('paper'), 'light');
  assert.equal(normalizeThemeId('CRIMSON'), 'crimson');
  assert.equal(normalizeThemeId('unknown_theme'), 'auto');
  assert.equal(normalizeThemeId(null), 'auto');
  assert.equal(isLightTheme('light'), true);
  assert.equal(isLightTheme('sand'), true);
  assert.equal(isLightTheme('dark'), false);
  assert.equal(isLightTheme('crimson'), false);
  assert.equal(isLightTheme('arctic'), false);
});

test('SUSPICIOUS_DOOR_BARTERS has all 9 real deals backed by robrun-data.json with accurate verdicts', () => {
  assert.equal(SUSPICIOUS_DOOR_BARTERS.length, 9);
  assert.equal(DECODER_2_BASE_BARTER_COST, 13_750);

  // Every result and ingredient ID must exist in robrun-data.json
  for (const deal of SUSPICIOUS_DOOR_BARTERS) {
    assert.ok(ITEMS_BY_ID[deal.resultItemId], `Missing result item ${deal.resultItemId}`);
    for (const ing of deal.ingredients) {
      assert.ok(ITEMS_BY_ID[ing.itemId], `Missing ingredient item ${ing.itemId}`);
    }
  }

  // Deal #5: defense_module_3 is directly buyable (250k); barter costs 300k (fence) / 350k (buy) -> verdict 'buy'
  const fuseDeal = SUSPICIOUS_DOOR_BARTERS.find((d) => d.id === 'door_defense_module_3')!;
  assert.equal(fuseDeal.isDirectlyBuyable, true);
  const fuseFence = evaluateSuspiciousDoorDeal(fuseDeal, 'fence');
  assert.equal(fuseFence.totalCost, 300_000);
  assert.equal(fuseFence.shopPrice, 250_000);
  assert.equal(fuseFence.savings, -50_000);
  assert.equal(fuseFence.verdict, 'buy');
  assert.deepEqual(fuseFence.buyableIngredients, { defense_module_2: 1 });

  // Deal #6 & #7: Decoder II variants are NOT directly buyable -> verdict 'barter-only', never fake 0 $ comparison
  const decVar1 = evaluateSuspiciousDoorDeal(
    SUSPICIOUS_DOOR_BARTERS.find((d) => d.id === 'door_decoder_2_decoders')!,
    'buy'
  );
  assert.equal(decVar1.verdict, 'barter-only');
  assert.equal(decVar1.shopPrice, null);
  assert.equal(decVar1.totalCost, 13_750);
  assert.equal(decVar1.ingredientBreakdown[0].source, 'loot-fallback');

  // Variant comparison flips accurately between fence mode (camera cheaper) and buy mode (decoders cheaper)
  const cmpFence = compareDecoder2Variants('fence');
  assert.equal(cmpFence.cheaperDealId, 'door_decoder_2_camera');
  assert.equal(cmpFence.savingsDiff, 13_750 - 1_875);

  const cmpBuy = compareDecoder2Variants('buy');
  assert.equal(cmpBuy.cheaperDealId, 'door_decoder_2_decoders');
  assert.equal(cmpBuy.savingsDiff, 15_000 - 13_750);

  // Deal #8: police_badge_2 is directly buyable (40k); fence = 15k (save 25k), buy = 120k (overpay 80k)
  const badgeDeal = SUSPICIOUS_DOOR_BARTERS.find((d) => d.id === 'door_police_badge_2')!;
  const badgeFence = evaluateSuspiciousDoorDeal(badgeDeal, 'fence');
  assert.equal(badgeFence.verdict, 'barter');
  assert.equal(badgeFence.savings, 25_000);
  const badgeBuy = evaluateSuspiciousDoorDeal(badgeDeal, 'buy');
  assert.equal(badgeBuy.verdict, 'buy');
  assert.equal(badgeBuy.savings, -80_000);

  // Deal #9: evict_plot_1 evaluates 50× decoder_2 + 5× decoder_3 without infinite recursion
  const evictDeal = SUSPICIOUS_DOOR_BARTERS.find((d) => d.id === 'door_evict_plot_1')!;
  const evictFence = evaluateSuspiciousDoorDeal(evictDeal, 'fence');
  assert.equal(evictFence.verdict, 'barter-only');
  assert.equal(evictFence.totalCost, 50 * 6_250 + 5 * 50_000);
  const evictBuy = evaluateSuspiciousDoorDeal(evictDeal, 'buy');
  assert.equal(evictBuy.totalCost, 50 * 13_750 + 5 * 50_000);
  assert.equal(evictBuy.ingredientBreakdown[0].source, 'barter-nested');
  assert.equal(evictBuy.ingredientBreakdown[1].source, 'loot-fallback');
  assert.deepEqual(evictBuy.buyableIngredients, {});
});
