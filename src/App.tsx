import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Crosshair,
  ExternalLink,
  GitBranch,
  Map as MapIcon,
  Settings,
  Shield,
  Tag,
} from 'lucide-react';
import { BottomSheet } from './components/BottomSheet';
import { FederalRaidTimer } from './components/FederalRaidTimer';
import { LoadoutBuilder } from './components/LoadoutBuilder';
import { MapModule } from './components/MapModule';
import { PricesCatalog } from './components/PricesCatalog';
import { RaidCounter } from './components/RaidCounter';
import { SupplyTree } from './components/SupplyTree';
import {
  APP_META,
  ITEMS_BY_ID,
  THEMES,
  WEAPONS_BY_ID,
  getItemBuyPrice,
} from './data/catalog';
import type { ActiveTab, ResolvedThemeId, ThemeId } from './types';
import {
  hapticNotify,
  hapticTap,
  initTelegramWebApp,
  resolveTheme,
  syncTelegramTheme,
} from './utils/telegram';

const STORAGE_THEME_KEY = 'robrun_theme_v2';
const STORAGE_CART_KEY = 'robrun_loadout_cart_v1';
const STORAGE_LOOT_KEY = 'robrun_loot_bag_v1';

const NAV_ITEMS: { key: ActiveTab; label: string; icon: typeof Shield }[] = [
  { key: 'raid', label: 'Рейд', icon: Shield },
  { key: 'loadout', label: 'Закуп', icon: Crosshair },
  { key: 'supplies', label: 'Поставки', icon: GitBranch },
  { key: 'prices', label: 'Цены', icon: Tag },
  { key: 'map', label: 'Карта', icon: MapIcon },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('raid');
  const [theme, setTheme] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY) as ThemeId | null;
      if (saved && THEMES.some((t) => t.id === saved)) return saved;
    } catch {
      // ignore
    }
    return 'auto';
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedThemeId>(() => resolveTheme(theme));

  // Shared cross-tab state: Loadout Cart + Raid Loot Bag + Burned Decoders Cost
  const [loadoutCart, setLoadoutCart] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_CART_KEY);
      if (saved) return JSON.parse(saved) as Record<string, number>;
    } catch {
      // ignore
    }
    return {};
  });

  const [lootBag, setLootBag] = useState<Record<string, number>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_LOOT_KEY);
      if (saved) return JSON.parse(saved) as Record<string, number>;
    } catch {
      // ignore
    }
    return {};
  });

  const [raidBurnedCost, setRaidBurnedCost] = useState<number>(0);

  // Cross-tab toast feedback
  const [toast, setToast] = useState<{ text: string; actionTab?: ActiveTab } | null>(null);

  useEffect(() => {
    initTelegramWebApp(theme);
  }, []);

  useEffect(() => {
    const applyResolved = () => {
      const resolved = resolveTheme(theme);
      setResolvedTheme(resolved);
      document.documentElement.setAttribute('data-theme', resolved);
      syncTelegramTheme(theme);
    };
    applyResolved();
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // ignore
    }

    if (theme !== 'auto') return;
    const mq = window.matchMedia?.('(prefers-color-scheme: light)');
    mq?.addEventListener?.('change', applyResolved);
    window.Telegram?.WebApp?.onEvent?.('themeChanged', applyResolved);
    return () => {
      mq?.removeEventListener?.('change', applyResolved);
      window.Telegram?.WebApp?.offEvent?.('themeChanged', applyResolved);
    };
  }, [theme]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CART_KEY, JSON.stringify(loadoutCart));
    } catch {
      // ignore
    }
  }, [loadoutCart]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LOOT_KEY, JSON.stringify(lootBag));
    } catch {
      // ignore
    }
  }, [lootBag]);

  const loadoutTotals = useMemo(() => {
    let count = 0;
    let cost = 0;
    for (const [id, qty] of Object.entries(loadoutCart)) {
      if (qty <= 0) continue;
      const src = WEAPONS_BY_ID[id] ?? ITEMS_BY_ID[id];
      if (!src) continue;
      count += qty;
      cost += getItemBuyPrice(src) * qty;
    }
    return { count, cost };
  }, [loadoutCart]);

  const lootCount = useMemo(
    () => Object.values(lootBag).reduce((a, b) => a + b, 0),
    [lootBag]
  );

  const handleAddToLoadout = useCallback(
    (items: Record<string, number>, label: string) => {
      hapticNotify('success');
      setLoadoutCart((prev) => {
        const next = { ...prev };
        for (const [id, qty] of Object.entries(items)) {
          if (qty <= 0) continue;
          next[id] = Math.min(99, (next[id] ?? 0) + qty);
        }
        return next;
      });
      setToast({ text: `Добавлено в закуп: ${label}`, actionTab: 'loadout' });
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  const handleSelectTab = (tab: ActiveTab) => {
    hapticTap('light');
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleSelectTheme = (nextTheme: ThemeId) => {
    hapticTap('medium');
    setTheme(nextTheme);
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col">
      {/* Compact Single-Row Sticky Header (~50px): Brand + Live Timer Badge + Settings */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-md pt-safe">
        <div className="max-w-xl mx-auto px-3.5 h-[50px] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => handleSelectTab('raid')}
            className="font-display text-lg font-bold tracking-wider text-[var(--ink)] whitespace-nowrap shrink-0"
          >
            ROB RUN
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <FederalRaidTimer variant="header" onOpenSettings={() => setSettingsOpen(true)} />

            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                setSettingsOpen(true);
              }}
              aria-label="Настройки темы и таймера"
              className="w-9 h-9 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] flex items-center justify-center text-[var(--ink)] shrink-0 transition-colors"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Mobile-First Single-Column App Shell */}
      <main className="flex-1 w-full max-w-xl mx-auto px-3.5 pt-3.5 pb-tabbar-safe">
        {activeTab === 'raid' && (
          <RaidCounter
            onAddToLoadout={handleAddToLoadout}
            onBurnedCostChange={setRaidBurnedCost}
          />
        )}
        {activeTab === 'loadout' && (
          <LoadoutBuilder cart={loadoutCart} setCart={setLoadoutCart} />
        )}
        {activeTab === 'supplies' && (
          <SupplyTree
            theme={resolvedTheme}
            onAddToLoadout={(itemId, qty = 1) => {
              const src = WEAPONS_BY_ID[itemId] ?? ITEMS_BY_ID[itemId];
              handleAddToLoadout({ [itemId]: qty }, src?.nameRu ?? itemId);
            }}
          />
        )}
        {activeTab === 'prices' && (
          <PricesCatalog
            lootBag={lootBag}
            setLootBag={setLootBag}
            loadoutCost={loadoutTotals.cost}
            raidBurnedCost={raidBurnedCost}
          />
        )}
        {activeTab === 'map' && <MapModule onAddToLoadout={handleAddToLoadout} />}
      </main>

      {/* Cross-tab Toast Notification */}
      {toast && (
        <div className="fixed top-[58px] left-0 right-0 z-50 px-3 pointer-events-none">
          <div className="max-w-xl mx-auto pointer-events-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2.5 shadow-2xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0 text-xs font-medium text-[var(--ink)]">
              <Check className="w-4 h-4 text-[var(--success)] shrink-0" />
              <span className="truncate">{toast.text}</span>
            </div>
            {toast.actionTab && (
              <button
                type="button"
                onClick={() => {
                  handleSelectTab(toast.actionTab!);
                  setToast(null);
                }}
                className="min-h-[32px] px-2.5 rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold whitespace-nowrap shrink-0"
              >
                Открыть →
              </button>
            )}
          </div>
        </div>
      )}

      {/* Fixed Bottom Tab Bar — soft rounded pill active indicator, no harsh rectangular outline */}
      <nav
        aria-label="Основная навигация"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border)] bg-[var(--bg)]/95 backdrop-blur-md pb-safe"
      >
        <div className="max-w-xl mx-auto grid grid-cols-5 h-16 items-center gap-0.5 px-1.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            const badge =
              item.key === 'loadout' && loadoutTotals.count > 0
                ? loadoutTotals.count
                : item.key === 'prices' && lootCount > 0
                ? lootCount
                : null;

            return (
              <button
                key={item.key}
                type="button"
                onClick={() => handleSelectTab(item.key)}
                className={`relative my-1.5 min-h-[48px] px-0.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)] ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--ink)]'
                    : 'text-[var(--ink-muted)] hover:text-[var(--ink)]'
                }`}
              >
                <div className="relative">
                  <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.2 : 1.75} />
                  {badge !== null && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[15px] h-3.5 px-1 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] font-mono-num text-[9px] font-bold flex items-center justify-center leading-none">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Settings BottomSheet: 3 clean themes + Federal Raid config + Wiki attribution */}
      <BottomSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Настройки трекера"
        subtitle={`База ROB RUN · v${APP_META.gameVersion} · проверено ${APP_META.verifiedDate}`}
      >
        <div className="space-y-4">
          {/* 3-option Theme Selector */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-[var(--ink)]">Тема оформления</div>
            <div className="grid grid-cols-3 gap-2">
              {THEMES.map((t) => {
                const active = t.id === theme;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => handleSelectTheme(t.id)}
                    className={`min-h-[60px] p-2.5 rounded-xl border flex flex-col items-start justify-between gap-1 text-left transition-colors ${
                      active
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span className="text-xs font-semibold leading-tight">{t.name}</span>
                    <span
                      className={`text-[10px] leading-tight ${
                        active ? 'opacity-80' : 'text-[var(--ink-muted)]'
                      }`}
                    >
                      {t.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Federal Raid Wipe Countdown Config */}
          <FederalRaidTimer variant="full" />

          {/* Single clean source attribution */}
          <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--ink)]">Источник данных</div>
              <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                {APP_META.source} · Патч {APP_META.gameVersion} ({APP_META.verifiedDate})
              </div>
            </div>
            <a
              href="https://robrunwiki.com/"
              target="_blank"
              rel="noreferrer"
              className="min-h-[38px] px-3 rounded-xl border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--ink)] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              Wiki <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
