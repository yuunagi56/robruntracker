import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Check,
  CheckSquare,
  ChevronRight,
  Copy,
  Minus,
  Plus,
  Search,
  Square,
  Target,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import {
  ALL_ITEMS,
  formatUsd,
  formatUsdRange,
  getItemSlots,
  getRarityColorVar,
  getRarityOrder,
  pluralizeRu,
} from '../data/catalog';
import { copyToClipboard, hapticNotify, hapticTap } from '../utils/telegram';
import { BarterCalculator } from './BarterCalculator';
import { BottomSheet } from './BottomSheet';
import { ItemIcon } from './ItemIcon';

const STORAGE_SQUAD_KEY = 'robrun_squad_size_v1';

const BASE_ONLY_CATEGORIES = new Set([
  'Дом и участок',
  'Постройки',
  'Мебель и объекты',
  'Верстаки и апгрейды',
]);

type SquadSize = 1 | 2 | 3 | 4;
const SQUAD_OPTIONS: { value: SquadSize; label: string }[] = [
  { value: 1, label: 'Соло' },
  { value: 2, label: '÷2' },
  { value: 3, label: '÷3' },
  { value: 4, label: '÷4' },
];

interface PricesCatalogProps {
  lootBag: Record<string, number>;
  setLootBag: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  loadoutCost: number;
  loadoutSlots: number;
  bagSlots: number;
  bagNameShort: string;
  raidBurnedCost: number;
  hasWipeGoal: boolean;
  onBankProfitToGoal: (amount: number) => void;
}

