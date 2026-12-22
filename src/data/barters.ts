import { DECODER_TIERS, FUSE_TIERS, ITEMS_BY_ID, WEAPONS_BY_ID } from './catalog';

export type IngredientPriceMode = 'fence' | 'buy';

export interface SuspiciousDoorIngredient {
  itemId: string;
  qty: number;
}

export interface SuspiciousDoorDeal {
  id: string;
  order: number;
  resultItemId: string;
  resultName: string;
  resultSubtitle?: string;
  variantGroup?: 'decoder_2';
  /** Explicit flag: true ONLY if the target item is genuinely sold in the shop / Supply Tree. */
  isDirectlyBuyable: boolean;
  /** Direct shop price (non-null ONLY when isDirectlyBuyable is true). */
  shopPrice: number | null;
  ingredients: SuspiciousDoorIngredient[];
  cashCost: number;
}

export type IngredientPriceSource = 'fence' | 'shop' | 'loot-fallback' | 'barter-nested';

export interface EvaluatedIngredient {
  itemId: string;
  nameRu: string;
  rarity: string;
  qty: number;
  unitPrice: number;
  subtotal: number;
  source: IngredientPriceSource;
  isShopBuyable: boolean;
}

export type BarterVerdict = 'barter' | 'buy' | 'equal' | 'barter-only';

export interface SuspiciousDoorEvaluation {
  deal: SuspiciousDoorDeal;
  ingredientsCost: number;
  cashCost: number;
  totalCost: number;
  isDirectlyBuyable: boolean;
  shopPrice: number | null;
  resultRarity: string;
  resultFenceMin: number | null;
  resultFenceMax: number | null;
  /** Positive means bartering saves money vs buying directly; null when not directly buyable. */
  savings: number | null;
  verdict: BarterVerdict;
  ingredientBreakdown: EvaluatedIngredient[];
  /** Only ingredients that have a real shop buyPrice > 0 (eligible for "+ Ингредиенты в закуп"). */
  buyableIngredients: Record<string, number>;
  buyableIngredientsLabel: string;
}

function getFenceAverage(itemId: string): number {
  const src = WEAPONS_BY_ID[itemId] ?? ITEMS_BY_ID[itemId];
  if (src) {
    if (src.fenceMin !== null && src.fenceMax !== null) {
      return Math.round((src.fenceMin + src.fenceMax) / 2);
    }
    if (src.fenceMin !== null) return src.fenceMin;
    if (src.fenceMax !== null) return src.fenceMax;
  }
  const dec = DECODER_TIERS.find((d) => d.id === itemId);
  if (dec) return Math.round((dec.fenceMin + dec.fenceMax) / 2);
  return 0;
}

function getRealShopBuyPrice(itemId: string): number | null {
  const src = WEAPONS_BY_ID[itemId] ?? ITEMS_BY_ID[itemId];
  if (src?.buyPrice !== null && src?.buyPrice !== undefined && src.buyPrice > 0) {
    return src.buyPrice;
  }
  return null;
}

/**
 * Base barter cost of Decoder II (3× Decoder I + 10 000 $ = 13 750 $),
 * computed non-recursively to avoid cycles when evaluating Deal #9.
 */
export const DECODER_2_BASE_BARTER_COST = 3 * getFenceAverage('decoder_1') + 10_000;

/**
 * All 9 verified in-game trades of «Подозрительная дверь» in exact in-game order.
 * Every resultItemId and ingredient itemId matches src/data/robrun-data.json and public/icons-webp/.
 */
