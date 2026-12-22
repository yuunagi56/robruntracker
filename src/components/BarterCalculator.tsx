import { useMemo, useState } from 'react';
import { ArrowRight, ChevronRight } from 'lucide-react';
import {
  SUSPICIOUS_DOOR_BARTERS,
  evaluateSuspiciousDoorDeal,
  type IngredientPriceMode,
} from '../data/barters';
import { formatUsd, getRarityColorVar } from '../data/catalog';
import { hapticTap } from '../utils/telegram';
import { ItemIcon } from './ItemIcon';

interface BarterCalculatorProps {
  onInspectIngredient?: (itemId: string, itemName: string) => void;
}

export function BarterCalculator({ onInspectIngredient }: BarterCalculatorProps) {
  const [priceMode, setPriceMode] = useState<IngredientPriceMode>('fence');

  const deals = useMemo(
    () => SUSPICIOUS_DOOR_BARTERS.map((deal) => evaluateSuspiciousDoorDeal(deal, priceMode)),
    [priceMode]
  );

  return (
    <div data-testid="suspicious-door-barters" className="space-y-2.5">
      {/* Compact Valuation Basis Switcher for Exchange Estimates */}
      <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5">
        <span className="text-[11px] font-semibold text-[var(--ink-secondary)] whitespace-nowrap">
          Оценка обмена:
        </span>
        <div
          role="group"
          aria-label="Режим оценки ингредиентов"
          className="inline-flex p-0.5 rounded-lg border border-[var(--border)] bg-[var(--bg)]"
        >
          <button
            type="button"
            data-testid="barter-mode-fence"
            aria-pressed={priceMode === 'fence'}
            onClick={() => {
              hapticTap('light');
              setPriceMode('fence');
            }}
            className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-semibold transition-colors ${
              priceMode === 'fence'
                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
            }`}
          >
            Скупщик
          </button>
          <button
            type="button"
            data-testid="barter-mode-buy"
            aria-pressed={priceMode === 'buy'}
            onClick={() => {
              hapticTap('light');
              setPriceMode('buy');
            }}
            className={`min-h-[28px] px-2.5 rounded-md text-[11px] font-semibold transition-colors ${
              priceMode === 'buy'
                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
            }`}
          >
            Покупка
          </button>
        </div>
      </div>

      {deals.map((ev, idx) => {
        const { deal } = ev;
        const rarityColor = getRarityColorVar(ev.resultRarity);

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

            {/* Middle: Clickable Ingredients + Cash Surcharge */}
            <div className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2 text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                <span>Отдаёшь · тап по предмету → цена</span>
                <span className="inline-flex items-center gap-1 shrink-0">
                  <ArrowRight className="w-3 h-3" />
                  <span>1 шт.</span>
                </span>
              </div>

              <div className="space-y-1.5">
                {ev.ingredientBreakdown.map((ing) => (
                  <button
                    key={ing.itemId}
                    type="button"
                    data-testid={`barter-ingredient-${ing.itemId}`}
                    aria-label={`Найти «${ing.nameRu}» в базе цен`}
                    onClick={() => {
                      hapticTap('light');
                      onInspectIngredient?.(ing.itemId, ing.nameRu);
                    }}
                    className="w-full rounded-xl border border-transparent bg-[var(--surface)]/70 hover:border-[var(--accent)] hover:bg-[var(--surface)] active:scale-[0.99] px-2 py-1.5 flex items-center justify-between gap-2 text-left transition-colors"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <ItemIcon
                        id={ing.itemId}
                        alt={ing.nameRu}
                        size="xs"
                        rarity={ing.rarity}
                        eager={idx < 3}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[var(--ink)] leading-snug break-words">
                          {ing.nameRu}
                        </div>
                        {ing.subtotal > 0 && (
                          <div className="font-mono-num text-[10px] text-[var(--ink-muted)] leading-tight">
                            ≈ {formatUsd(ing.subtotal)}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <span className="px-2 py-0.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] font-mono-num text-xs font-bold text-[var(--ink)] whitespace-nowrap">
                        ×{ing.qty}
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-[var(--ink-muted)] shrink-0" />
                    </div>
                  </button>
                ))}

                {/* Explicit Cash Surcharge Row — unambiguous deduction without '+' sign */}
                {ev.cashCost > 0 && (
                  <div
                    data-testid="barter-cash-chip"
                    className="flex items-center justify-between gap-2 pt-1.5 px-2 border-t border-dashed border-[var(--border)]"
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
                    <span className="font-mono-num text-xs font-bold text-[var(--danger)] whitespace-nowrap shrink-0">
                      −{formatUsd(ev.cashCost)}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Compact Footer: Estimated Total Trade Cost */}
            <div
              data-testid="barter-deal-cost"
              className="flex items-center justify-between gap-2 pt-0.5 px-0.5 text-xs"
            >
              <div className="min-w-0">
                <span className="font-medium text-[var(--ink-secondary)]">Оценка обмена</span>
                <span className="text-[10.5px] text-[var(--ink-muted)] ml-1.5">
                  ({priceMode === 'fence' ? 'скупщик' : 'покупка'}
                  {ev.cashCost > 0 ? ' + доплата' : ''})
                </span>
              </div>
              <span className="font-mono-num text-xs sm:text-[13px] font-bold text-[var(--ink)] whitespace-nowrap shrink-0">
                ~{formatUsd(ev.totalCost)}
              </span>
            </div>
          </article>
        );
      })}
    </div>
  );
}
