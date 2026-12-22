import assert from 'node:assert/strict';
import test from 'node:test';
import { getIconSrc } from '../../data/catalog';
import {
  CASE_TIERS,
  MINES_GRID_SIZE,
  ROULETTE_WHEEL,
  applyRoundOutcome,
  calculateMinesMultiplier,
  crashElapsedForMultiplier,
  crashMultiplierAtElapsed,
  createShuffledDeck,
  DEFAULT_CASINO_STATE,
  evaluateBlackjackHand,
  evaluateRoulettePayout,
  generateCrashPoint,
  generateMinePositions,
  getCaseTierPool,
  rollCaseDrop,
  settleBlackjackRound,
} from './casinoStorage';

test('Crash math generates fair exponential points with house edge and monotonic curve', () => {
  // Low random u -> instant 1.00x bust (house edge ~4%)
  assert.equal(generateCrashPoint(() => 0.01), 1.0);
  // Mid u=0.5 -> 0.96 / 0.5 = 1.92x
  assert.equal(generateCrashPoint(() => 0.5), 1.92);
  // High u=0.95 -> 0.96 / 0.05 = 19.20x
  assert.equal(generateCrashPoint(() => 0.95), 19.2);
  // Extreme u -> capped at 100.00x
  assert.equal(generateCrashPoint(() => 0.99999), 100);

  // Elapsed curve increases monotonically and round-trips accurately
  const t2 = crashElapsedForMultiplier(2.0);
  const m2 = crashMultiplierAtElapsed(t2);
  assert.ok(m2 >= 1.99 && m2 <= 2.01, `Expected ~2.00x at ${t2}ms, got ${m2}`);
});

test('Roulette wheel has 15 slots (7 red, 7 black, 1 green) and accurate payouts', () => {
  assert.equal(ROULETTE_WHEEL.length, 15);
  assert.equal(ROULETTE_WHEEL.filter((s) => s.color === 'green').length, 1);
  assert.equal(ROULETTE_WHEEL.filter((s) => s.color === 'red').length, 7);
  assert.equal(ROULETTE_WHEEL.filter((s) => s.color === 'black').length, 7);

  assert.equal(evaluateRoulettePayout(5_000, 'red', 'red'), 10_000);
  assert.equal(evaluateRoulettePayout(5_000, 'black', 'black'), 10_000);
  assert.equal(evaluateRoulettePayout(5_000, 'green', 'green'), 70_000);
  assert.equal(evaluateRoulettePayout(5_000, 'red', 'black'), 0);
});

test('Mines combinatorial multiplier increases strictly and mine generator places exact count', () => {
  assert.equal(calculateMinesMultiplier(5, 0), 1.0);
  const m1 = calculateMinesMultiplier(5, 1); // 0.97 * (25/20) = 1.21
  const m2 = calculateMinesMultiplier(5, 2); // 0.97 * (25*24)/(20*19) = 1.53
  const m5 = calculateMinesMultiplier(5, 5);
  assert.equal(m1, 1.21);
  assert.equal(m2, 1.53);
  assert.ok(m5 > m2 && m2 > m1);

  const traps = generateMinePositions(7);
  assert.equal(traps.size, 7);
  for (const idx of traps) {
    assert.ok(idx >= 0 && idx < MINES_GRID_SIZE);
  }
});

test('Loot Case pools use only real local-icon ROB RUN items and roll valid drops', () => {
  for (const tier of CASE_TIERS) {
    const sumWeights = tier.weights.reduce((s, w) => s + w.chancePct, 0);
    assert.equal(sumWeights, 100, `Tier ${tier.id} weights must sum to 100%`);
    const pool = getCaseTierPool(tier.id);
    assert.ok(pool.length >= 10, `Tier ${tier.id} pool too small: ${pool.length}`);
    for (const item of pool) {
      assert.ok(getIconSrc(item.id) !== null, `Item ${item.id} lacks local WebP icon`);
      assert.ok(item.value > 0, `Item ${item.id} must have positive fence value`);
    }
    const rolled = rollCaseDrop(tier.id, () => 0.42);
    assert.ok(rolled.value > 0 && rolled.nameRu.length > 0);
  }
});

test('Blackjack evaluates soft Aces, Blackjack 3:2, busts, pushes, and deck size accurately', () => {
  assert.equal(createShuffledDeck(1).length, 52);

  const bj = evaluateBlackjackHand([
    { id: '1', suit: '♠', rank: 'A' },
    { id: '2', suit: '♥', rank: 'K' },
  ]);
  assert.equal(bj.total, 21);
  assert.equal(bj.isBlackjack, true);
  assert.equal(bj.isSoft, true);

  // Double Ace + 9 = 21 (one Ace becomes 1, one stays 11)
  const soft21 = evaluateBlackjackHand([
    { id: '1', suit: '♠', rank: 'A' },
    { id: '2', suit: '♦', rank: 'A' },
    { id: '3', suit: '♣', rank: '9' },
  ]);
  assert.equal(soft21.total, 21);
  assert.equal(soft21.isBlackjack, false);

  const bjSettle = settleBlackjackRound(
    10_000,
    [
      { id: '1', suit: '♠', rank: 'A' },
      { id: '2', suit: '♥', rank: 'Q' },
    ],
    [
      { id: '3', suit: '♣', rank: '10' },
      { id: '4', suit: '♦', rank: '9' },
    ]
  );
  assert.equal(bjSettle.result, 'blackjack');
  assert.equal(bjSettle.payout, 25_000);

  const pushSettle = settleBlackjackRound(
    10_000,
    [
      { id: '1', suit: '♠', rank: '10' },
      { id: '2', suit: '♥', rank: '8' },
    ],
    [
      { id: '3', suit: '♣', rank: '9' },
      { id: '4', suit: '♦', rank: '9' },
    ]
  );
  assert.equal(pushSettle.result, 'push');
  assert.equal(pushSettle.payout, 10_000);
});

test('applyRoundOutcome tracks rounds, best win, max crash multiplier, and best case drop', () => {
  const s1 = applyRoundOutcome(DEFAULT_CASINO_STATE, {
    netProfit: 18_500,
    crashMultiplier: 3.7,
    caseDrop: { itemId: 'gold_bar_1', nameRu: 'Золотой слиток', rarity: 'Легендарный', value: 65_000 },
  });
  assert.equal(s1.stats.roundsPlayed, 1);
  assert.equal(s1.stats.bestWin, 18_500);
  assert.equal(s1.stats.maxCrashMultiplier, 3.7);
  assert.equal(s1.stats.bestCaseDrop?.value, 65_000);

  // Lower drop / loss does not overwrite records
  const s2 = applyRoundOutcome(s1, {
    netProfit: -5_000,
    crashMultiplier: 1.2,
    caseDrop: { itemId: 'cash_1', nameRu: 'Наличные', rarity: 'Необычный', value: 5_000 },
  });
  assert.equal(s2.stats.roundsPlayed, 2);
  assert.equal(s2.stats.bestWin, 18_500);
  assert.equal(s2.stats.maxCrashMultiplier, 3.7);
  assert.equal(s2.stats.bestCaseDrop?.value, 65_000);
});
