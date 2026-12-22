import { useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  BookmarkPlus,
  Check,
  Minus,
  Plus,
  Scale,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  ALL_ITEMS,
  ITEMS_BY_ID,
  WEAPONS,
  WEAPONS_BY_ID,
  formatUsd,
  getRarityColorVar,
} from '../data/catalog';
import {
  VERIFIED_BARTER_RECIPES,
  evaluateBarterRecipe,
  getBarterItemDisplayName,
  getItemReferencePrice,
  getTargetDirectBuyPrice,
  type IngredientPriceMode,
} from '../data/barters';
import type { BarterIngredient, BarterRecipe } from '../types';
import { hapticNotify, hapticTap } from '../utils/telegram';
import { BottomSheet } from './BottomSheet';
import { ItemIcon } from './ItemIcon';

interface BarterCalculatorProps {
  customBarters: BarterRecipe[];
  setCustomBarters: React.Dispatch<React.SetStateAction<BarterRecipe[]>>;
}

interface PickerEntry {
  id: string;
  nameRu: string;
  nameEn: string;
  categoryRu: string;
  rarity: string;
  buyPrice: number | null;
  fenceAvg: number;
}

const PICKER_ITEMS: PickerEntry[] = (() => {
  const byId = new Map<string, PickerEntry>();
  for (const w of WEAPONS) {
    const fenceAvg =
      w.fenceMin !== null && w.fenceMax !== null
        ? Math.round((w.fenceMin + w.fenceMax) / 2)
        : w.fenceMin ?? 0;
    if (w.buyPrice === null && fenceAvg <= 0) continue;
    byId.set(w.id, {
      id: w.id,
      nameRu: w.nameRu,
      nameEn: w.nameEn,
      categoryRu: 'Оружие',
      rarity: w.rarity,
      buyPrice: w.buyPrice,
      fenceAvg,
    });
  }
  for (const item of ALL_ITEMS) {
    if (byId.has(item.id)) continue;
    const fenceAvg =
      item.fenceMin !== null && item.fenceMax !== null
        ? Math.round((item.fenceMin + item.fenceMax) / 2)
        : item.fenceMin ?? 0;
    if (item.buyPrice === null && fenceAvg <= 0) continue;
    byId.set(item.id, {
      id: item.id,
      nameRu: getBarterItemDisplayName(item.id),
      nameEn: item.nameEn,
      categoryRu: item.categoryRu,
      rarity: item.rarity,
      buyPrice: item.buyPrice,
      fenceAvg,
    });
  }
  return [...byId.values()].sort((a, b) => a.nameRu.localeCompare(b.nameRu, 'ru'));
})();

function getEntryMeta(itemId: string) {
  const src = WEAPONS_BY_ID[itemId] ?? ITEMS_BY_ID[itemId];
  return {
    nameRu: getBarterItemDisplayName(itemId),
    rarity: src?.rarity ?? 'Обычный',
  };
}

