import { useMemo } from 'react';
import { ArrowRight, ShoppingBag } from 'lucide-react';
import {
  SUSPICIOUS_DOOR_BARTERS,
  evaluateSuspiciousDoorDeal,
} from '../data/barters';
import { formatUsd, getRarityColorVar } from '../data/catalog';
import { ItemIcon } from './ItemIcon';

interface BarterCalculatorProps {
  onAddToLoadout: (items: Record<string, number>, label: string) => void;
}

export function BarterCalculator({ onAddToLoadout }: BarterCalculatorProps) {
  const deals = useMemo(
    () => SUSPICIOUS_DOOR_BARTERS.map((deal) => evaluateSuspiciousDoorDeal(deal, 'fence')),
    []
  );

  return (
    <div data-testid="suspicious-door-barters" className="space-y-2.5">
      {deals.map((ev, idx) => {
        const { deal } = ev;
        const rarityColor = getRarityColorVar(ev.resultRarity);
        const hasBuyableIngredients = Object.keys(ev.buyableIngredients).length > 0;

        return (
          <article
            key={deal.id}
            data-testid="barter-deal-card"
            data-deal-id={deal.id}
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2.5"
          >
            {/* Top: Result Icon + Result Name + Rarity & Subtitle */}
            <div className="flex items-start gap-2.5">
              <ItemIcon
                id={deal.resultItemId}
                alt={deal.resultName}
                size="md"
                rarity={ev.resultRarity}
                eager={idx < 3}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-[13px] sm:text-sm font-semibold text-[var(--ink)] leading-snug break-words">
                    {deal.resultName}
                  </h2>
                  <span className="font-mono-num text-[10px] font-semibold text-[var(--ink-muted)] shrink-0 mt-0.5">
                    #{deal.order}
                  </span>
                </div>

                <div className="mt-0.5 text-[11px] font-semibold" style={{ color: rarityColor }}>
                  {ev.resultRarity}
                </div>
                {deal.resultSubtitle && (
                  <div className="text-[11px] text-[var(--ink-muted)] leading-snug mt-0.5">
                    {deal.resultSubtitle}
                  </div>
                )}
              </div>
            </div>

            {/* Middle: Pure «Отдаёшь → Получаешь» Ingredients + Cash Surcharge */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                <span>Отдаёшь</span>
                <span className="inline-flex items-center gap-1">
                  <ArrowRight className="w-3 h-3" />
                  <span>Получаешь 1 шт.</span>
                </span>
              </div>

              <div className="space-y-1.5">
                {ev.ingredientBreakdown.map((ing) => (
                  <div
                    key={ing.itemId}
                    data-testid="barter-ingredient-row"
                    className="flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <ItemIcon
                        id={ing.itemId}
                        alt={ing.nameRu}
                        size="xs"
                        rarity={ing.rarity}
                        eager={idx < 3}
                      />
                      <span className="text-xs font-semibold text-[var(--ink)] leading-snug break-words min-w-0">
                        {ing.nameRu}
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] font-mono-num text-xs font-bold text-[var(--ink)] whitespace-nowrap shrink-0">
                      ×{ing.qty}
                    </span>
                  </div>
                ))}

                {/* Explicit Cash Surcharge Row with local cash_1 icon */}
                {ev.cashCost > 0 && (
                  <div
                    data-testid="barter-cash-chip"
                    className="flex items-center justify-between gap-2 pt-1.5 border-t border-dashed border-[var(--border)]"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <ItemIcon
                        id="cash_1"
                        alt="Доплата наличными"
                        size="xs"
                        rarity="Необычный"
                        eager={idx < 3}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[var(--ink)] leading-snug">
                          Доплата наличными
                        </div>
                        <div className="text-[10.5px] text-[var(--ink-muted)]">
                          Списывается при обмене
                        </div>
                      </div>
                    </div>
                    <span className="font-mono-num text-xs font-bold text-[var(--warning)] whitespace-nowrap shrink-0">
                      +{formatUsd(ev.cashCost)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Optional "+ Ингредиенты в закуп" for shop-buyable ingredients */}
            {hasBuyableIngredients && (
              <button
                type="button"
                data-testid={`barter-add-loadout-${deal.id}`}
                onClick={() =>
                  onAddToLoadout(ev.buyableIngredients, ev.buyableIngredientsLabel)
                }
                className="w-full min-h-[38px] px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--ink)] inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                <span>+ Ингредиенты в закуп</span>
              </button>
            )}
          </article>
        );
      })}
    </div>
  );
}