export const SUSPICIOUS_DOOR_BARTERS: SuspiciousDoorDeal[] = [
  {
    id: 'door_vip_key_4',
    order: 1,
    resultItemId: 'vip_key_4',
    resultName: 'ID-карта №4 (синяя, Полиция)',
    resultSubtitle: 'Комната арсенала · Полицейский участок',
    isDirectlyBuyable: false,
    shopPrice: null,
    ingredients: [{ itemId: 'police_evidence_1', qty: 20 }],
    cashCost: 0,
  },
  {
    id: 'door_vip_key_5',
    order: 2,
    resultItemId: 'vip_key_5',
    resultName: 'ID-карта №5 (зелёная, Банк FNB)',
    resultSubtitle: 'Золотохранилище · Банк',
    isDirectlyBuyable: false,
    shopPrice: null,
    ingredients: [{ itemId: 'deposit_box_1_cumulative', qty: 1 }],
    cashCost: 0,
  },
  {
    id: 'door_drill_1',
    order: 3,
    resultItemId: 'drill_1',
    resultName: 'Бур',
    resultSubtitle: 'Взлом золотохранилища и банковских сейфов',
    isDirectlyBuyable: false,
    shopPrice: null,
    ingredients: [
      { itemId: 'action_camera_1_cumulative', qty: 1 },
      { itemId: 'usb_1_cumulative', qty: 2 },
    ],
    cashCost: 50_000,
  },
  {
    id: 'door_glass_cutter_1',
    order: 4,
    resultItemId: 'glass_cutter_1',
    resultName: 'Стеклорез',
    resultSubtitle: 'Тихое вскрытие витрин и стёкол',
    isDirectlyBuyable: false,
    shopPrice: null,
    ingredients: [{ itemId: 'tablet_1_cumulative', qty: 3 }],
    cashCost: 0,
  },
  {
    id: 'door_defense_module_3',
    order: 5,
    resultItemId: 'defense_module_3',
    resultName: 'Электронный предохранитель III',
    resultSubtitle: 'Также доступен в Поставках (Тир III)',
    isDirectlyBuyable: true,
    shopPrice: getRealShopBuyPrice('defense_module_3'),
    ingredients: [{ itemId: 'defense_module_2', qty: 1 }],
    cashCost: 250_000,
  },
  {
    id: 'door_decoder_2_decoders',
    order: 6,
    resultItemId: 'decoder_2',
    resultName: 'Декодер II',
    resultSubtitle: 'Вариант 1 · через Декодер I и наличные',
    variantGroup: 'decoder_2',
    isDirectlyBuyable: false,
    shopPrice: null,
    ingredients: [{ itemId: 'decoder_1', qty: 3 }],
    cashCost: 10_000,
  },
  {
    id: 'door_decoder_2_camera',
    order: 7,
    resultItemId: 'decoder_2',
    resultName: 'Декодер II',
    resultSubtitle: 'Вариант 2 · через заполненную Экшн-камеру',
    variantGroup: 'decoder_2',
    isDirectlyBuyable: false,
    shopPrice: null,
    ingredients: [{ itemId: 'action_camera_1_cumulative', qty: 1 }],
    cashCost: 0,
  },
  {
    id: 'door_police_badge_2',
    order: 8,
    resultItemId: 'police_badge_2',
    resultName: 'Жетон лейтенанта',
    resultSubtitle: 'Также доступен в Поставках (Тир II)',
    isDirectlyBuyable: true,
    shopPrice: getRealShopBuyPrice('police_badge_2'),
    ingredients: [{ itemId: 'police_badge_1', qty: 15 }],
    cashCost: 0,
  },
  {
    id: 'door_evict_plot_1',
    order: 9,
    resultItemId: 'evict_plot_1',
    resultName: 'Право на выселение',
    resultSubtitle: 'Снос чужого участка на сервере',
    isDirectlyBuyable: false,
    shopPrice: null,
    ingredients: [
      { itemId: 'decoder_2', qty: 50 },
      { itemId: 'decoder_3', qty: 5 },
    ],
    cashCost: 0,
  },
];

export function getBarterItemDisplayName(itemId: string): string {
  const dec = DECODER_TIERS.find((d) => d.id === itemId);
  if (dec) return dec.shortName;
  const fuse = FUSE_TIERS.find((f) => f.id === itemId);
  if (fuse) return fuse.nameRu;
  const src = WEAPONS_BY_ID[itemId] ?? ITEMS_BY_ID[itemId];
  return src?.nameRu ?? itemId;
}

export function getIngredientValuation(
  itemId: string,
  mode: IngredientPriceMode
): { unitPrice: number; source: IngredientPriceSource; isShopBuyable: boolean } {
  const shopPrice = getRealShopBuyPrice(itemId);
  const isShopBuyable = shopPrice !== null;

  if (mode === 'fence') {
    return {
      unitPrice: getFenceAverage(itemId),
      source: 'fence',
      isShopBuyable,
    };
  }

  // 'buy' mode:
  // 1) Nested Decoder II uses its cycle-free base barter cost (3× Decoder I + 10 000 $ = 13 750 $)
  if (itemId === 'decoder_2') {
    return {
      unitPrice: DECODER_2_BASE_BARTER_COST,
      source: 'barter-nested',
      isShopBuyable: false,
    };
  }

  // 2) Shop-buyable items use real shop buyPrice
  if (shopPrice !== null) {
    return {
      unitPrice: shopPrice,
      source: 'shop',
      isShopBuyable: true,
    };
  }

  // 3) Non-buyable loot items fall back to average Fence value with 'loot-fallback' tag
  return {
    unitPrice: getFenceAverage(itemId),
    source: 'loot-fallback',
    isShopBuyable: false,
  };
}

