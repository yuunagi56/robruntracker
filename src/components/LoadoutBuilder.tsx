import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Backpack,
  Bookmark,
  BookmarkPlus,
  Box,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  BAG_OPTIONS,
  BUYABLE_WEAPONS,
  BUYABLE_WEAPON_GROUPS,
  ITEMS_BY_ID,
  LOADOUT_ITEM_IDS,
  WEAPONS_BY_ID,
  buildLoadoutForBudgetFiltered,
  formatUsd,
  formatUsdRange,
  getItemBuyPrice,
  getItemSlots,
  getRarityColorVar,
  getRarityOrder,
  type LoadoutGroupKey,
} from '../data/catalog';
import { SUPPLY_BY_ITEM_ID } from '../data/supplyCatalog';
import type { SavedLoadoutPreset } from '../types';
import { formatBagShortName } from '../utils/raidMath';
import { isLoadoutItemUnlocked } from '../utils/supplyTree';
import { copyToClipboard, hapticNotify, hapticTap } from '../utils/telegram';
import { BottomSheet } from './BottomSheet';
import { ItemIcon } from './ItemIcon';
import { Loadout3DShowcase } from './Loadout3DShowcase';

const STORAGE_ONLY_UNLOCKED_KEY = 'robrun_loadout_only_unlocked_v1';

const GROUP_TABS: { key: LoadoutGroupKey; label: string }[] = [
  { key: 'weapons', label: 'Оружие' },
  { key: 'ammo', label: 'Патроны' },
  { key: 'armor', label: 'Броня' },
  { key: 'meds', label: 'Медицина' },
  { key: 'grenades', label: 'Гранаты' },
  { key: 'breach', label: 'Взлом' },
  { key: 'defense', label: 'Защита' },
];

interface LoadoutBuilderProps {
  cart: Record<string, number>;
  setCart: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  bagId: string;
  setBagId: React.Dispatch<React.SetStateAction<string>>;
  savedPresets: SavedLoadoutPreset[];
  setSavedPresets: React.Dispatch<React.SetStateAction<SavedLoadoutPreset[]>>;
  unlockedSupplyIds: ReadonlySet<string>;
}