export function BarterCalculator({
  customBarters,
  setCustomBarters,
}: BarterCalculatorProps) {
  const [priceMode, setPriceMode] = useState<IngredientPriceMode>('fence');

  // Interactive calculator draft (pre-loaded with a real verified recipe)
  const [targetItemId, setTargetItemId] = useState<string>('decoder_2');
  const [cashInput, setCashInput] = useState<string>('10000');
  const [ingredients, setIngredients] = useState<BarterIngredient[]>([
    { itemId: 'decoder_1', qty: 3 },
  ]);
  const [recipeName, setRecipeName] = useState<string>('');
  const [savedNotice, setSavedNotice] = useState(false);

  // Searchable picker BottomSheet
  const [pickerMode, setPickerMode] = useState<'target' | 'ingredient' | null>(null);
  const [pickerQuery, setPickerQuery] = useState('');

  const parsedCash = useMemo(() => {
    const digits = cashInput.replace(/[^\d]/g, '');
    return digits ? Math.min(999_999_999, parseInt(digits, 10)) : 0;
  }, [cashInput]);

  const draftRecipe: BarterRecipe = useMemo(
    () => ({
      id: 'draft',
      name: recipeName.trim() || `Бартер: ${getEntryMeta(targetItemId).nameRu}`,
      targetItemId,
      cashCost: parsedCash,
      ingredients,
      verified: false,
    }),
    [recipeName, targetItemId, parsedCash, ingredients]
  );

  const draftEval = useMemo(
    () => evaluateBarterRecipe(draftRecipe, priceMode),
    [draftRecipe, priceMode]
  );

  // Combined verified + custom recipes sorted by savings descending
  const allRecipesWithEval = useMemo(() => {
    const combined = [...VERIFIED_BARTER_RECIPES, ...customBarters];
    return combined
      .map((recipe) => ({
        recipe,
        evaluation: evaluateBarterRecipe(recipe, priceMode),
      }))
      .sort((a, b) => {
        const sa = a.evaluation.savings ?? -Infinity;
        const sb = b.evaluation.savings ?? -Infinity;
        return sb - sa;
      });
  }, [customBarters, priceMode]);

  const pickerFiltered = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return PICKER_ITEMS.filter((item) => {
      if (pickerMode === 'target' && getTargetDirectBuyPrice(item.id) === null && item.fenceAvg <= 0) {
        return false;
      }
      if (!q) return true;
      return (
        item.nameRu.toLowerCase().includes(q) ||
        item.nameEn.toLowerCase().includes(q) ||
        item.categoryRu.toLowerCase().includes(q)
      );
    }).slice(0, 60);
  }, [pickerQuery, pickerMode]);

  const handlePickItem = (itemId: string) => {
    hapticTap('medium');
    if (pickerMode === 'target') {
      setTargetItemId(itemId);
    } else if (pickerMode === 'ingredient') {
      setIngredients((prev) => {
        const idx = prev.findIndex((x) => x.itemId === itemId);
        if (idx >= 0) {
          return prev.map((x, i) =>
            i === idx ? { ...x, qty: Math.min(99, x.qty + 1) } : x
          );
        }
        if (prev.length >= 5) return prev;
        return [...prev, { itemId, qty: 1 }];
      });
    }
    setPickerMode(null);
    setPickerQuery('');
  };

  const updateIngredientQty = (itemId: string, delta: number) => {
    hapticTap('light');
    setIngredients((prev) =>
      prev
        .map((ing) =>
          ing.itemId === itemId ? { ...ing, qty: Math.min(99, ing.qty + delta) } : ing
        )
        .filter((ing) => ing.qty > 0)
    );
  };

  const handleSaveRecipe = () => {
    if (ingredients.length === 0) return;
    hapticNotify('success');
    const newRecipe: BarterRecipe = {
      id: `custom_${Date.now()}`,
      name: recipeName.trim() || `Бартер: ${getEntryMeta(targetItemId).nameRu}`,
      targetItemId,
      cashCost: parsedCash,
      ingredients: ingredients.map((x) => ({ ...x })),
      verified: false,
    };
    setCustomBarters((prev) => [newRecipe, ...prev].slice(0, 20));
    setRecipeName('');
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  const handleLoadRecipe = (recipe: BarterRecipe) => {
    hapticTap('light');
    setTargetItemId(recipe.targetItemId);
    setCashInput(String(recipe.cashCost));
    setIngredients(recipe.ingredients.map((x) => ({ ...x })));
    setRecipeName(recipe.verified ? '' : recipe.name);
  };

  const handleDeleteCustom = (id: string) => {
    hapticTap('medium');
    setCustomBarters((prev) => prev.filter((r) => r.id !== id));
  };

  const targetMeta = getEntryMeta(targetItemId);

  return (
    <div className="space-y-4">
      {/* Ingredient Pricing Basis Switcher */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-[var(--ink)] inline-flex items-center gap-1.5">
            <Scale className="w-3.5 h-3.5 text-[var(--ink-secondary)]" />
            Оценка ингредиентов
          </span>
          <div className="inline-flex rounded-xl border border-[var(--border)] bg-[var(--bg)] p-0.5">
            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                setPriceMode('fence');
              }}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-colors ${
                priceMode === 'fence'
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
              }`}
            >
              Скупщик
            </button>
            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                setPriceMode('buy');
              }}
              className={`h-7 px-2.5 rounded-lg text-[11px] font-semibold transition-colors ${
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
            ? 'Считаем упущенную выгоду: за сколько вы могли бы сдать найденные ингредиенты скупщику.'
            : 'Считаем по цене прямой покупки ингредиентов в магазине (если продаётся).'}
        </p>
      </div>

      {/* Interactive Buy vs Barter / Craft Builder */}
      <section
        data-testid="barter-calculator"
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[var(--ink)] flex items-center gap-1.5">
            <ArrowRightLeft className="w-4 h-4 text-[var(--ink-secondary)]" />
            Купить vs Сбартерить / Крафт
          </h2>
          <span className="text-[10px] text-[var(--ink-muted)]">до 5 ингр.</span>
        </div>

        {/* Target Item Picker */}
        <div className="space-y-1">
          <div className="text-[11px] font-medium text-[var(--ink-muted)]">
            Целевой предмет
          </div>
          <button
            type="button"
            data-testid="barter-pick-target"
            onClick={() => {
              hapticTap('light');
              setPickerQuery('');
              setPickerMode('target');
            }}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] p-2.5 flex items-center justify-between gap-2.5 text-left transition-colors"
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <ItemIcon
                id={targetItemId}
                alt={targetMeta.nameRu}
                size="sm"
                rarity={targetMeta.rarity}
              />
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-[var(--ink)] truncate">
                  {targetMeta.nameRu}
                </div>
                <div className="font-mono-num text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
                  {draftEval.targetBuyPrice !== null
                    ? `Покупка: ${formatUsd(draftEval.targetBuyPrice)}`
                    : `Скупщик: ~${formatUsd(draftEval.targetFallbackValue)}`}
                </div>
              </div>
            </div>
            <span className="text-[11px] font-semibold text-[var(--ink-secondary)] shrink-0">
              Сменить
            </span>
          </button>
        </div>

        {/* Ingredients List */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-[var(--ink-muted)]">
              Ингредиенты ({ingredients.length}/5)
            </span>
            {ingredients.length < 5 && (
              <button
                type="button"
                data-testid="barter-add-ingredient"
                onClick={() => {
                  hapticTap('light');
                  setPickerQuery('');
                  setPickerMode('ingredient');
                }}
                className="h-7 px-2.5 rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] text-[11px] font-semibold text-[var(--ink)] inline-flex items-center gap-1"
              >
                <Plus className="w-3 h-3" /> Добавить
              </button>
            )}
          </div>

          {ingredients.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[var(--border)] p-3 text-center text-xs text-[var(--ink-muted)]">
              Добавьте 1–5 предметов, нужных для обмена или крафта
            </div>
          ) : (
            <div className="space-y-1.5">
              {draftEval.ingredientBreakdown.map((ing) => {
                const meta = getEntryMeta(ing.itemId);
                return (
                  <div
                    key={ing.itemId}
                    className="rounded-xl border border-[var(--border)] bg-[var(--bg)] p-2 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <ItemIcon
                        id={ing.itemId}
                        alt={ing.nameRu}
                        size="xs"
                        rarity={meta.rarity}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-[var(--ink)] truncate">
                          {ing.nameRu}
                        </div>
                        <div className="font-mono-num text-[10px] text-[var(--ink-muted)] whitespace-nowrap">
                          {formatUsd(ing.unitPrice)} × {ing.qty} = {formatUsd(ing.subtotal)}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        aria-label={`Уменьшить ${ing.nameRu}`}
                        onClick={() => updateIngredientQty(ing.itemId, -1)}
                        className="w-7 h-7 rounded-lg border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center text-[var(--ink)]"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center font-mono-num text-xs font-bold text-[var(--ink)]">
                        {ing.qty}
                      </span>
                      <button
                        type="button"
                        aria-label={`Увеличить ${ing.nameRu}`}
                        onClick={() => updateIngredientQty(ing.itemId, 1)}
                        className="w-7 h-7 rounded-lg border border-[var(--border)] bg-[var(--surface)] flex items-center justify-center text-[var(--ink)]"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Cash Surcharge Input */}
        <div className="flex items-center justify-between gap-2">
          <label
            htmlFor="barter-cash-input"
            className="text-xs font-medium text-[var(--ink-secondary)] whitespace-nowrap"
          >
            Доплата деньгами ($)
          </label>
          <input
            id="barter-cash-input"
            type="text"
            inputMode="numeric"
            value={cashInput}
            onChange={(e) => setCashInput(e.target.value)}
            placeholder="0"
            className="w-32 h-9 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-right font-mono-num text-xs font-semibold text-[var(--ink)]"
          />
        </div>

        {/* Instant Verdict Panel */}
        <div
          data-testid="barter-verdict-box"
          className="rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-3 space-y-2"
        >
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <div className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                Купить напрямую
              </div>
              <div className="font-mono-num text-sm font-bold text-[var(--ink)] mt-0.5 whitespace-nowrap">
                {draftEval.targetBuyPrice !== null
                  ? formatUsd(draftEval.targetBuyPrice)
                  : 'Не продаётся'}
              </div>
            </div>
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                Бартер / крафт
              </div>
              <div className="font-mono-num text-sm font-bold text-[var(--ink)] mt-0.5 whitespace-nowrap">
                {formatUsd(draftEval.totalCraftCost)}
              </div>
            </div>
          </div>

          <div
            className="pt-2 border-t border-[var(--border)] flex items-center justify-between gap-2 text-xs font-semibold"
            style={{
              color:
                draftEval.verdict === 'barter'
                  ? 'var(--success)'
                  : draftEval.verdict === 'buy'
                  ? 'var(--danger)'
                  : 'var(--ink-secondary)',
            }}
          >
            <span>
              {draftEval.verdict === 'barter'
                ? 'Выгоднее сбартерить'
                : draftEval.verdict === 'buy'
                ? 'Выгоднее купить'
                : draftEval.verdict === 'equal'
                ? 'Цена одинаковая'
                : 'Себестоимость крафта'}
            </span>
            <span className="font-mono-num whitespace-nowrap">
              {draftEval.savings !== null
                ? draftEval.savings > 0
                  ? `Экономия ${formatUsd(draftEval.savings)}`
                  : draftEval.savings < 0
                  ? `Переплата +${formatUsd(Math.abs(draftEval.savings))}`
                  : '0 $'
                : formatUsd(draftEval.totalCraftCost)}
            </span>
          </div>
        </div>

        {/* Save Custom Recipe */}
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            value={recipeName}
            onChange={(e) => setRecipeName(e.target.value)}
            placeholder="Название рецепта (необязательно)"
            aria-label="Название рецепта бартера"
            className="flex-1 min-w-0 h-9 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
          />
          <button
            type="button"
            disabled={ingredients.length === 0}
            onClick={handleSaveRecipe}
            className="h-9 px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-40"
          >
            {savedNotice ? (
              <>
                <Check className="w-3.5 h-3.5" /> Сохранено
              </>
            ) : (
              <>
                <BookmarkPlus className="w-3.5 h-3.5" /> Сохранить
              </>
            )}
          </button>
        </div>
      </section>

      {/* Verified & Saved Recipes List (Sorted by Savings) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-secondary)]">
            Рецепты · выгодные сверху
          </h3>
          <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
            {allRecipesWithEval.length}
          </span>
        </div>

        <div className="space-y-2">
          {allRecipesWithEval.map(({ recipe, evaluation }) => {
            const meta = getEntryMeta(recipe.targetItemId);
            return (
              <div
                key={recipe.id}
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <ItemIcon
                      id={recipe.targetItemId}
                      alt={meta.nameRu}
                      size="sm"
                      rarity={meta.rarity}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs sm:text-sm font-semibold text-[var(--ink)] leading-snug break-words">
                        {recipe.name}
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)] leading-snug mt-0.5">
                        {evaluation.ingredientBreakdown
                          .map((i) => `${i.nameRu} ×${i.qty}`)
                          .join(' + ')}
                        {recipe.cashCost > 0 ? ` + ${formatUsd(recipe.cashCost)}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {evaluation.savings !== null ? (
                      <div
                        className="font-mono-num text-xs font-bold whitespace-nowrap"
                        style={{
                          color:
                            evaluation.verdict === 'barter'
                              ? 'var(--success)'
                              : evaluation.verdict === 'buy'
                              ? 'var(--danger)'
                              : 'var(--ink-secondary)',
                        }}
                      >
                        {evaluation.savings > 0
                          ? `−${formatUsd(evaluation.savings)}`
                          : evaluation.savings < 0
                          ? `+${formatUsd(Math.abs(evaluation.savings))}`
                          : '0 $'}
                      </div>
                    ) : (
                      <div className="font-mono-num text-xs font-bold text-[var(--ink)] whitespace-nowrap">
                        {formatUsd(evaluation.totalCraftCost)}
                      </div>
                    )}
                    <div className="text-[10px] text-[var(--ink-muted)] whitespace-nowrap">
                      {recipe.verified ? 'Из базы' : 'Мой расчёт'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-[var(--border)] text-[11px]">
                  <span className="font-mono-num text-[var(--ink-secondary)] whitespace-nowrap">
                    Крафт {formatUsd(evaluation.totalCraftCost)}
                    {evaluation.targetBuyPrice !== null
                      ? ` · Покупка ${formatUsd(evaluation.targetBuyPrice)}`
                      : ''}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleLoadRecipe(recipe)}
                      className="h-7 px-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[11px] font-medium text-[var(--ink)] hover:border-[var(--accent)]"
                    >
                      Открыть
                    </button>
                    {!recipe.verified && (
                      <button
                        type="button"
                        aria-label={`Удалить рецепт ${recipe.name}`}
                        onClick={() => handleDeleteCustom(recipe.id)}
                        className="w-7 h-7 rounded-lg border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center text-[var(--ink-muted)] hover:text-[var(--danger)]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Fast Mobile Searchable Item Picker BottomSheet */}
      <BottomSheet
        open={pickerMode !== null}
        onClose={() => setPickerMode(null)}
        title={pickerMode === 'target' ? 'Выберите цель бартера' : 'Добавить ингредиент'}
        subtitle="Все предметы с ценами из базы ROB RUN"
      >
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={pickerQuery}
              onChange={(e) => setPickerQuery(e.target.value)}
              placeholder="Поиск предмета..."
              className="w-full h-10 pl-9 pr-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
            {pickerQuery && (
              <button
                type="button"
                aria-label="Очистить"
                onClick={() => setPickerQuery('')}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[var(--ink-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="space-y-1.5 max-h-[55vh] overflow-y-auto pr-0.5">
            {pickerFiltered.map((item) => {
              const refPrice =
                pickerMode === 'target'
                  ? getTargetDirectBuyPrice(item.id) ?? item.fenceAvg
                  : getItemReferencePrice(item.id, priceMode);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePickItem(item.id)}
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] p-2 flex items-center justify-between gap-2 text-left transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <ItemIcon
                      id={item.id}
                      alt={item.nameRu}
                      size="xs"
                      rarity={item.rarity}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--ink)] truncate">
                        {item.nameRu}
                      </div>
                      <div className="text-[10px] truncate">
                        <span style={{ color: getRarityColorVar(item.rarity) }}>
                          {item.rarity}
                        </span>{' '}
                        <span className="text-[var(--ink-muted)]">· {item.categoryRu}</span>
                      </div>
                    </div>
                  </div>
                  <span className="font-mono-num text-xs font-semibold text-[var(--ink)] whitespace-nowrap shrink-0">
                    {formatUsd(refPrice)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