/**
 * Evaluates a Suspicious Door deal accurately without fake direct-purchase prices or recursion cycles.
 */
export function evaluateSuspiciousDoorDeal(
  deal: SuspiciousDoorDeal,
  priceMode: IngredientPriceMode = 'fence'
): SuspiciousDoorEvaluation {
  const ingredientBreakdown: EvaluatedIngredient[] = deal.ingredients.map((ing) => {
    const val = getIngredientValuation(ing.itemId, priceMode);
    const src = WEAPONS_BY_ID[ing.itemId] ?? ITEMS_BY_ID[ing.itemId];
    return {
      itemId: ing.itemId,
      nameRu: getBarterItemDisplayName(ing.itemId),
      rarity: src?.rarity ?? 'Обычный',
      qty: ing.qty,
      unitPrice: val.unitPrice,
      subtotal: val.unitPrice * ing.qty,
      source: val.source,
      isShopBuyable: val.isShopBuyable,
    };
  });

  const ingredientsCost = ingredientBreakdown.reduce((sum, x) => sum + x.subtotal, 0);
  const cashCost = Math.max(0, Math.round(deal.cashCost));
  const totalCost = ingredientsCost + cashCost;

  const resultSrc = WEAPONS_BY_ID[deal.resultItemId] ?? ITEMS_BY_ID[deal.resultItemId];
  const resultRarity = resultSrc?.rarity ?? 'Обычный';
  const resultFenceMin = resultSrc?.fenceMin ?? null;
  const resultFenceMax = resultSrc?.fenceMax ?? null;

  // Build shop-buyable ingredients payload for "+ Ингредиенты в закуп"
  const buyableIngredients: Record<string, number> = {};
  const labelParts: string[] = [];
  for (const ing of ingredientBreakdown) {
    if (ing.isShopBuyable) {
      buyableIngredients[ing.itemId] = (buyableIngredients[ing.itemId] ?? 0) + ing.qty;
      labelParts.push(`${ing.qty}× ${ing.nameRu}`);
    }
  }
  const buyableIngredientsLabel = labelParts.join(' + ');

  if (!deal.isDirectlyBuyable || deal.shopPrice === null || deal.shopPrice <= 0) {
    return {
      deal,
      ingredientsCost,
      cashCost,
      totalCost,
      isDirectlyBuyable: false,
      shopPrice: null,
      resultRarity,
      resultFenceMin,
      resultFenceMax,
      savings: null,
      verdict: 'barter-only',
      ingredientBreakdown,
      buyableIngredients,
      buyableIngredientsLabel,
    };
  }

  const savings = deal.shopPrice - totalCost;
  const verdict: BarterVerdict =
    savings > 0 ? 'barter' : savings < 0 ? 'buy' : 'equal';

  return {
    deal,
    ingredientsCost,
    cashCost,
    totalCost,
    isDirectlyBuyable: true,
    shopPrice: deal.shopPrice,
    resultRarity,
    resultFenceMin,
    resultFenceMax,
    savings,
    verdict,
    ingredientBreakdown,
    buyableIngredients,
    buyableIngredientsLabel,
  };
}

/**
 * Compares the two Decoder II barter options (Deals #6 and #7) in the selected valuation mode
 * and identifies which one is cheaper and by how much.
 */
export function compareDecoder2Variants(priceMode: IngredientPriceMode): {
  cheaperDealId: string | null;
  savingsDiff: number;
} {
  const variants = SUSPICIOUS_DOOR_BARTERS.filter((d) => d.variantGroup === 'decoder_2');
  if (variants.length < 2) return { cheaperDealId: null, savingsDiff: 0 };

  const evals = variants
    .map((d) => evaluateSuspiciousDoorDeal(d, priceMode))
    .sort((a, b) => a.totalCost - b.totalCost);

  const diff = evals[1].totalCost - evals[0].totalCost;
  if (diff <= 0) return { cheaperDealId: null, savingsDiff: 0 };
  return {
    cheaperDealId: evals[0].deal.id,
    savingsDiff: diff,
  };
}