export function LoadoutBuilder({
  cart,
  setCart,
  bagId,
  setBagId,
  savedPresets,
  setSavedPresets,
  unlockedSupplyIds,
}: LoadoutBuilderProps) {
  const [group, setGroup] = useState<LoadoutGroupKey>('weapons');
  const [search, setSearch] = useState('');
  const [rarityFilter, setRarityFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'dps' | 'price-asc' | 'price-desc' | 'damage'>('dps');
  const [onlyUnlocked, setOnlyUnlocked] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_ONLY_UNLOCKED_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [selectedMkByBase, setSelectedMkByBase] = useState<Record<string, string>>({});
  const [expandedWeapons, setExpandedWeapons] = useState<Record<string, boolean>>({});

  const [budgetInput, setBudgetInput] = useState<string>('');
  const [showBudgetPanel, setShowBudgetPanel] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [showSaveForm, setShowSaveForm] = useState(false);
  const [saveSheetOpen, setSaveSheetOpen] = useState(false);
  const [inspectPreset, setInspectPreset] = useState<SavedLoadoutPreset | null>(null);
  const [copied, setCopied] = useState(false);
  const [cartSheetOpen, setCartSheetOpen] = useState(false);
  const [bagSheetOpen, setBagSheetOpen] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ONLY_UNLOCKED_KEY, onlyUnlocked ? '1' : '0');
    } catch {
      // ignore
    }
  }, [onlyUnlocked]);

  const activeBag = useMemo(
    () => BAG_OPTIONS.find((b) => b.id === bagId) ?? BAG_OPTIONS[2],
    [bagId]
  );

  const checkUnlocked = useMemo(
    () => (itemId: string) => isLoadoutItemUnlocked(itemId, unlockedSupplyIds, SUPPLY_BY_ITEM_ID),
    [unlockedSupplyIds]
  );

  const toggleWeaponExpand = (baseKey: string) => {
    hapticTap('light');
    setExpandedWeapons((prev) => ({ ...prev, [baseKey]: !prev[baseKey] }));
  };

  const setQty = (id: string, delta: number) => {
    hapticTap('light');
    setCart((prev) => {
      const nextQty = (prev[id] ?? 0) + delta;
      const copy = { ...prev };
      if (nextQty <= 0) {
        delete copy[id];
      } else {
        copy[id] = Math.min(99, nextQty);
      }
      return copy;
    });
  };

  const applyPreset = (items: Record<string, number>) => {
    hapticTap('medium');
    setCart({ ...items });
  };

  const applyBudgetBuild = (budget: number) => {
    if (!budget || budget <= 0) return;
    hapticNotify('success');
    setCart(
      buildLoadoutForBudgetFiltered(budget, onlyUnlocked ? checkUnlocked : undefined)
    );
    setShowBudgetPanel(false);
    setCartSheetOpen(true);
  };

  const handleSavePreset = () => {
    const trimmed = presetName.trim() || `Мой закуп #${savedPresets.length + 1}`;
    if (Object.keys(cart).length === 0) return;
    hapticNotify('success');
    const next: SavedLoadoutPreset = {
      id: `${Date.now()}`,
      name: trimmed,
      items: { ...cart },
      createdAt: Date.now(),
    };
    setSavedPresets((prev) => [next, ...prev].slice(0, 12));
    setPresetName('');
    setShowSaveForm(false);
    setSaveSheetOpen(false);
  };

  const deletePreset = (id: string) => {
    hapticTap('light');
    setSavedPresets((prev) => prev.filter((p) => p.id !== id));
    if (inspectPreset?.id === id) setInspectPreset(null);
  };

  const { filteredWeaponGroups, hiddenWeaponsCount } = useMemo(() => {
    const q = search.trim().toLowerCase();
    let hidden = 0;
    const baseFiltered = BUYABLE_WEAPON_GROUPS.filter((g) => {
      if (rarityFilter !== 'all' && g.rarity !== rarityFilter) return false;
      if (
        q &&
        !g.baseName.toLowerCase().includes(q) &&
        !g.variants.some(
          (v) =>
            v.weapon.nameRu.toLowerCase().includes(q) ||
            v.weapon.nameEn.toLowerCase().includes(q)
        )
      ) {
        return false;
      }
      return true;
    });

    const mapped = baseFiltered
      .map((g) => {
        if (!onlyUnlocked) return g;
        const unlockedVariants = g.variants.filter((v) => checkUnlocked(v.weapon.id));
        hidden += g.variants.length - unlockedVariants.length;
        if (unlockedVariants.length === 0) return null;
        return {
          ...g,
          variants: unlockedVariants,
          maxDps: Math.max(...unlockedVariants.map((v) => v.weapon.dps)),
          maxDamage: Math.max(...unlockedVariants.map((v) => v.weapon.damage)),
          minPrice: Math.min(...unlockedVariants.map((v) => getItemBuyPrice(v.weapon))),
        };
      })
      .filter((g): g is NonNullable<typeof g> => g !== null)
      .sort((a, b) => {
        if (sortBy === 'dps') return b.maxDps - a.maxDps;
        if (sortBy === 'damage') return b.maxDamage - a.maxDamage;
        return sortBy === 'price-asc' ? a.minPrice - b.minPrice : b.minPrice - a.minPrice;
      });

    return { filteredWeaponGroups: mapped, hiddenWeaponsCount: hidden };
  }, [search, rarityFilter, sortBy, onlyUnlocked, checkUnlocked]);

  const { filteredGear, hiddenGearCount } = useMemo(() => {
    if (group === 'weapons') return { filteredGear: [], hiddenGearCount: 0 };
    const q = search.trim().toLowerCase();
    const base = LOADOUT_ITEM_IDS[group]
      .map((id) => ITEMS_BY_ID[id])
      .filter((item): item is NonNullable<typeof item> =>
        Boolean(item && item.buyPrice !== null && item.buyPrice > 0)
      )
      .filter((item) => {
        if (rarityFilter !== 'all' && item.rarity !== rarityFilter) return false;
        if (q && !item.nameRu.toLowerCase().includes(q) && !item.nameEn.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      });

    const visible = onlyUnlocked ? base.filter((item) => checkUnlocked(item.id)) : base;
    const hidden = base.length - visible.length;
    visible.sort((a, b) => {
      const ra = getRarityOrder(a.rarity);
      const rb = getRarityOrder(b.rarity);
      if (ra !== rb) return ra - rb;
      return getItemBuyPrice(a) - getItemBuyPrice(b);
    });
    return { filteredGear: visible, hiddenGearCount: hidden };
  }, [group, search, rarityFilter, onlyUnlocked, checkUnlocked]);

  const hiddenCount = group === 'weapons' ? hiddenWeaponsCount : hiddenGearCount;

  const cartSummary = useMemo(() => {
    const entries: {
      id: string;
      nameRu: string;
      rarity: string;
      qty: number;
      unitBuy: number | null;
      unitActive: number;
      slotsEach: number;
      slotsTotal: number;
    }[] = [];

    let totalBuy = 0;
    let totalFenceMin = 0;
    let totalFenceMax = 0;
    let totalCount = 0;
    let totalSlots = 0;

    for (const [id, qty] of Object.entries(cart)) {
      if (qty <= 0) continue;
      const weapon = WEAPONS_BY_ID[id];
      const item = ITEMS_BY_ID[id];
      const src = weapon ?? item;
      if (!src) continue;

      const unitActive = getItemBuyPrice(src);
      const slotsEach = getItemSlots(id);
      totalBuy += unitActive * qty;
      if (src.fenceMin !== null) totalFenceMin += src.fenceMin * qty;
      if (src.fenceMax !== null) totalFenceMax += src.fenceMax * qty;
      totalCount += qty;
      totalSlots += slotsEach * qty;

      entries.push({
        id,
        nameRu: src.nameRu,
        rarity: src.rarity,
        qty,
        unitBuy: src.buyPrice,
        unitActive,
        slotsEach,
        slotsTotal: slotsEach * qty,
      });
    }

    return {
      entries,
      totalBuy,
      totalFenceMin,
      totalFenceMax,
      totalCount,
      totalSlots,
      isOverloaded: totalSlots > activeBag.slots,
    };
  }, [cart, activeBag.slots]);

  const handleCopyLoadout = async () => {
    if (cartSummary.entries.length === 0) return;
    const lines = [
      `ROB RUN · Закуп (${activeBag.nameRu}: ${cartSummary.totalSlots}/${activeBag.slots} сл.)`,
      ...cartSummary.entries.map(
        (e) =>
          `• ${e.nameRu} ×${e.qty} — ${formatUsd(e.unitActive * e.qty)}${
            e.unitBuy === null ? ' (лут/бартер)' : ''
          }`
      ),
      `Итого закуп: ${formatUsd(cartSummary.totalBuy)}`,
      `Скупщик вернёт: ${formatUsdRange(cartSummary.totalFenceMin, cartSummary.totalFenceMax)}`,
    ];
    const ok = await copyToClipboard(lines.join('\n'));
    if (ok) {
      hapticNotify('success');
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  return (
    <div className={`space-y-2 ${cartSummary.totalCount > 0 ? 'pb-floating-safe' : 'pb-6'}`}>
      {/* Row 1: Compact Title + Save & Budget Actions */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[var(--ink)] leading-tight truncate">
              Конструктор закупа
            </h1>
            <p className="text-[10.5px] sm:text-xs text-[var(--ink-muted)] leading-tight truncate">
              {BUYABLE_WEAPON_GROUPS.length} моделей ({BUYABLE_WEAPONS.length} мод.) · покупное
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={cartSummary.totalCount === 0}
              onClick={() => {
                hapticTap('medium');
                setPresetName('');
                setSaveSheetOpen(true);
              }}
              className="min-h-[32px] px-2 sm:px-2.5 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-35 transition-opacity"
            >
              <BookmarkPlus className="w-3.5 h-3.5 shrink-0" />
              <span>Сохранить</span>
            </button>
            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                setShowBudgetPanel((v) => !v);
              }}
              className={`min-h-[32px] px-2 sm:px-2.5 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                showBudgetPanel
                  ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Бюджет</span>
            </button>
          </div>
        </div>

        {/* Row 2: Compact Bag Chip + Only-Unlocked Switch in ONE row at 360px */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              hapticTap('light');
              setBagSheetOpen(true);
            }}
            aria-label="Выбрать сумку"
            className={`min-h-[34px] px-2 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
              cartSummary.isOverloaded
                ? 'border-[var(--danger)] bg-[var(--danger)]/10 text-[var(--danger)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--accent)]'
            }`}
          >
            <Backpack className="w-3.5 h-3.5 shrink-0" />
            <span>{formatBagShortName(activeBag)}</span>
            <span className="font-mono-num text-[10.5px] opacity-75">
              · {activeBag.slots}&nbsp;сл.
            </span>
            <ChevronDown className="w-3 h-3 shrink-0 opacity-75" />
          </button>

          <button
            type="button"
            role="switch"
            aria-checked={onlyUnlocked}
            onClick={() => {
              hapticTap('light');
              setOnlyUnlocked((v) => !v);
            }}
            className={`flex-1 min-w-0 min-h-[34px] px-2 rounded-xl border flex items-center justify-between gap-1.5 text-[11px] transition-colors ${
              onlyUnlocked
                ? 'border-[var(--success)]/70 bg-[var(--success)]/10 text-[var(--ink)]'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
            }`}
          >
            <span className="flex items-center gap-1.5 min-w-0">
              <span
                aria-hidden="true"
                className={`w-7 h-4 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                  onlyUnlocked ? 'bg-[var(--success)] justify-end' : 'bg-[var(--border-strong)] justify-start'
                }`}
              >
                <span className="w-3 h-3 rounded-full bg-white shadow-sm block" />
              </span>
              <span className="font-semibold truncate">Только изученное</span>
            </span>
            <span className="font-mono-num text-[10px] text-[var(--ink-muted)] whitespace-nowrap shrink-0">
              {onlyUnlocked
                ? hiddenCount > 0
                  ? `−${hiddenCount}`
                  : 'всё'
                : `${unlockedSupplyIds.size}`}
            </span>
          </button>
        </div>

        {/* Collapsible 3D Loadout Showcase — collapsed by default when cart is empty */}
        <Loadout3DShowcase
          items={cart}
          bagId={activeBag.id}
          collapsible
          autoExpandWhenNonEmpty
          hideOverlayBadges
        />

        {/* Budget Quick Auto-Builder */}
        {showBudgetPanel && (
          <div className="rounded-2xl border border-[var(--accent)] bg-[var(--surface)] p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ink)]">
                Собрать выход на бюджет
              </span>
              <button
                type="button"
                aria-label="Скрыть бюджет"
                onClick={() => setShowBudgetPanel(false)}
                className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-4 gap-1.5">
              {[25000, 50000, 150000, 300000].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => applyBudgetBuild(val)}
                  className="min-h-[40px] rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] font-mono-num text-xs font-semibold text-[var(--ink)] whitespace-nowrap"
                >
                  {(val / 1000).toFixed(0)}k&nbsp;$
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                type="number"
                min={5000}
                step={5000}
                value={budgetInput}
                onChange={(e) => setBudgetInput(e.target.value)}
                placeholder="Своя сумма в $ (напр. 75000)..."
                className="flex-1 min-h-[42px] rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 text-xs font-mono-num text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
              />
              <button
                type="button"
                onClick={() => applyBudgetBuild(Number(budgetInput))}
                disabled={!budgetInput || Number(budgetInput) <= 0}
                className="min-h-[42px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
              >
                Собрать
              </button>
            </div>
          </div>
        )}

        {/* User's Saved Loadouts (only user-saved loadouts, zero built-in presets) */}
        {savedPresets.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--ink-secondary)]">
                Мои сохранённые закупы ({savedPresets.length})
              </span>
            </div>
            <div className="relative">
              <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-1 pr-6">
                {savedPresets.map((preset) => {
                  const itemEntries = Object.entries(preset.items).filter(([, q]) => q > 0);
                  const total = itemEntries.reduce((sum, [id, qty]) => {
                    const src = WEAPONS_BY_ID[id] ?? ITEMS_BY_ID[id];
                    return sum + (src ? getItemBuyPrice(src) * qty : 0);
                  }, 0);
                  const count = itemEntries.reduce((a, [, q]) => a + q, 0);
                  const previewIds = itemEntries.slice(0, 4).map(([id]) => id);

                  return (
                    <div
                      key={preset.id}
                      className="shrink-0 w-[228px] rounded-2xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] p-3 flex flex-col justify-between gap-2.5 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            hapticTap('light');
                            setInspectPreset(preset);
                          }}
                          className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)] truncate text-left flex-1 min-w-0"
                        >
                          <Bookmark className="w-3.5 h-3.5 shrink-0 text-[var(--ink-secondary)]" />
                          <span className="truncate">{preset.name}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Удалить закуп ${preset.name}`}
                          onClick={() => deletePreset(preset.id)}
                          className="p-1 -m-1 text-[var(--ink-muted)] hover:text-[var(--danger)] shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Mini item icons strip */}
                      <button
                        type="button"
                        onClick={() => {
                          hapticTap('light');
                          setInspectPreset(preset);
                        }}
                        className="flex items-center gap-1.5 text-left"
                      >
                        {previewIds.map((id) => {
                          const src = WEAPONS_BY_ID[id] ?? ITEMS_BY_ID[id];
                          return (
                            <ItemIcon
                              key={id}
                              id={id}
                              alt={src?.nameRu ?? id}
                              size="xs"
                              rarity={src?.rarity}
                            />
                          );
                        })}
                        {itemEntries.length > 4 && (
                          <span className="text-[10px] font-mono-num font-semibold text-[var(--ink-muted)] pl-0.5">
                            +{itemEntries.length - 4}
                          </span>
                        )}
                      </button>

                      <div className="flex items-center justify-between gap-2 pt-1 border-t border-[var(--border)]">
                        <div className="min-w-0">
                          <div className="font-mono-num text-xs font-bold text-[var(--ink)] whitespace-nowrap">
                            {formatUsd(total)}
                          </div>
                          <div className="text-[10px] font-mono-num text-[var(--ink-muted)]">
                            {count} шт.
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              hapticTap('light');
                              setInspectPreset(preset);
                            }}
                            className="min-h-[30px] px-2 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[11px] font-semibold text-[var(--ink)] inline-flex items-center gap-1"
                          >
                            <Box className="w-3 h-3" /> 3D
                          </button>
                          <button
                            type="button"
                            onClick={() => applyPreset(preset.items)}
                            className="min-h-[30px] px-2.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-[11px] font-semibold"
                          >
                            Взять
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-0 bottom-1 w-8 bg-gradient-to-l from-[var(--bg)] to-transparent flex items-center justify-end"
              >
                <ChevronRight className="w-4 h-4 text-[var(--ink-muted)]" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Category Horizontal Bar */}
      <div className="relative">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 pr-7">
          {GROUP_TABS.map((tab) => {
            const active = tab.key === group;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setGroup(tab.key);
                }}
                className={`min-h-[34px] px-3 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute right-0 top-0 bottom-0.5 w-7 bg-gradient-to-l from-[var(--bg)] to-transparent flex items-center justify-end"
        >
          <ChevronRight className="w-4 h-4 text-[var(--ink-muted)]" />
        </div>
      </div>

      {/* Compact Search & Filters */}
      <div className="space-y-1.5">
        <div className="relative w-full">
          <Search className="w-3.5 h-3.5 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск модели оружия или предмета..."
            className="w-full min-h-[36px] pl-8 pr-8 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs sm:text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
          />
          {search && (
            <button
              type="button"
              aria-label="Очистить поиск"
              onClick={() => setSearch('')}
              className="absolute right-1 top-1/2 -translate-y-1/2 w-7 h-7 flex items-center justify-center text-[var(--ink-muted)]"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className={`grid gap-1.5 ${group === 'weapons' ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {group === 'weapons' && (
            <select
              aria-label="Сортировка оружия"
              value={sortBy}
              onChange={(e) =>
                setSortBy(e.target.value as 'dps' | 'price-asc' | 'price-desc' | 'damage')
              }
              className="min-h-[34px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)]"
            >
              <option value="dps">Сортировка: По DPS</option>
              <option value="damage">По урону</option>
              <option value="price-asc">Сначала дешевле</option>
              <option value="price-desc">Сначала дороже</option>
            </select>
          )}

          <select
            aria-label="Фильтр редкости"
            value={rarityFilter}
            onChange={(e) => setRarityFilter(e.target.value)}
            className="min-h-[34px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs font-medium text-[var(--ink)]"
          >
            <option value="all">Все редкости</option>
            <option value="Обычный">Обычный</option>
            <option value="Необычный">Необычный</option>
            <option value="Эпический">Эпический</option>
            <option value="Легендарный">Легендарный</option>
            <option value="Экзотический">Экзотический</option>
          </select>
        </div>
      </div>

      {/* Items List */}
      {group === 'weapons' ? (
        <div className="space-y-2.5">
          {filteredWeaponGroups.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--ink-muted)]">
              Оружие по выбранным фильтрам не найдено.
            </div>
          ) : (
            filteredWeaponGroups.map((wg, wgIdx) => {
              const activeMk = selectedMkByBase[wg.baseKey] ?? wg.variants[0].mk;
              const activeVariant =
                wg.variants.find((v) => v.mk === activeMk) ?? wg.variants[0];
              const w = activeVariant.weapon;
              const qty = cart[w.id] ?? 0;
              const anyInCart = wg.variants.reduce((s, v) => s + (cart[v.weapon.id] ?? 0), 0);
              const unitPrice = getItemBuyPrice(w);
              const rarityColor = getRarityColorVar(w.rarity);
              const slots = getItemSlots(w.id);
              const isExpanded = Boolean(expandedWeapons[wg.baseKey]);

              return (
                <div
                  key={wg.baseKey}
                  className={`rounded-2xl border p-3 transition-colors ${
                    anyInCart > 0
                      ? 'border-[var(--accent)] bg-[var(--surface-elevated)]'
                      : 'border-[var(--border)] bg-[var(--surface)]'
                  }`}
                >
                  {/* Compact main card body — tap info area to expand full stats */}
                  <div className="space-y-2.5">
                    <div className="flex items-start gap-3">
                      <button
                        type="button"
                        onClick={() => toggleWeaponExpand(wg.baseKey)}
                        className="shrink-0 focus:outline-none"
                        aria-label={`Показать характеристики ${wg.baseName}`}
                      >
                        <ItemIcon
                          id={w.id}
                          alt={w.nameRu}
                          size="lg"
                          rarity={w.rarity}
                          eager={wgIdx < 6}
                        />
                      </button>

                      <button
                        type="button"
                        onClick={() => toggleWeaponExpand(wg.baseKey)}
                        className="min-w-0 flex-1 text-left focus:outline-none"
                      >
                        {/* Row 1: Title + Chevron + Price */}
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="text-sm sm:text-base font-semibold text-[var(--ink)] leading-snug truncate">
                              {wg.baseName}
                            </span>
                            <ChevronDown
                              className={`w-4 h-4 text-[var(--ink-muted)] shrink-0 transition-transform ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </div>
                          <span className="font-mono-num text-sm font-bold text-[var(--ink)] whitespace-nowrap shrink-0">
                            {unitPrice > 0 ? formatUsd(unitPrice) : 'Только лут'}
                          </span>
                        </div>
                        {/* Row 2: Rarity + DPS + Slots (full width) */}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs mt-0.5">
                          <span className="font-semibold" style={{ color: rarityColor }}>
                            {w.rarity}
                          </span>
                          <span className="text-[var(--ink-muted)] font-mono-num whitespace-nowrap">
                            DPS {w.dps} · {slots}&nbsp;сл.
                          </span>
                        </div>
                        {/* Row 3: Tier-varying stats (full width so ADS never truncates on 360px) */}
                        <div className="text-[11px] font-mono-num text-[var(--ink-secondary)] mt-1 whitespace-nowrap">
                          Маг.&nbsp;{w.magazine} · {w.rangeM}&nbsp;м
                          {w.ads ? ` · ${w.ads}` : ''}
                        </div>
                      </button>
                    </div>

                    {/* Full-Width Bottom Row: [Mk1 | Mk2 | Mk3] + Add/Stepper (zero overflow at 360px) */}
                    <div className="flex items-center justify-between gap-2">
                      {wg.variants.length > 1 && (
                        <div className="inline-flex p-0.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] min-w-0">
                          {wg.variants.map((v) => {
                            const isCur = v.mk === activeVariant.mk;
                            const vQty = cart[v.weapon.id] ?? 0;
                            return (
                              <button
                                key={v.mk}
                                type="button"
                                onClick={() => {
                                  hapticTap('light');
                                  setSelectedMkByBase((prev) => ({
                                    ...prev,
                                    [wg.baseKey]: v.mk,
                                  }));
                                }}
                                className={`min-h-[34px] px-2 sm:px-2.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1 whitespace-nowrap ${
                                  isCur
                                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                                    : 'text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                                }`}
                              >
                                <span>{v.mk}</span>
                                {vQty > 0 && (
                                  <span className="font-mono-num text-[10px] opacity-80">
                                    ×{vQty}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="flex items-center gap-1 shrink-0 ml-auto">
                        {qty > 0 ? (
                          <>
                            <button
                              type="button"
                              aria-label={`Убрать ${w.nameRu}`}
                              onClick={() => setQty(w.id, -1)}
                              className="w-8 h-9 sm:w-9 sm:h-9 rounded-xl border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center text-[var(--ink)]"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <span className="w-6 text-center font-mono-num text-xs font-bold text-[var(--ink)]">
                              {qty}
                            </span>
                            <button
                              type="button"
                              aria-label={`Добавить ещё ${w.nameRu}`}
                              onClick={() => setQty(w.id, 1)}
                              className="w-8 h-9 sm:w-9 sm:h-9 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setQty(w.id, 1)}
                            className="min-h-[36px] px-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--ink)] inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Plus className="w-3.5 h-3.5" /> В закуп
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Expandable Detailed Stats + Research + Fence Range */}
                  {isExpanded && (
                    <div className="mt-3 pt-2.5 border-t border-[var(--border)] space-y-2.5">
                      <div className="grid grid-cols-5 gap-1.5 text-center">
                        <div>
                          <div className="text-[10px] text-[var(--ink-muted)]">Урон</div>
                          <div className="font-mono-num text-xs font-semibold text-[var(--ink)]">
                            {w.damage}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[var(--ink-muted)]">Темп</div>
                          <div className="font-mono-num text-xs font-semibold text-[var(--ink)]">
                            {w.rpm}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[var(--ink-muted)]">Маг.</div>
                          <div className="font-mono-num text-xs font-semibold text-[var(--ink)]">
                            {w.magazine}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[var(--ink-muted)]">Дист.</div>
                          <div className="font-mono-num text-xs font-semibold text-[var(--ink)] whitespace-nowrap">
                            {w.rangeM}&nbsp;м
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] text-[var(--ink-muted)]">Прицел</div>
                          <div className="font-mono-num text-xs font-semibold text-[var(--ink)] whitespace-nowrap">
                            {w.ads || '—'}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num text-[var(--ink-muted)] pt-1.5 border-t border-[var(--border)]/60">
                        <span>
                          Скупщик:{' '}
                          <strong className="text-[var(--ink-secondary)]">
                            {formatUsdRange(w.fenceMin, w.fenceMax)}
                          </strong>
                        </span>
                        {w.researchPrice !== undefined && w.researchPrice > 0 && (
                          <span className="whitespace-nowrap">
                            Изуч.: <strong className="text-[var(--ink-secondary)]">{formatUsd(w.researchPrice)}</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredGear.length === 0 ? (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-8 text-center text-sm text-[var(--ink-muted)]">
              Предметы по выбранным фильтрам не найдены.
            </div>
          ) : (
            filteredGear.map((item, itemIdx) => {
              const qty = cart[item.id] ?? 0;
              const unitPrice = getItemBuyPrice(item);
              const rarityColor = getRarityColorVar(item.rarity);
              const slots = getItemSlots(item.id);
              const isLootOnly = item.buyPrice === null;

              return (
                <div
                  key={item.id}
                  className={`rounded-2xl border p-3 flex items-center justify-between gap-2.5 transition-colors ${
                    qty > 0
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
                      eager={itemIdx < 6}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[var(--ink)] leading-snug">
                        {item.nameRu}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-xs mt-0.5">
                        <span className="font-semibold" style={{ color: rarityColor }}>
                          {item.rarity || 'Обычный'}
                        </span>
                        <span className="font-mono-num text-[var(--ink-muted)] whitespace-nowrap">
                          {slots}&nbsp;сл.
                        </span>
                        {isLootOnly && (
                          <span className="text-[var(--ink-muted)]">· Лут/бартер</span>
                        )}
                      </div>
                      {item.sourceNote && (
                        <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                          {item.sourceNote}
                        </div>
                      )}
                      <div className="mt-1 flex flex-wrap items-baseline gap-x-2.5 font-mono-num">
                        <span className="text-sm font-bold text-[var(--ink)] whitespace-nowrap">
                          {unitPrice > 0 ? formatUsd(unitPrice) : 'Только лут'}
                        </span>
                        {item.fenceMin !== null && item.fenceMax !== null && (
                          <span className="text-[11px] text-[var(--ink-muted)] whitespace-nowrap">
                            Скупщик: {formatUsdRange(item.fenceMin, item.fenceMax)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1 shrink-0 w-[92px]">
                    {qty > 0 ? (
                      <>
                        <button
                          type="button"
                          aria-label={`Убрать ${item.nameRu}`}
                          onClick={() => setQty(item.id, -1)}
                          className="w-8 h-9 rounded-xl border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center text-[var(--ink)]"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <span className="w-5 text-center font-mono-num text-xs font-bold text-[var(--ink)]">
                          {qty}
                        </span>
                        <button
                          type="button"
                          aria-label={`Добавить ${item.nameRu}`}
                          onClick={() => setQty(item.id, 1)}
                          className="w-8 h-9 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Добавить ${item.nameRu} в закуп`}
                        onClick={() => setQty(item.id, 1)}
                        className="w-full min-h-[36px] px-2 rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--ink)] inline-flex items-center justify-center gap-1 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5 shrink-0" />
                        <span>В закуп</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Floating Cart Bar — hidden while cart is empty so first screen stays open */}
      {cartSummary.totalCount > 0 && (
        <div
          className="fixed left-0 right-0 z-30 px-3 pt-3 pb-2.5 pointer-events-none"
          style={{
            bottom: 'calc(var(--tabbar-height) + max(0.5rem, env(safe-area-inset-bottom)) - 1px)',
            background:
              'linear-gradient(to bottom, transparent 0%, var(--bg) 38%, var(--bg) 100%)',
          }}
        >
          <div className="max-w-xl mx-auto pointer-events-auto">
            <div
              data-testid="loadout-floating-capsule"
              className="w-full rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3 shadow-2xl border"
              style={{
                backgroundColor: 'var(--accent)',
                color: 'var(--accent-ink)',
                borderColor: cartSummary.isOverloaded ? 'var(--danger)' : 'transparent',
              }}
            >
              {/* Left two-line stack: Count on top, clickable Bag pill below */}
              <div className="min-w-0 flex-1 flex flex-col items-start gap-1">
                <button
                  type="button"
                  onClick={() => {
                    hapticTap('medium');
                    setCartSheetOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 max-w-full text-left focus:outline-none"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  <span className="text-xs sm:text-sm font-bold leading-tight whitespace-nowrap">
                    Сборка · {cartSummary.totalCount}&nbsp;шт.
                  </span>
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    hapticTap('light');
                    setBagSheetOpen(true);
                  }}
                  className="min-h-[24px] px-2 py-0.5 rounded-lg text-[11px] font-mono-num font-semibold inline-flex items-center gap-1 max-w-full transition-opacity hover:opacity-90"
                  style={{
                    backgroundColor: cartSummary.isOverloaded
                      ? 'rgba(220, 38, 38, 0.28)'
                      : 'color-mix(in srgb, var(--accent-ink) 14%, transparent)',
                  }}
                  aria-label="Сменить сумку"
                >
                  {cartSummary.isOverloaded && <AlertTriangle className="w-3 h-3 shrink-0" />}
                  <span className="whitespace-nowrap">
                    {cartSummary.totalSlots}/{activeBag.slots}&nbsp;сл. ·{' '}
                    {formatBagShortName(activeBag)}
                  </span>
                  <ChevronDown className="w-3 h-3 shrink-0 opacity-80" />
                </button>
              </div>

              {/* Right: shrink-0 total price */}
              <button
                type="button"
                onClick={() => {
                  hapticTap('medium');
                  setCartSheetOpen(true);
                }}
                className="font-display text-lg sm:text-xl font-bold font-mono-num whitespace-nowrap shrink-0 text-right leading-none"
              >
                {formatUsd(cartSummary.totalBuy)}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Bag Tier Switcher BottomSheet */}
      <BottomSheet
        open={bagSheetOpen}
        onClose={() => setBagSheetOpen(false)}
        title="Выбор сумки"
        subtitle={`Сейчас в сборке занято ${cartSummary.totalSlots} сл.`}
      >
        <div className="space-y-2">
          {BAG_OPTIONS.map((bag) => {
            const active = bag.id === activeBag.id;
            const fits = cartSummary.totalSlots <= bag.slots;
            return (
              <button
                key={bag.id}
                type="button"
                onClick={() => {
                  hapticTap('medium');
                  setBagId(bag.id);
                  setBagSheetOpen(false);
                }}
                className={`w-full min-h-[58px] rounded-xl border p-3 flex items-center justify-between gap-3 text-left transition-colors ${
                  active
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                    : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <ItemIcon id={bag.iconId} alt={bag.nameRu} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--ink)]">{bag.nameRu}</div>
                    <div className="text-xs text-[var(--ink-muted)] mt-0.5">
                      {fits
                        ? `Свободно: ${bag.slots - cartSummary.totalSlots} сл.`
                        : `Перегруз на ${cartSummary.totalSlots - bag.slots} сл.`}
                    </div>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="font-mono-num text-sm font-bold text-[var(--ink)]">
                    {bag.slots}&nbsp;сл.
                  </div>
                  {active && (
                    <span className="text-[11px] font-semibold text-[var(--success)]">Выбрана</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </BottomSheet>

      {/* Full Cart BottomSheet */}
      <BottomSheet
        open={cartSheetOpen}
        onClose={() => setCartSheetOpen(false)}
        title={`Сборка (${cartSummary.totalCount} шт.)`}
        subtitle={`Скупщик вернёт: ${formatUsdRange(cartSummary.totalFenceMin, cartSummary.totalFenceMax)}`}
        headerRight={
          cartSummary.entries.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                hapticTap('medium');
                setCart({});
              }}
              className="min-h-[36px] px-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--danger)]"
            >
              Очистить
            </button>
          ) : null
        }
      >
        <div className="space-y-4">
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs text-[var(--ink-muted)]">Итого закуп</span>
              <span className="font-display text-3xl font-bold font-mono-num text-[var(--ink)] whitespace-nowrap">
                {formatUsd(cartSummary.totalBuy)}
              </span>
            </div>

            <div className="pt-2.5 border-t border-[var(--border)] space-y-2">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 text-[var(--ink-secondary)] font-medium">
                  <Backpack className="w-3.5 h-3.5" /> Вместимость рюкзака
                </span>
                <span
                  className="font-mono-num font-bold"
                  style={{ color: cartSummary.isOverloaded ? 'var(--danger)' : 'var(--ink)' }}
                >
                  {cartSummary.totalSlots} / {activeBag.slots}&nbsp;сл.
                </span>
              </div>

              <div className="h-2 w-full rounded-full bg-[var(--bg)] overflow-hidden">
                <div
                  className="h-full transition-all"
                  style={{
                    width: `${Math.min(100, (cartSummary.totalSlots / activeBag.slots) * 100)}%`,
                    backgroundColor: cartSummary.isOverloaded ? 'var(--danger)' : 'var(--accent)',
                  }}
                />
              </div>

              {cartSummary.isOverloaded && (
                <div
                  className="text-xs font-medium flex items-center gap-1.5"
                  style={{ color: 'var(--danger)' }}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  Перегруз на {cartSummary.totalSlots - activeBag.slots}&nbsp;сл. — возьмите сумку больше.
                </div>
              )}

              <div className="grid grid-cols-4 gap-1.5">
                {BAG_OPTIONS.map((bag) => {
                  const active = bag.id === activeBag.id;
                  return (
                    <button
                      key={bag.id}
                      type="button"
                      onClick={() => {
                        hapticTap('light');
                        setBagId(bag.id);
                      }}
                      className={`min-h-[38px] px-1.5 rounded-xl border text-[11px] font-semibold transition-colors ${
                        active
                          ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                          : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-secondary)]'
                      }`}
                    >
                      {bag.id === 'none' ? 'Карманы' : bag.nameRu.replace('Спортивная ', '')}
                      <div className="font-mono-num text-[10px] opacity-80">{bag.slots}&nbsp;сл.</div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {cartSummary.entries.length === 0 ? (
            <div className="py-8 text-center text-xs text-[var(--ink-muted)]">
              Сборка пуста. Добавьте оружие, патроны и снаряжение из списка.
            </div>
          ) : (
            <div className="space-y-2">
              {cartSummary.entries.map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 flex items-center justify-between gap-2.5"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <ItemIcon id={entry.id} alt={entry.nameRu} size="sm" rarity={entry.rarity} />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs sm:text-sm font-semibold text-[var(--ink)] leading-snug break-words">
                        {entry.nameRu}
                      </div>
                      <div className="text-[11px] font-mono-num text-[var(--ink-muted)] mt-0.5 whitespace-nowrap">
                        {formatUsd(entry.unitActive)} × {entry.qty} · {entry.slotsTotal}&nbsp;сл.
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label="Уменьшить количество"
                      onClick={() => setQty(entry.id, -1)}
                      className="w-9 h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center text-[var(--ink)]"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-6 text-center font-mono-num text-xs font-bold text-[var(--ink)]">
                      {entry.qty}
                    </span>
                    <button
                      type="button"
                      aria-label="Увеличить количество"
                      onClick={() => setQty(entry.id, 1)}
                      className="w-9 h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] flex items-center justify-center text-[var(--ink)]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {showSaveForm ? (
            <div className="flex gap-2">
              <input
                type="text"
                value={presetName}
                onChange={(e) => setPresetName(e.target.value)}
                placeholder="Название набора..."
                maxLength={32}
                className="flex-1 min-h-[46px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
              />
              <button
                type="button"
                onClick={handleSavePreset}
                className="min-h-[46px] px-4 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold whitespace-nowrap"
              >
                Сохранить
              </button>
              <button
                type="button"
                aria-label="Отменить"
                onClick={() => setShowSaveForm(false)}
                className="w-11 h-11 rounded-xl border border-[var(--border)] flex items-center justify-center text-[var(--ink-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={cartSummary.entries.length === 0}
                onClick={() => setShowSaveForm(true)}
                className="min-h-[48px] rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm font-semibold text-[var(--ink)] disabled:opacity-40 inline-flex items-center justify-center gap-2"
              >
                <BookmarkPlus className="w-4 h-4" /> Сохранить
              </button>
              <button
                type="button"
                disabled={cartSummary.entries.length === 0}
                onClick={handleCopyLoadout}
                className="min-h-[48px] rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-semibold disabled:opacity-40 inline-flex items-center justify-center gap-2"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4" /> Скопировано
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" /> Скопировать
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Save Current Loadout BottomSheet with Live 3D Preview */}
      <BottomSheet
        open={saveSheetOpen}
        onClose={() => setSaveSheetOpen(false)}
        title="Сохранить закуп"
        subtitle={`${cartSummary.totalCount} шт. · ${cartSummary.totalSlots}/${activeBag.slots} сл. · ${formatUsd(cartSummary.totalBuy)}`}
      >
        <div className="space-y-4">
          <Loadout3DShowcase
            items={cart}
            bagId={activeBag.id}
            compact
            title={presetName.trim() || `Мой закуп #${savedPresets.length + 1}`}
            subtitle={formatUsd(cartSummary.totalBuy)}
          />

          <div className="space-y-2">
            <label className="block text-xs font-semibold text-[var(--ink-secondary)]">
              Название закупа
            </label>
            <input
              type="text"
              value={presetName}
              onChange={(e) => setPresetName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSavePreset();
              }}
              placeholder={`Мой закуп #${savedPresets.length + 1}`}
              maxLength={32}
              className="w-full min-h-[46px] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <button
            type="button"
            disabled={cartSummary.totalCount === 0}
            onClick={handleSavePreset}
            className="w-full min-h-[48px] rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-semibold disabled:opacity-40 inline-flex items-center justify-center gap-2"
          >
            <BookmarkPlus className="w-4 h-4" />
            <span>Сохранить в мои закупы</span>
          </button>
        </div>
      </BottomSheet>

      {/* Saved Loadout 3D Showcase Inspection Sheet */}
      <BottomSheet
        open={Boolean(inspectPreset)}
        onClose={() => setInspectPreset(null)}
        title={inspectPreset?.name ?? 'Сохранённый закуп'}
        subtitle={
          inspectPreset
            ? `${Object.values(inspectPreset.items).reduce((a, b) => a + b, 0)} шт. · 3D-просмотр`
            : undefined
        }
        headerRight={
          inspectPreset ? (
            <button
              type="button"
              onClick={() => deletePreset(inspectPreset.id)}
              className="min-h-[36px] px-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--danger)]"
            >
              Удалить
            </button>
          ) : null
        }
      >
        {inspectPreset && (() => {
          const entries = Object.entries(inspectPreset.items)
            .filter(([, q]) => q > 0)
            .map(([id, qty]) => {
              const src = WEAPONS_BY_ID[id] ?? ITEMS_BY_ID[id];
              return src ? { id, qty, src, price: getItemBuyPrice(src) * qty } : null;
            })
            .filter((x): x is NonNullable<typeof x> => Boolean(x));
          const total = entries.reduce((s, e) => s + e.price, 0);
          const totalSlots = entries.reduce((s, e) => s + getItemSlots(e.id) * e.qty, 0);

          return (
            <div className="space-y-4">
              <Loadout3DShowcase
                items={inspectPreset.items}
                bagId={activeBag.id}
                title={inspectPreset.name}
                subtitle={`${formatUsd(total)} · ${totalSlots} сл.`}
              />

              <div className="space-y-2">
                {entries.map(({ id, qty, src, price }) => (
                  <div
                    key={id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      <ItemIcon id={id} alt={src.nameRu} size="sm" rarity={src.rarity} />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-semibold text-[var(--ink)] leading-snug break-words">
                          {src.nameRu}
                        </div>
                        <div className="text-[11px] font-mono-num text-[var(--ink-muted)] mt-0.5">
                          ×{qty} · {getItemSlots(id) * qty}&nbsp;сл.
                        </div>
                      </div>
                    </div>
                    <span className="font-mono-num text-xs font-bold text-[var(--ink)] whitespace-nowrap shrink-0">
                      {formatUsd(price)}
                    </span>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  applyPreset(inspectPreset.items);
                  setInspectPreset(null);
                }}
                className="w-full min-h-[48px] rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Загрузить в текущую сборку</span>
              </button>
            </div>
          );
        })()}
      </BottomSheet>
    </div>
  );
}
