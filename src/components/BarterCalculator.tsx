import { useMemo, useState } from 'react';
import { ArrowRight, Scale, ShoppingBag, Sparkles } from 'lucide-react';
import {
  SUSPICIOUS_DOOR_BARTERS,
  compareDecoder2Variants,
  evaluateSuspiciousDoorDeal,
  type IngredientPriceMode,
} from '../data/barters';
import { formatUsd, formatUsdRange, getRarityColorVar } from '../data/catalog';
import { hapticTap } from '../utils/telegram';
import { ItemIcon } from './ItemIcon';

interface BarterCalculatorProps {
  onAddToLoadout: (items: Record<string, number>, label: string) => void;
}

export function BarterCalculator({ onAddToLoadout }: BarterCalculatorProps) {
  const [priceMode, setPriceMode] = useState<IngredientPriceMode>('fence');

  const evaluatedDeals = useMemo(
    () => SUSPICIOUS_DOOR_BARTERS.map((deal) => evaluateSuspiciousDoorDeal(deal, priceMode)),
    [priceMode]
  );

  const decoder2Comparison = useMemo(
    () => compareDecoder2Variants(priceMode),
    [priceMode]
  );

  return (
    <div data-testid="suspicious-door-barters" className="space-y-3">
      {/* Single Compact Valuation Control for 360px */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--ink)] inline-flex items-center gap-1.5 whitespace-nowrap">
            <Scale className="w-3.5 h-3.5 text-[var(--ink-secondary)] shrink-0" />
            Оценка:
          </span>
          <div
            role="group"
            aria-label="Режим оценки ингредиентов"
            className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--bg)] p-0.5 shrink-0"
          >
            <button
              type="button"
              data-testid="barter-mode-fence"
              aria-pressed={priceMode === 'fence'}
              onClick={() => {
                hapticTap('light');
                setPriceMode('fence');
              }}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                priceMode === 'fence'
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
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
              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                priceMode === 'buy'
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              Покупка
            </button>
          </div>
        </div>
        <p className="text-[11px] text-[var(--ink-muted)] leading-snug">
          {priceMode === 'fence'
            ? 'Упущенная выгода: за сколько можно сдать ингредиенты скупщику.'
            : 'По цене магазина (для лута без продажи — цена скупщика, для Декодера II — базовый бартер).'}
        </p>
      </div>

      {/* All 9 Verified Suspicious Door Deals */}
      <div className="space-y-2.5">
        {evaluatedDeals.map((ev, idx) => {
          const { deal } = ev;
          const rarityColor = getRarityColorVar(ev.resultRarity);
          const isCheaperDecoder2 =
            decoder2Comparison.cheaperDealId === deal.id && decoder2Comparison.savingsDiff > 0;
          const hasBuyableIngredients = Object.keys(ev.buyableIngredients).length > 0;

          return (
            <article
              key={deal.id}
              data-testid="barter-deal-card"
              data-deal-id={deal.id}
              className={`rounded-2xl border bg-[var(--surface)] p-3 space-y-2.5 transition-colors ${
                isCheaperDecoder2 ? 'border-[var(--success)]/60' : 'border-[var(--border)]'
              }`}
            >
              {/* Top: Result Icon + Result Name + Optional Cheaper Variant Badge */}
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

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 mt-0.5 text-[11px]">
                    <span className="font-semibold" style={{ color: rarityColor }}>
                      {ev.resultRarity}
                    </span>
                    {deal.resultSubtitle && (
                      <span className="text-[var(--ink-muted)] leading-snug">
                        · {deal.resultSubtitle}
                      </span>
                    )}
                  </div>

                  {isCheaperDecoder2 && (
                    <div
                      data-testid="decoder2-cheaper-badge"
                      className="mt-1.5 inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-[var(--success)]/45 bg-[var(--success)]/12 text-[11px] font-semibold text-[var(--success)]"
                    >
                      <Sparkles className="w-3 h-3 shrink-0" />
                      <span>Дешевле на {formatUsd(decoder2Comparison.savingsDiff)}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Middle: Clear «Отдаёшь → Получаешь» Breakdown */}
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
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span className="text-xs font-semibold text-[var(--ink)] leading-snug break-words">
                              {ing.nameRu}
                            </span>
                            <span className="font-mono-num text-xs font-bold text-[var(--ink-secondary)] whitespace-nowrap">
                              ×{ing.qty}
                            </span>
                            {ing.source === 'loot-fallback' && (
                              <span className="px-1.5 py-0.5 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[9.5px] font-semibold leading-none text-[var(--ink-muted)] whitespace-nowrap">
                                лут
                              </span>
                            )}
                            {ing.source === 'barter-nested' && (
                              <span className="px-1.5 py-0.5 rounded-md border border-[var(--border)] bg-[var(--surface)] text-[9.5px] font-semibold leading-none text-[var(--ink-muted)] whitespace-nowrap">
                                бартер
                              </span>
                            )}
                          </div>
                          <div className="font-mono-num text-[10.5px] text-[var(--ink-muted)] whitespace-nowrap">
                            {formatUsd(ing.unitPrice)} / шт.
                          </div>
                        </div>
                      </div>
                      <span className="font-mono-num text-xs font-semibold text-[var(--ink)] whitespace-nowrap shrink-0">
                        {formatUsd(ing.subtotal)}
                      </span>
                    </div>
                  ))}

                  {/* Explicit Cash Surcharge Chip with local cash_1 icon */}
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

              {/* Bottom: Cost Summary + Explicit Russian Verdict + Optional "+ Ингредиенты в закуп" */}
              <div className="space-y-2 pt-0.5">
                {ev.isDirectlyBuyable && ev.shopPrice !== null ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs">
                      <span className="font-mono-num text-[var(--ink-secondary)] whitespace-nowrap">
                        Бартер: <strong className="text-[var(--ink)]">{formatUsd(ev.totalCost)}</strong>
                      </span>
                      <span className="font-mono-num text-[var(--ink-secondary)] whitespace-nowrap">
                        Магазин: <strong className="text-[var(--ink)]">{formatUsd(ev.shopPrice)}</strong>
                      </span>
                    </div>

                    <div
                      data-testid="barter-verdict-badge"
                      className={`w-full rounded-xl border px-2.5 py-1.5 text-xs font-semibold leading-snug ${
                        ev.verdict === 'barter'
                          ? 'border-[var(--success)]/45 bg-[var(--success)]/12 text-[var(--success)]'
                          : ev.verdict === 'buy'
                          ? 'border-[var(--danger)]/45 bg-[var(--danger)]/12 text-[var(--danger)]'
                          : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      {ev.verdict === 'barter' && ev.savings !== null
                        ? `Выгоднее бартер · экономия ${formatUsd(ev.savings)}`
                        : ev.verdict === 'buy' && ev.savings !== null
                        ? `Выгоднее купить · переплата ${formatUsd(Math.abs(ev.savings))}`
                        : 'Цена одинаковая'}
                    </div>
                  </>
                ) : (
                  <div className="space-y-1">
                    <div
                      data-testid="barter-verdict-badge"
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-xs font-semibold text-[var(--ink)] leading-snug"
                    >
                      Только бартер · себестоимость ~{formatUsd(ev.totalCost)}
                    </div>
                    {ev.resultFenceMin !== null && (
                      <div className="px-0.5 font-mono-num text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
                        Скупщик за предмет:{' '}
                        {formatUsdRange(ev.resultFenceMin, ev.resultFenceMax)}
                      </div>
                    )}
                  </div>
                )}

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
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
