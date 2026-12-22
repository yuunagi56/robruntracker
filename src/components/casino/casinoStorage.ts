import { ALL_ITEMS, WEAPONS, getIconSrc } from '../../data/catalog';

export const CASINO_STORAGE_KEY = 'robrun_casino_v1';
export const INITIAL_FUN_BALANCE = 100_000;
export const FREE_TOPUP_THRESHOLD = 5_000;
export const FREE_TOPUP_AMOUNT = 50_000;

export type CasinoGameId = 'crash' | 'roulette' | 'mines' | 'cases' | 'blackjack';

export interface BestCaseDrop {
  itemId: string;
  nameRu: string;
  rarity: string;
  value: number;
}

export interface CasinoStats {
  roundsPlayed: number;
  bestWin: number;
  maxCrashMultiplier: number;
  bestCaseDrop: BestCaseDrop | null;
}

export interface CasinoState {
  balance: number;
  stats: CasinoStats;
}

export const DEFAULT_CASINO_STATE: CasinoState = {
  balance: INITIAL_FUN_BALANCE,
  stats: {
    roundsPlayed: 0,
    bestWin: 0,
    maxCrashMultiplier: 0,
    bestCaseDrop: null,
  },
};

export function loadCasinoState(): CasinoState {
  try {
    const raw = localStorage.getItem(CASINO_STORAGE_KEY);
    if (!raw) return DEFAULT_CASINO_STATE;
    const parsed = JSON.parse(raw) as Partial<CasinoState>;
    const balance =
      typeof parsed.balance === 'number' && Number.isFinite(parsed.balance) && parsed.balance >= 0
        ? Math.round(parsed.balance)
        : INITIAL_FUN_BALANCE;
    const rawStats = (parsed.stats ?? {}) as Partial<CasinoStats>;
    const rawDrop = rawStats.bestCaseDrop;
    const bestCaseDrop: BestCaseDrop | null =
      rawDrop &&
      typeof rawDrop.itemId === 'string' &&
      typeof rawDrop.nameRu === 'string' &&
      typeof rawDrop.rarity === 'string' &&
      typeof rawDrop.value === 'number' &&
      Number.isFinite(rawDrop.value)
        ? {
            itemId: rawDrop.itemId,
            nameRu: rawDrop.nameRu,
            rarity: rawDrop.rarity,
            value: Math.round(rawDrop.value),
          }
        : null;
    return {
      balance,
      stats: {
        roundsPlayed:
          typeof rawStats.roundsPlayed === 'number' && rawStats.roundsPlayed >= 0
            ? Math.round(rawStats.roundsPlayed)
            : 0,
        bestWin:
          typeof rawStats.bestWin === 'number' && rawStats.bestWin >= 0
            ? Math.round(rawStats.bestWin)
            : 0,
        maxCrashMultiplier:
          typeof rawStats.maxCrashMultiplier === 'number' && rawStats.maxCrashMultiplier >= 0
            ? Math.round(rawStats.maxCrashMultiplier * 100) / 100
            : 0,
        bestCaseDrop,
      },
    };
  } catch {
    return DEFAULT_CASINO_STATE;
  }
}

