import type { BarterRecipe } from '../types';
import { DECODER_TIERS, FUSE_TIERS, ITEMS_BY_ID, WEAPONS_BY_ID } from './catalog';

/**
 * Verified in-game barter recipes already documented in catalog.ts.
 * Ready to expand as more official recipes are verified from ROB RUN Wiki.
 */
export const VERIFIED_BARTER_RECIPES: BarterRecipe[] = [
  {
    id: 'verified_decoder_2',
    name: 'Бартер: Декодер II',
    targetItemId: 'decoder_2',
    cashCost: 10000,
    ingredients: [{ itemId: 'decoder_1', qty: 3 }],
    verified: true,
  },
  {
    id: 'verified_defense_module_3',
    name: 'Бартер: Предохранитель III',
    targetItemId: 'defense_module_3',
    cashCost: 250000,
    ingredients: [{ itemId: 'defense_module_2', qty: 1 }],
    verified: true,
  },
];

export type IngredientPriceMode = 'fence' | 'buy';

export interface BarterEvaluation {
  targetBuyPrice: number | null;
  targetFallbackValue: number;
  ingredientsCost: number;
  cashCost: number;
  totalCraftCost: number;
  /** Positive means bartering/crafting saves money compared to direct purchase. */
  savings: number | null;
  verdict: 'barter' | 'buy' | 'equal' | 'no-buy-price';
  ingredientBreakdown: {
    itemId: string;
    nameRu: string;
    qty: number;
    unitPrice: number;
    subtotal: number;
  }[];
}

export function getItemReferencePrice(itemId: string, mode: IngredientPriceMode): number {
  const src = WEAPONS_BY_ID[itemId] ?? ITEMS_BY_ID[itemId];
  if (src) {
    if (mode === 'buy') {
      if (src.buyPrice !== null && src.buyPrice > 0) return src.buyPrice;
      if (src.fenceMin !== null && src.fenceMax !== null) {
        return Math.round((src.fenceMin + src.fenceMax) / 2);
      }
      return src.fenceMin ?? 0;
    }
    // 'fence' mode: average fence value (what you give up by not selling to the Fence)
    if (src.fenceMin !== null && src.fenceMax !== null) {
      return Math.round((src.fenceMin + src.fenceMax) / 2);
    }
    return src.fenceMin ?? src.buyPrice ?? 0;
  }

  // Fallback for special decoder/fuse catalog constants
  const dec = DECODER_TIERS.find((d) => d.id === itemId);
  if (dec) return dec.estCost;
  const fuse = FUSE_TIERS.find((f) => f.id === itemId);
  if (fuse) return fuse.buyPrice;
  return 0;
}

export function getTargetDirectBuyPrice(itemId: string): number | null {
  const src = WEAPONS_BY_ID[itemId] ?? ITEMS_BY_ID[itemId];
  if (src?.buyPrice !== null && src?.buyPrice !== undefined && src.buyPrice > 0) {
    return src.buyPrice;
  }
  const fuse = FUSE_TIERS.find((f) => f.id === itemId);
  if (fuse) return fuse.buyPrice;
  const dec = DECODER_TIERS.find((d) => d.id === itemId);
  if (dec) return dec.estCost;
  return null;
}

export function getBarterItemDisplayName(itemId: string): string {
  const dec = DECODER_TIERS.find((d) => d.id === itemId);
  if (dec) return dec.shortName;
  const fuse = FUSE_TIERS.find((f) => f.id === itemId);
  if (fuse) return fuse.nameRu;
  const src = WEAPONS_BY_ID[itemId] ?? ITEMS_BY_ID[itemId];
  return src?.nameRu ?? itemId;
}

/**
 * Evaluates a barter/craft recipe against real catalog prices.
 */
export function evaluateBarterRecipe(
  recipe: BarterRecipe,
  priceMode: IngredientPriceMode = 'fence'
): BarterEvaluation {
  const ingredientBreakdown = recipe.ingredients.map((ing) => {
    const unitPrice = getItemReferencePrice(ing.itemId, priceMode);
    return {
      itemId: ing.itemId,
      nameRu: getBarterItemDisplayName(ing.itemId),
      qty: ing.qty,
      unitPrice,
      subtotal: unitPrice * ing.qty,
    };
  });

  const ingredientsCost = ingredientBreakdown.reduce((sum, x) => sum + x.subtotal, 0);
  const cashCost = Math.max(0, Math.round(recipe.cashCost));
  const totalCraftCost = ingredientsCost + cashCost;
  const targetBuyPrice = getTargetDirectBuyPrice(recipe.targetItemId);
  const targetFallbackValue = getItemReferencePrice(recipe.targetItemId, 'fence');

  if (targetBuyPrice === null || targetBuyPrice <= 0) {
    return {
      targetBuyPrice: null,
      targetFallbackValue,
      ingredientsCost,
      cashCost,
      totalCraftCost,
      savings: null,
      verdict: 'no-buy-price',
      ingredientBreakdown,
    };
  }

  const savings = targetBuyPrice - totalCraftCost;
  const verdict =
    savings > 0 ? 'barter' : savings < 0 ? 'buy' : 'equal';

  return {
    targetBuyPrice,
    targetFallbackValue,
    ingredientsCost,
    cashCost,
    totalCraftCost,
    savings,
    verdict,
    ingredientBreakdown,
  };
}