export function PricesCatalog({
  lootBag,
  setLootBag,
  loadoutCost,
  loadoutSlots,
  bagSlots,
  bagNameShort,
  raidBurnedCost,
  hasWipeGoal,
  onBankProfitToGoal,
}: PricesCatalogProps) {
  const [scope, setScope] = useState<'loot' | 'base' | 'barter'>('loot');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('Ценности (краденое)');
  const [rarity, setRarity] = useState<string>('all');
  const [sortOrder, setSortOrder] = useState<'per-slot' | 'price-desc' | 'price-asc' | 'name'>(
    'per-slot'
  );
  const [includeLoadoutCost, setIncludeLoadoutCost] = useState<boolean>(false);
  const [squadSize, setSquadSize] = useState<SquadSize>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_SQUAD_KEY));
      if (saved === 1 || saved === 2 || saved === 3 || saved === 4) return saved;
    } catch {
      // ignore
    }
    return 1;
  });
  const [bagSheetOpen, setBagSheetOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [bankedToGoal, setBankedToGoal] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SQUAD_KEY, String(squadSize));
    } catch {
      // ignore
    }
  }, [squadSize]);

  const scopedItems = useMemo(() => {
    if (scope === 'barter') return [];
    return ALL_ITEMS.filter((item) => {
      const hasPrice = item.fenceMin !== null || item.buyPrice !== null;
      if (!hasPrice) return false;
      const isBaseCat = BASE_ONLY_CATEGORIES.has(item.categoryRu);
      return scope === 'base' ? isBaseCat : !isBaseCat;
    });
  }, [scope]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of scopedItems) {
      counts.set(item.categoryRu, (counts.get(item.categoryRu) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [scopedItems]);

  const handleChangeScope = (next: 'loot' | 'base' | 'barter') => {
    hapticTap('light');
    setScope(next);
    if (next !== 'barter') {
      setCategory(next === 'loot' ? 'Ценности (краденое)' : 'all');
    }
  };

  const handleInspectBarterIngredient = (itemId: string, fallbackName: string) => {
    const item = ALL_ITEMS.find((i) => i.id === itemId);
    const targetScope = item && BASE_ONLY_CATEGORIES.has(item.categoryRu) ? 'base' : 'loot';
    setScope(targetScope);
    setCategory('all');
    setRarity('all');
    setSearch(item?.nameRu ?? fallbackName);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const getAvgValue = (item: (typeof ALL_ITEMS)[number]) => {
    if (item.fenceMin !== null && item.fenceMax !== null) {
      return Math.round((item.fenceMin + item.fenceMax) / 2);
    }
    return item.fenceMin ?? item.buyPrice ?? 0;
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedItems
      .filter((item) => {
        if (category !== 'all' && item.categoryRu !== category) return false;
        if (rarity !== 'all' && item.rarity !== rarity) return false;
        if (
          q &&
          !item.nameRu.toLowerCase().includes(q) &&
          !item.nameEn.toLowerCase().includes(q) &&
          !item.categoryRu.toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortOrder === 'name') return a.nameRu.localeCompare(b.nameRu, 'ru');
        if (sortOrder === 'per-slot') {
          const sa = getAvgValue(a) / getItemSlots(a.id);
          const sb = getAvgValue(b) / getItemSlots(b.id);
          if (sb !== sa) return sb - sa;
        }
        const pa = a.fenceMax ?? a.buyPrice ?? 0;
        const pb = b.fenceMax ?? b.buyPrice ?? 0;
        if (pa !== pb) return sortOrder === 'price-asc' ? pa - pb : pb - pa;
        return getRarityOrder(b.rarity) - getRarityOrder(a.rarity);
      });
  }, [scopedItems, search, category, rarity, sortOrder]);

  const bagSummary = useMemo(() => {
    const entries: {
      id: string;
      nameRu: string;
      rarity: string;
      qty: number;
      minEach: number;
      maxEach: number;
      avgEach: number;
      slotsTotal: number;
    }[] = [];
    let min = 0;
    let max = 0;
    let avg = 0;
    let count = 0;
    let slots = 0;

    for (const [id, qty] of Object.entries(lootBag)) {
      if (qty <= 0) continue;
      const item = ALL_ITEMS.find((i) => i.id === id);
      if (!item) continue;
      const minEach = item.fenceMin ?? item.buyPrice ?? 0;
      const maxEach = item.fenceMax ?? minEach;
      const avgEach = Math.round((minEach + maxEach) / 2);
      const itemSlots = getItemSlots(id) * qty;
      min += minEach * qty;
      max += maxEach * qty;
      avg += avgEach * qty;
      count += qty;
      slots += itemSlots;
      entries.push({
        id,
        nameRu: item.nameRu,
        rarity: item.rarity,
        qty,
        minEach,
        maxEach,
        avgEach,
        slotsTotal: itemSlots,
      });
    }

    const appliedLoadout = includeLoadoutCost ? loadoutCost : 0;
    const netProfit = avg - appliedLoadout - raidBurnedCost;
    const perPlayerProfit = Math.round(netProfit / squadSize);
    const freeSlots = Math.max(0, bagSlots - loadoutSlots);
    const overloadSlots = Math.max(0, slots - freeSlots);
    return {
      entries,
      min,
      max,
      avg,
      count,
      slots,
      appliedLoadout,
      netProfit,
      perPlayerProfit,
      freeSlots,
      overloadSlots,
    };
  }, [lootBag, loadoutCost, includeLoadoutCost, raidBurnedCost, squadSize, bagSlots, loadoutSlots]);

  const updateBag = (id: string, delta: number) => {
    hapticTap('light');
    setLootBag((prev) => {
      const next = (prev[id] ?? 0) + delta;
      const copy = { ...prev };
      if (next <= 0) delete copy[id];
      else copy[id] = Math.min(99, next);
      return copy;
    });
  };

  const handleCopyProfit = async () => {
    if (bagSummary.entries.length === 0) return;
    const sign = bagSummary.netProfit >= 0 ? '+' : '−';
    const perSign = bagSummary.perPlayerProfit >= 0 ? '+' : '−';
    const lines = [
      `ROB RUN · Чистый профит рейда`,
      ...bagSummary.entries.map(
        (e) =>
          `• ${e.nameRu} ×${e.qty} — ${formatUsdRange(e.minEach * e.qty, e.maxEach * e.qty)}`
      ),
      `Лут: ${bagSummary.slots}/${bagSummary.freeSlots} своб. сл. (${bagNameShort})`,
      `Налутал: ${formatUsd(bagSummary.avg)} (${formatUsdRange(bagSummary.min, bagSummary.max)})`,
      includeLoadoutCost
        ? `Закуп (учтён): −${formatUsd(loadoutCost)}`
        : `Закуп: выжил (не вычитался)`,
      ...(raidBurnedCost > 0 ? [`Сожжено декодеров: −${formatUsd(raidBurnedCost)}`] : []),
      `Чистый профит: ${sign}${formatUsd(Math.abs(bagSummary.netProfit))}`,
      ...(squadSize > 1
        ? [`На игрока (отряд ÷${squadSize}): ${perSign}${formatUsd(Math.abs(bagSummary.perPlayerProfit))}`]
        : []),
    ];
    const ok = await copyToClipboard(lines.join('\n'));
    if (ok) {
      hapticNotify('success');
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleBankToGoal = () => {
    if (bagSummary.perPlayerProfit <= 0) return;
    hapticNotify('success');
    onBankProfitToGoal(bagSummary.perPlayerProfit);
    setBankedToGoal(true);
    window.setTimeout(() => setBankedToGoal(false), 2000);
  };

  const isOverloaded = bagSummary.overloadSlots > 0;
  const showFloatingBar = bagSummary.count > 0 && scope !== 'barter';

  return (
    <div className={`space-y-4 ${showFloatingBar ? 'pb-floating-safe' : 'pb-6'}`}>
      {/* Header + 3-Way Scope Switch */}
      <div className="space-y-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[var(--ink)]">
            {scope === 'barter' ? 'Бартер' : 'База предметов'}
          </h1>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">
            {scope === 'barter'
              ? 'Подозрительная дверь · 9 сделок'
              : `${scopedItems.length} ${pluralizeRu(
                  scopedItems.length,
                  'предмет',
                  'предмета',
                  'предметов'
                )} · ${
                  scope === 'loot'
                    ? 'жмите «+», чтобы посчитать профит рейда'
                    : 'цены покупки и продажи построек и верстаков'
                }`}
          </p>
        </div>

        <div className="grid grid-cols-3 p-1 rounded-xl border border-[var(--border)] bg-[var(--surface)]">
          <button
            type="button"
            onClick={() => handleChangeScope('loot')}
            className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
              scope === 'loot'
                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'text-[var(--ink-secondary)]'
            }`}
          >
            Лут
          </button>
          <button
            type="button"
            onClick={() => handleChangeScope('base')}
            className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
              scope === 'base'
                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'text-[var(--ink-secondary)]'
            }`}
          >
            База
          </button>
          <button
            type="button"
            data-testid="prices-scope-barter"
            onClick={() => handleChangeScope('barter')}
            className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
              scope === 'barter'
                ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                : 'text-[var(--ink-secondary)]'
            }`}
          >
            Бартер
          </button>
        </div>
      </div>

      {scope === 'barter' ? (
        <BarterCalculator onInspectIngredient={handleInspectBarterIngredient} />
      ) : (
        <>
          {/* Category Horizontal Scroller */}
          <div className="relative">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 pr-8">
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setCategory('all');
                }}
                className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  category === 'all'
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)]'
                }`}
              >
                Все · {scopedItems.length}
              </button>
              {categories.map(([cat, count]) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    setCategory(cat);
                  }}
                  className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                    category === cat
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                  }`}
                >
                  {cat} · {count}
                </button>
              ))}
            </div>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute right-0 top-0 bottom-0.5 w-9 bg-gradient-to-l from-[var(--bg)] via-[var(--bg)]/80 to-transparent flex items-center justify-end"
            >
              <ChevronRight className="w-4 h-4 text-[var(--ink-muted)]" />
            </div>
          </div>

          {/* Full-Width Search Row + 50/50 Filters Row Below */}
          <div className="space-y-2">
            <div className="relative w-full">
              <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск лута (слиток, часы, ключ)..."
                className="w-full min-h-[44px] pl-9 pr-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
              />
              {search && (
                <button
                  type="button"
                  aria-label="Очистить поиск"
                  onClick={() => setSearch('')}
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center text-[var(--ink-muted)]"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                aria-label="Редкость"
                value={rarity}
                onChange={(e) => setRarity(e.target.value)}
                className="w-full min-h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)]"
              >
                <option value="all">Все редкости</option>
                <option value="Экзотический">Экзотический</option>
                <option value="Легендарный">Легендарный</option>
                <option value="Эпический">Эпический</option>
                <option value="Необычный">Необычный</option>
                <option value="Обычный">Обычный</option>
              </select>

              <select
                aria-label="Сортировка цен"
                value={sortOrder}
                onChange={(e) =>
                  setSortOrder(e.target.value as 'per-slot' | 'price-desc' | 'price-asc' | 'name')
                }
                className="w-full min-h-[42px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)]"
              >
                <option value="per-slot">Выгоднее ($/сл.)</option>
                <option value="price-desc">Дорогие сверху</option>
                <option value="price-asc">Дешёвые сверху</option>
                <option value="name">По алфавиту</option>
              </select>
            </div>
          </div>

          {/* Item Cards */}
          <div className="space-y-2.5">
            {filtered.slice(0, 120).map((item, idx) => {
              const inBag = lootBag[item.id] ?? 0;
              const slots = getItemSlots(item.id);
              const avgPrice = getAvgValue(item);
              const perSlot = Math.round(avgPrice / slots);
              const rarityColor = getRarityColorVar(item.rarity);

              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border p-3 flex items-center justify-between gap-2.5 transition-colors ${
                    inBag > 0
                      ? 'border-[var(--accent)] bg-[var(--surface-elevated)]'
                      : 'border-[var(--border)] bg-[var(--surface)]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <ItemIcon
                      id={item.id}
                      alt={item.nameRu}
                      size="lg"
                      rarity={item.rarity}
                      eager={idx < 6}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[var(--ink)] leading-snug break-words">
                        {item.nameRu}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs mt-0.5">
                        <span className="font-semibold" style={{ color: rarityColor }}>
                          {item.rarity || 'Обычный'}
                        </span>
                        <span className="font-mono-num text-[var(--ink-muted)] whitespace-nowrap">
                          {slots}&nbsp;сл.
                        </span>
                        {scope === 'loot' && perSlot > 0 && (
                          <span className="font-mono-num text-[var(--ink-secondary)] font-semibold whitespace-nowrap">
                            ~{Math.round(perSlot).toLocaleString('ru-RU')}&nbsp;$/сл.
                          </span>
                        )}
                      </div>

                      <div className="font-mono-num text-sm font-bold text-[var(--ink)] mt-1 whitespace-nowrap">
                        {item.fenceMin !== null && item.fenceMax !== null
                          ? formatUsdRange(item.fenceMin, item.fenceMax)
                          : formatUsd(item.buyPrice)}
                      </div>

                      {item.buyPrice !== null && item.fenceMin !== null && (
                        <div className="font-mono-num text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
                          Покупка: {formatUsd(item.buyPrice)}
                        </div>
                      )}
                    </div>
                  </div>

                  {scope === 'loot' && (
                    <div className="flex items-center justify-end gap-1 shrink-0 w-[92px]">
                      {inBag > 0 ? (
                        <>
                          <button
                            type="button"
                            aria-label={`Убрать ${item.nameRu} из добычи`}
                            onClick={() => updateBag(item.id, -1)}
                            className="w-8 h-9 rounded-xl border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center text-[var(--ink)]"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-5 text-center font-mono-num text-xs font-bold text-[var(--ink)]">
                            {inBag}
                          </span>
                          <button
                            type="button"
                            aria-label={`Добавить ${item.nameRu} в добычу`}
                            onClick={() => updateBag(item.id, 1)}
                            className="w-8 h-9 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Добавить ${item.nameRu} в добычу`}
                          onClick={() => updateBag(item.id, 1)}
                          className="w-full min-h-[36px] px-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] flex items-center justify-center gap-1 text-xs font-semibold text-[var(--ink)] whitespace-nowrap"
                        >
                          <Plus className="w-3.5 h-3.5 shrink-0" />
                          <span>В лут</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {filtered.length > 120 && (
            <p className="text-center text-xs text-[var(--ink-muted)]">
              Показано 120 из {filtered.length}. Уточните поиск или выберите категорию.
            </p>
          )}
        </>
      )}

      {/* Unified Raid Net Profit Floating Bar strictly ABOVE Bottom Tab Bar */}
      {showFloatingBar && (
        <div className="fixed floating-above-tabbar left-0 right-0 z-30 px-3 pointer-events-none">
          <div className="max-w-xl mx-auto pointer-events-auto">
            <button
              type="button"
              data-testid="prices-profit-bar"
              onClick={() => {
                hapticTap('medium');
                setBagSheetOpen(true);
              }}
              className={`w-full min-h-[56px] rounded-2xl border bg-[var(--surface)] px-3.5 py-2 flex items-center justify-between gap-2 shadow-2xl text-left ${
                isOverloaded ? 'border-[var(--danger)]' : 'border-[var(--border-strong)]'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    isOverloaded
                      ? 'bg-[var(--danger)] text-white'
                      : 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  }`}
                >
                  {isOverloaded ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : (
                    <Briefcase className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div
                    className="text-xs font-semibold truncate"
                    style={{ color: isOverloaded ? 'var(--danger)' : 'var(--ink)' }}
                  >
                    Лут: {bagSummary.slots}/{bagSummary.freeSlots} своб. сл.
                    {isOverloaded ? ` (+${bagSummary.overloadSlots})` : ''}
                  </div>
                  <div
                    data-testid="prices-profit-subline"
                    className="text-[10.5px] sm:text-[11px] font-mono-num text-[var(--ink-muted)] truncate"
                  >
                    {formatUsd(bagSummary.avg)} ·{' '}
                    {includeLoadoutCost ? `Закуп −${formatUsd(loadoutCost)}` : 'Без закупа'}
                    {raidBurnedCost > 0 ? ` · Взлом −${formatUsd(raidBurnedCost)}` : ''}
                  </div>
                </div>
              </div>
              <div className="text-right shrink-0">
                <div className="text-[10px] text-[var(--ink-muted)] leading-none">
                  {squadSize > 1 ? `На игрока (÷${squadSize})` : 'Чистый профит'}
                </div>
                <div
                  className="font-mono-num text-sm font-bold whitespace-nowrap mt-0.5"
                  style={{
                    color:
                      (squadSize > 1 ? bagSummary.perPlayerProfit : bagSummary.netProfit) >= 0
                        ? 'var(--success)'
                        : 'var(--danger)',
                  }}
                >
                  {(squadSize > 1 ? bagSummary.perPlayerProfit : bagSummary.netProfit) >= 0
                    ? '+'
                    : '−'}
                  {formatUsd(
                    Math.abs(squadSize > 1 ? bagSummary.perPlayerProfit : bagSummary.netProfit)
                  )}
                </div>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* Unified Raid Net Profit BottomSheet */}
      <BottomSheet
        open={bagSheetOpen}
        onClose={() => setBagSheetOpen(false)}
        title="Чистый профит рейда"
        subtitle={`Лут: ${bagSummary.slots} / ${bagSummary.freeSlots} своб. сл. (${bagNameShort}, закуп ${loadoutSlots} сл.)`}
        headerRight={
          <button
            type="button"
            onClick={() => {
              hapticTap('medium');
              setLootBag({});
              setBagSheetOpen(false);
            }}
            className="min-h-[36px] px-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--danger)]"
          >
            Сброс
          </button>
        }
      >
        <div className="space-y-4">
          {/* Free Bag Slots Overload Warning */}
          {isOverloaded && (
            <div
              data-testid="profit-overload-warning"
              className="rounded-xl border border-[var(--danger)]/60 bg-[var(--danger)]/10 px-3 py-2 flex items-start gap-2 text-xs text-[var(--danger)]"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Перегруз рюкзака на <strong>+{bagSummary.overloadSlots} сл.</strong> (свободно{' '}
                {bagSummary.freeSlots} сл. из {bagSlots} сл. с учётом закупа {loadoutSlots} сл.)
              </span>
            </div>
          )}

          {/* Squad Profit Split Switcher (1–4 players) */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--ink)] inline-flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-[var(--ink-secondary)]" />
                Делёжка на отряд
              </span>
              <span className="font-mono-num text-[11px] text-[var(--ink-muted)]">
                {squadSize === 1 ? '1 игрок' : `${squadSize} игрока`}
              </span>
            </div>
            <div data-testid="squad-split-controls" className="grid grid-cols-4 gap-1.5">
              {SQUAD_OPTIONS.map((opt) => {
                const active = squadSize === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      hapticTap('light');
                      setSquadSize(opt.value);
                    }}
                    className={`h-9 rounded-xl border text-xs font-semibold transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--ink-secondary)]">Налутал (средняя скупщика)</span>
              <span className="font-mono-num font-bold text-[var(--ink)] whitespace-nowrap">
                {formatUsd(bagSummary.avg)}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px] text-[var(--ink-muted)]">
              <span>Вилка скупщика (мин – макс)</span>
              <span className="font-mono-num whitespace-nowrap">
                {formatUsdRange(bagSummary.min, bagSummary.max)}
              </span>
            </div>

            {/* Interactive Checkbox: Учитывать закуп */}
            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                setIncludeLoadoutCost((v) => !v);
              }}
              className="w-full py-2 px-2.5 -mx-1 rounded-xl border border-[var(--border)] bg-[var(--bg)] flex items-center justify-between gap-2 text-xs text-left"
            >
              <span className="inline-flex items-center gap-2 text-[var(--ink)] font-medium">
                {includeLoadoutCost ? (
                  <CheckSquare className="w-4 h-4 text-[var(--accent)] shrink-0" />
                ) : (
                  <Square className="w-4 h-4 text-[var(--ink-muted)] shrink-0" />
                )}
                <span>Учитывать закуп (потеря гира)</span>
              </span>
              <span
                className={`font-mono-num font-semibold whitespace-nowrap ${
                  includeLoadoutCost
                    ? 'text-[var(--danger)]'
                    : 'text-[var(--ink-muted)] line-through'
                }`}
              >
                −{formatUsd(loadoutCost)}
              </span>
            </button>

            {/* Burned decoders from Raid tab */}
            <div className="flex items-center justify-between text-xs">
              <span className="text-[var(--ink-secondary)]">
                Сожжено декодеров (вкладка «Взлом»)
              </span>
              <span
                className="font-mono-num font-semibold whitespace-nowrap"
                style={{ color: raidBurnedCost > 0 ? 'var(--danger)' : 'var(--ink-muted)' }}
              >
                {raidBurnedCost > 0 ? `−${formatUsd(raidBurnedCost)}` : '0 $'}
              </span>
            </div>

            <div className="pt-2.5 border-t border-[var(--border)] space-y-1.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--ink)]">
                  <TrendingUp className="w-4 h-4" /> Чистый профит
                </span>
                <span
                  className="font-display text-2xl font-bold font-mono-num whitespace-nowrap"
                  style={{
                    color: bagSummary.netProfit >= 0 ? 'var(--success)' : 'var(--danger)',
                  }}
                >
                  {bagSummary.netProfit >= 0 ? '+' : '−'}
                  {formatUsd(Math.abs(bagSummary.netProfit))}
                </span>
              </div>

              {squadSize > 1 && (
                <div
                  data-testid="squad-per-player-row"
                  className="flex items-baseline justify-between gap-2 rounded-xl bg-[var(--surface-elevated)] px-3 py-2"
                >
                  <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                    На игрока (÷{squadSize})
                  </span>
                  <span
                    className="font-mono-num text-base font-bold whitespace-nowrap"
                    style={{
                      color:
                        bagSummary.perPlayerProfit >= 0 ? 'var(--success)' : 'var(--danger)',
                    }}
                  >
                    {bagSummary.perPlayerProfit >= 0 ? '+' : '−'}
                    {formatUsd(Math.abs(bagSummary.perPlayerProfit))}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Loot items list */}
          <div className="space-y-2">
            {bagSummary.entries.map((entry) => (
              <div
                key={entry.id}
                data-testid={`profit-loot-row-${entry.id}`}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-hidden">
                  <ItemIcon id={entry.id} alt={entry.nameRu} size="sm" rarity={entry.rarity} />
                  <div className="min-w-0 flex-1 overflow-hidden">
                    <div className="text-xs sm:text-sm font-semibold text-[var(--ink)] leading-snug break-words">
                      {entry.nameRu}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 font-mono-num">
                      <span className="text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
                        {formatUsdRange(entry.minEach * entry.qty, entry.maxEach * entry.qty)}
                      </span>
                      <span className="px-1.5 py-0.5 rounded-md border border-[var(--border)] bg-[var(--bg)] text-[10px] font-semibold text-[var(--ink-secondary)] whitespace-nowrap">
                        {entry.slotsTotal}&nbsp;сл.
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Уменьшить ${entry.nameRu}`}
                    onClick={() => updateBag(entry.id, -1)}
                    className="w-8 h-8 rounded-lg border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center text-[var(--ink)]"
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <span className="w-5 text-center font-mono-num text-xs font-bold text-[var(--ink)]">
                    {entry.qty}
                  </span>
                  <button
                    type="button"
                    aria-label={`Увеличить ${entry.nameRu}`}
                    onClick={() => updateBag(entry.id, 1)}
                    className="w-8 h-8 rounded-lg border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center text-[var(--ink)]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Bank Profit to Wipe Goal + Share to Telegram */}
          <div className="space-y-2">
            {bagSummary.perPlayerProfit > 0 && (
              <button
                type="button"
                data-testid="bank-profit-to-goal-btn"
                onClick={handleBankToGoal}
                className="w-full min-h-[44px] rounded-xl border border-[var(--warning)]/60 bg-[var(--warning)]/15 text-[var(--warning)] text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                {bankedToGoal ? (
                  <>
                    <Check className="w-4 h-4" /> Зачислено в копилку цели ✓
                  </>
                ) : (
                  <>
                    <Target className="w-4 h-4" /> + В копилку цели (+
                    {formatUsd(bagSummary.perPlayerProfit)})
                    {!hasWipeGoal ? ' · Поставки' : ''}
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={handleCopyProfit}
              className="w-full min-h-[48px] rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-semibold inline-flex items-center justify-center gap-2"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4" /> Отчёт скопирован
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" /> В Telegram
                </>
              )}
            </button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