export function saveCasinoState(state: CasinoState): void {
  try {
    localStorage.setItem(CASINO_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function applyRoundOutcome(
  prev: CasinoState,
  opts: {
    netProfit: number;
    crashMultiplier?: number;
    caseDrop?: BestCaseDrop;
  }
): CasinoState {
  const nextBestWin =
    opts.netProfit > prev.stats.bestWin ? Math.round(opts.netProfit) : prev.stats.bestWin;
  const nextMaxCrash =
    opts.crashMultiplier !== undefined && opts.crashMultiplier > prev.stats.maxCrashMultiplier
      ? Math.round(opts.crashMultiplier * 100) / 100
      : prev.stats.maxCrashMultiplier;
  const nextBestDrop =
    opts.caseDrop && (!prev.stats.bestCaseDrop || opts.caseDrop.value > prev.stats.bestCaseDrop.value)
      ? opts.caseDrop
      : prev.stats.bestCaseDrop;

  return {
    ...prev,
    stats: {
      roundsPlayed: prev.stats.roundsPlayed + 1,
      bestWin: nextBestWin,
      maxCrashMultiplier: nextMaxCrash,
      bestCaseDrop: nextBestDrop,
    },
  };
}

/* ==========================================================================
   1. CRASH MATH («Уход от облавы»)
   ========================================================================== */

/**
 * Generates a provably fair-style exponential crash multiplier with ~4% house edge:
 *   M = floor((0.96 / (1 - U)) * 100) / 100, clamped to [1.00, 100.00].
 * Gives ~4% instant 1.00x busts, frequent 1.5x–3x runs, and rare 10x–50x+ spikes.
 */
export function generateCrashPoint(rng: () => number = Math.random): number {
  const u = Math.min(0.999999, Math.max(0, rng()));
  const raw = 0.96 / (1 - u);
  if (raw < 1.0) return 1.0;
  return Math.min(100, Math.floor(raw * 100 + 1e-9) / 100);
}

/** Smooth exponential multiplier curve over elapsed milliseconds (~7.3s to 2.00x, ~16.9s to 5.00x). */
export function crashMultiplierAtElapsed(elapsedMs: number): number {
  const safeMs = Math.max(0, elapsedMs);
  return Math.floor(Math.exp(0.000095 * safeMs) * 100) / 100;
}

export function crashElapsedForMultiplier(multiplier: number): number {
  if (multiplier <= 1) return 0;
  return Math.log(multiplier) / 0.000095;
}

/* ==========================================================================
   2. ROULETTE MATH («Лента Лути-Бея»)
   ========================================================================== */

export type RouletteColor = 'red' | 'black' | 'green';

export interface RouletteSlot {
  index: number;
  num: number;
  color: RouletteColor;
}

/** 15-slot cycle: 1 green/gold Zero (×14), 7 red (×2), 7 black (×2), alternating red/black. */
export const ROULETTE_WHEEL: RouletteSlot[] = [
  { index: 0, num: 0, color: 'green' },
  { index: 1, num: 1, color: 'red' },
  { index: 2, num: 14, color: 'black' },
  { index: 3, num: 2, color: 'red' },
  { index: 4, num: 13, color: 'black' },
  { index: 5, num: 3, color: 'red' },
  { index: 6, num: 12, color: 'black' },
  { index: 7, num: 4, color: 'red' },
  { index: 8, num: 11, color: 'black' },
  { index: 9, num: 5, color: 'red' },
  { index: 10, num: 10, color: 'black' },
  { index: 11, num: 6, color: 'red' },
  { index: 12, num: 9, color: 'black' },
  { index: 13, num: 7, color: 'red' },
  { index: 14, num: 8, color: 'black' },
];

export function getRouletteMultiplier(color: RouletteColor): number {
  return color === 'green' ? 14 : 2;
}

export function evaluateRoulettePayout(
  bet: number,
  pickedColor: RouletteColor,
  landedColor: RouletteColor
): number {
  if (pickedColor !== landedColor) return 0;
  return Math.round(bet * getRouletteMultiplier(pickedColor));
}

/* ==========================================================================
   3. MINES MATH («Взлом сейфов»)
   ========================================================================== */

export const MINES_GRID_SIZE = 25;
export const MINES_OPTIONS = [3, 5, 7, 10] as const;
export type MinesCountOption = (typeof MINES_OPTIONS)[number];

/**
 * Combinatorial survival multiplier with 3% house edge:
 *   P(survive k steps) = product_{i=0..k-1} (25 - m - i) / (25 - i)
 *   Multiplier = floor((0.97 / P) * 100) / 100
 */
export function calculateMinesMultiplier(mines: number, revealedSafe: number): number {
  if (revealedSafe <= 0) return 1.0;
  const maxSafe = MINES_GRID_SIZE - mines;
  if (revealedSafe > maxSafe) return 1.0;

  let prob = 1;
  for (let i = 0; i < revealedSafe; i++) {
    prob *= (MINES_GRID_SIZE - mines - i) / (MINES_GRID_SIZE - i);
  }
  const raw = 0.97 / prob;
  return Math.max(1.01, Math.floor(raw * 100) / 100);
}

export function generateMinePositions(
  mines: number,
  rng: () => number = Math.random
): Set<number> {
  const indices = Array.from({ length: MINES_GRID_SIZE }, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  return new Set(indices.slice(0, mines));
}

/* ==========================================================================
   4. LOOT CASE SIMULATOR («Вскрытие груза»)
   ========================================================================== */

export type CaseTierId = 'street' | 'contraband' | 'federal';

export interface CaseLootEntry {
  id: string;
  nameRu: string;
  rarity: 'Обычный' | 'Необычный' | 'Эпический' | 'Легендарный' | 'Экзотический';
  value: number;
}

export interface CaseRarityWeight {
  rarity: CaseLootEntry['rarity'];
  chancePct: number;
}

export interface CaseTierConfig {
  id: CaseTierId;
  nameRu: string;
  shortName: string;
  price: number;
  iconId: string;
  subtitle: string;
  weights: CaseRarityWeight[];
  minValue: number;
  maxValue: number;
}

export const CASE_TIERS: CaseTierConfig[] = [
  {
    id: 'street',
    nameRu: 'Уличный ящик',
    shortName: 'Уличный',
    price: 25_000,
    iconId: 'cargo_suitcase_2',
    subtitle: 'От уличного лута до эпика, редкий шанс на легендарку',
    weights: [
      { rarity: 'Обычный', chancePct: 24 },
      { rarity: 'Необычный', chancePct: 48 },
      { rarity: 'Эпический', chancePct: 24 },
      { rarity: 'Легендарный', chancePct: 4 },
    ],
    minValue: 2_500,
    maxValue: 180_000,
  },
  {
    id: 'contraband',
    nameRu: 'Контрабандный груз',
    shortName: 'Контрабанда',
    price: 100_000,
    iconId: 'cargo_safe',
    subtitle: 'Эпический и легендарный лут + шанс на WISH, Золотой диск и BIG EGG #53',
    weights: [
      { rarity: 'Необычный', chancePct: 28 },
      { rarity: 'Эпический', chancePct: 44 },
      { rarity: 'Легендарный', chancePct: 22 },
      { rarity: 'Экзотический', chancePct: 6 },
    ],
    minValue: 18_000,
    maxValue: 850_000,
  },
  {
    id: 'federal',
    nameRu: 'Федеральный сейф',
    shortName: 'Федеральный',
    price: 350_000,
    iconId: 'cargo_safe_legendary',
    subtitle: 'Только дорогой пул: высокий риск и огромные экзотические заносы',
    weights: [
      { rarity: 'Эпический', chancePct: 38 },
      { rarity: 'Легендарный', chancePct: 44 },
      { rarity: 'Экзотический', chancePct: 18 },
    ],
    minValue: 60_000,
    maxValue: 2_600_000,
  },
];

const ELIGIBLE_LOOT_CATEGORIES = new Set([
  'Ценности (краденое)',
  'Оружие',
  'Грузы',
]);

const VALID_RARITIES = new Set<CaseLootEntry['rarity']>([
  'Обычный',
  'Необычный',
  'Эпический',
  'Легендарный',
  'Экзотический',
]);

const ALL_CASE_ELIGIBLE_ITEMS: CaseLootEntry[] = (() => {
  const byId = new Map<string, CaseLootEntry>();

  for (const item of ALL_ITEMS) {
    if (!ELIGIBLE_LOOT_CATEGORIES.has(item.categoryRu)) continue;
    if (!VALID_RARITIES.has(item.rarity as CaseLootEntry['rarity'])) continue;
    if (!getIconSrc(item.id)) continue;
    if (item.fenceMin === null || item.fenceMax === null || item.fenceMax <= 0) continue;
    const avg = Math.round((item.fenceMin + item.fenceMax) / 2);
    if (avg < 2_500) continue;
    byId.set(item.id, {
      id: item.id,
      nameRu: item.nameRu,
      rarity: item.rarity as CaseLootEntry['rarity'],
      value: avg,
    });
  }

  for (const w of WEAPONS) {
    if (byId.has(w.id)) continue;
    if (!VALID_RARITIES.has(w.rarity as CaseLootEntry['rarity'])) continue;
    if (!getIconSrc(w.id)) continue;
    if (w.fenceMin === null || w.fenceMax === null || w.fenceMax <= 0) continue;
    const avg = Math.round((w.fenceMin + w.fenceMax) / 2);
    if (avg < 2_500) continue;
    byId.set(w.id, {
      id: w.id,
      nameRu: w.nameRu,
      rarity: w.rarity as CaseLootEntry['rarity'],
      value: avg,
    });
  }

  // Ensure signature exotic collectibles are guaranteed present if they have local icons
  const featuredIds = ['ring_7', 'vinyl_2', 'egg_faberge_1', 'gold_bar_1', 'cargo_safe', 'cargo_safe_legendary'];
  for (const fid of featuredIds) {
    if (byId.has(fid)) continue;
    const it = ALL_ITEMS.find((x) => x.id === fid);
    if (it && getIconSrc(it.id) && it.fenceMin !== null && it.fenceMax !== null) {
      byId.set(it.id, {
        id: it.id,
        nameRu: it.nameRu,
        rarity: it.rarity as CaseLootEntry['rarity'],
        value: Math.round((it.fenceMin + it.fenceMax) / 2),
      });
    }
  }

  return [...byId.values()].sort((a, b) => b.value - a.value);
})();

const CASE_POOLS_BY_TIER: Record<CaseTierId, Record<CaseLootEntry['rarity'], CaseLootEntry[]>> = (() => {
  const buildForTier = (tier: CaseTierConfig) => {
    const map: Record<CaseLootEntry['rarity'], CaseLootEntry[]> = {
      Обычный: [],
      Необычный: [],
      Эпический: [],
      Легендарный: [],
      Экзотический: [],
    };
    for (const entry of ALL_CASE_ELIGIBLE_ITEMS) {
      if (entry.value < tier.minValue || entry.value > tier.maxValue) continue;
      map[entry.rarity].push(entry);
    }
    // Fallback so no active weight bucket is ever empty
    for (const w of tier.weights) {
      if (map[w.rarity].length === 0) {
        map[w.rarity] = ALL_CASE_ELIGIBLE_ITEMS.filter((e) => e.rarity === w.rarity).slice(0, 12);
      }
      if (map[w.rarity].length === 0) {
        map[w.rarity] = ALL_CASE_ELIGIBLE_ITEMS.slice(0, 12);
      }
    }
    return map;
  };

  return {
    street: buildForTier(CASE_TIERS[0]),
    contraband: buildForTier(CASE_TIERS[1]),
    federal: buildForTier(CASE_TIERS[2]),
  };
})();

export function getCaseTierPool(tierId: CaseTierId): CaseLootEntry[] {
  const tier = CASE_TIERS.find((t) => t.id === tierId) ?? CASE_TIERS[0];
  const buckets = CASE_POOLS_BY_TIER[tier.id];
  const combined: CaseLootEntry[] = [];
  for (const w of tier.weights) {
    combined.push(...buckets[w.rarity]);
  }
  return combined.sort((a, b) => b.value - a.value);
}

export function rollCaseDrop(
  tierId: CaseTierId,
  rng: () => number = Math.random
): CaseLootEntry {
  const tier = CASE_TIERS.find((t) => t.id === tierId) ?? CASE_TIERS[0];
  const totalWeight = tier.weights.reduce((s, w) => s + w.chancePct, 0);
  let pick = rng() * totalWeight;
  let chosenRarity = tier.weights[tier.weights.length - 1].rarity;

  for (const w of tier.weights) {
    pick -= w.chancePct;
    if (pick <= 0) {
      chosenRarity = w.rarity;
      break;
    }
  }

  const bucket = CASE_POOLS_BY_TIER[tier.id][chosenRarity];
  const idx = Math.min(bucket.length - 1, Math.floor(rng() * bucket.length));
  return bucket[idx];
}

/* ==========================================================================
   5. BLACKJACK MATH («Стол у Ленни»)
   ========================================================================== */

export type CardSuit = '♠' | '♥' | '♦' | '♣';
export type CardRank = 'A' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '10' | 'J' | 'Q' | 'K';

export interface PlayingCard {
  id: string;
  suit: CardSuit;
  rank: CardRank;
}

const SUITS: CardSuit[] = ['♠', '♥', '♦', '♣'];
const RANKS: CardRank[] = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];

export function createShuffledDeck(
  decks = 4,
  rng: () => number = Math.random
): PlayingCard[] {
  const cards: PlayingCard[] = [];
  let seq = 0;
  for (let d = 0; d < decks; d++) {
    for (const suit of SUITS) {
      for (const rank of RANKS) {
        cards.push({ id: `${d}_${rank}${suit}_${seq++}`, suit, rank });
      }
    }
  }
  for (let i = cards.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function evaluateBlackjackHand(cards: PlayingCard[]): {
  total: number;
  isSoft: boolean;
  isBlackjack: boolean;
  isBust: boolean;
} {
  let total = 0;
  let aces = 0;
  for (const c of cards) {
    if (c.rank === 'A') {
      aces += 1;
      total += 11;
    } else if (c.rank === 'K' || c.rank === 'Q' || c.rank === 'J') {
      total += 10;
    } else {
      total += Number(c.rank);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  return {
    total,
    isSoft: aces > 0 && total <= 21,
    isBlackjack: cards.length === 2 && total === 21,
    isBust: total > 21,
  };
}

export type BlackjackResult = 'blackjack' | 'win' | 'push' | 'lose';

export function settleBlackjackRound(
  bet: number,
  playerCards: PlayingCard[],
  dealerCards: PlayingCard[]
): { result: BlackjackResult; payout: number } {
  const p = evaluateBlackjackHand(playerCards);
  const d = evaluateBlackjackHand(dealerCards);

  if (p.isBust) return { result: 'lose', payout: 0 };
  if (p.isBlackjack && !d.isBlackjack) {
    return { result: 'blackjack', payout: Math.round(bet * 2.5) };
  }
  if (d.isBlackjack && !p.isBlackjack) {
    return { result: 'lose', payout: 0 };
  }
  if (d.isBust || p.total > d.total) {
    return { result: 'win', payout: Math.round(bet * 2) };
  }
  if (p.total === d.total) {
    return { result: 'push', payout: Math.round(bet) };
  }
  return { result: 'lose', payout: 0 };
}
