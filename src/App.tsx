import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Crosshair,
  Download,
  ExternalLink,
  Gamepad2,
  GitBranch,
  HardDrive,
  Map as MapIcon,
  Settings,
  Shield,
  Tag,
} from 'lucide-react';
import { BottomSheet } from './components/BottomSheet';
import { CasinoOverlay } from './components/casino/CasinoOverlay';
import { FederalRaidTimer } from './components/FederalRaidTimer';
import { LoadoutBuilder } from './components/LoadoutBuilder';
import { MapModule } from './components/MapModule';
import { PricesCatalog } from './components/PricesCatalog';
import { RaidCounter } from './components/RaidCounter';
import { SupplyTree } from './components/SupplyTree';
import {
  APP_META,
  BAG_OPTIONS,
  ITEMS_BY_ID,
  THEMES,
  WEAPONS_BY_ID,
  formatUsd,
  getItemBuyPrice,
  getItemSlots,
  pluralizeRu,
} from './data/catalog';
import { SUPPLY_NODES_BY_ID, SUPPLY_NODE_IDS } from './data/supplyCatalog';
import { normalizeThemeId } from './data/themes';
import type {
  ActiveTab,
  ResolvedThemeId,
  SavedLoadoutPreset,
  ThemeId,
  WipeGoalState,
} from './types';
import { formatBagShortName } from './utils/raidMath';
import {
  decodeBackupCode,
  encodeBackupCode,
  loadProgressFromCloud,
  syncProgressToCloud,
} from './utils/storageSync';
import {
  copyToClipboard,
  hapticNotify,
  hapticSelect,
  hapticTap,
  initTelegramWebApp,
  resolveTheme,
  supportsTelegramCloudStorage,
  syncTelegramTheme,
} from './utils/telegram';

const STORAGE_THEME_KEY = 'robrun_theme_v2';
const STORAGE_CART_KEY = 'robrun_loadout_cart_v1';
const STORAGE_LOOT_KEY = 'robrun_loot_bag_v1';
const STORAGE_UNLOCKED_KEY = 'robrun_supply_unlocked_v1';
const STORAGE_WIPE_GOAL_KEY = 'robrun_wipe_goal_v1';
const STORAGE_BAG_KEY = 'robrun_loadout_bag_v1';
const STORAGE_PRESETS_KEY = 'robrun_loadout_presets_v1';

const NAV_ITEMS: { key: ActiveTab; label: string; icon: typeof Shield }[] = [
  { key: 'raid', label: 'Рейд', icon: Shield },
  { key: 'loadout', label: 'Закуп', icon: Crosshair },
  { key: 'supplies', label: 'Поставки', icon: GitBranch },
  { key: 'prices', label: 'Цены', icon: Tag },
  { key: 'map', label: 'Карта', icon: MapIcon },
];

function loadUnlockedSupplyIds(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_UNLOCKED_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(
        parsed.filter((id): id is string => typeof id === 'string' && Boolean(SUPPLY_NODES_BY_ID[id]))
      );
    }
    return new Set();
  } catch {
    return new Set();
  }
}

function loadWipeGoal(): WipeGoalState {
  try {
    const raw = localStorage.getItem(STORAGE_WIPE_GOAL_KEY);
    if (!raw) return { nodeIds: [], savedUsd: 0 };
    const parsed = JSON.parse(raw) as Partial<WipeGoalState>;
    const nodeIds = Array.isArray(parsed.nodeIds)
      ? parsed.nodeIds
          .filter((id): id is string => typeof id === 'string' && Boolean(SUPPLY_NODES_BY_ID[id]))
          .slice(0, 3)
      : [];
    const savedUsd =
      typeof parsed.savedUsd === 'number' && Number.isFinite(parsed.savedUsd) && parsed.savedUsd >= 0
        ? Math.round(parsed.savedUsd)
        : 0;
    return { nodeIds, savedUsd };
  } catch {
    return { nodeIds: [], savedUsd: 0 };
  }
}

function loadBagId(): string {
  try {
    const saved = localStorage.getItem(STORAGE_BAG_KEY);
    if (saved && BAG_OPTIONS.some((b) => b.id === saved)) return saved;
  } catch {
    // ignore
  }
  return 'backpack_3';
}

function loadSavedPresets(): SavedLoadoutPreset[] {
  try {
    const raw = localStorage.getItem(STORAGE_PRESETS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedLoadoutPreset[]) : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('raid');
  const [theme, setTheme] = useState<ThemeId>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved) return normalizeThemeId(saved, 'auto');
    } catch {
      // ignore
    }
    return 'auto';
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [casinoOpen, setCasinoOpen] = useState(false);
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedThemeId>(() => resolveTheme(theme));

  // Shared cross-tab state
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

  // Lifted progress state (synced to localStorage + Telegram CloudStorage + Backup codes)
  const [unlockedSupplyIds, setUnlockedSupplyIds] = useState<Set<string>>(() =>
    loadUnlockedSupplyIds()
  );
  const [wipeGoal, setWipeGoal] = useState<WipeGoalState>(() => loadWipeGoal());
  const [bagId, setBagId] = useState<string>(() => loadBagId());
  const [savedPresets, setSavedPresets] = useState<SavedLoadoutPreset[]>(() =>
    loadSavedPresets()
  );

  // Settings backup UI state
  const [backupCopied, setBackupCopied] = useState(false);
  const [restoreInput, setRestoreInput] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const cloudHydratedRef = useRef(false);
  const hasCloudStorage = supportsTelegramCloudStorage();

  // Cross-tab toast feedback
  const [toast, setToast] = useState<{ text: string; actionTab?: ActiveTab } | null>(null);

  useEffect(() => {
    initTelegramWebApp(theme);
  }, []);

  // Hydrate from Telegram.WebApp.CloudStorage once on launch if available
  useEffect(() => {
    let cancelled = false;
    loadProgressFromCloud(SUPPLY_NODE_IDS)
      .then((cloud) => {
        if (cancelled) return;
        if (cloud) {
          if (cloud.unlockedIds && cloud.unlockedIds.length > 0) {
            setUnlockedSupplyIds(new Set(cloud.unlockedIds));
          }
          if (cloud.wipeGoal && (cloud.wipeGoal.nodeIds.length > 0 || cloud.wipeGoal.savedUsd > 0)) {
            setWipeGoal(cloud.wipeGoal);
          }
          if (cloud.savedPresets && cloud.savedPresets.length > 0) {
            setSavedPresets(cloud.savedPresets);
          }
          if (cloud.theme) {
            setTheme(normalizeThemeId(cloud.theme, 'auto'));
          }
          if (cloud.bagId && BAG_OPTIONS.some((b) => b.id === cloud.bagId)) {
            setBagId(cloud.bagId);
          }
        }
      })
      .finally(() => {
        cloudHydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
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

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_UNLOCKED_KEY, JSON.stringify([...unlockedSupplyIds]));
    } catch {
      // ignore
    }
  }, [unlockedSupplyIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_WIPE_GOAL_KEY, JSON.stringify(wipeGoal));
    } catch {
      // ignore
    }
  }, [wipeGoal]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_BAG_KEY, bagId);
    } catch {
      // ignore
    }
  }, [bagId]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PRESETS_KEY, JSON.stringify(savedPresets));
    } catch {
      // ignore
    }
  }, [savedPresets]);

  // Debounced Telegram CloudStorage sync whenever progress slices change
  useEffect(() => {
    if (!hasCloudStorage || !cloudHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      void syncProgressToCloud(
        {
          unlockedIds: [...unlockedSupplyIds],
          wipeGoal,
          savedPresets,
          theme,
          bagId,
        },
        SUPPLY_NODE_IDS
      );
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    hasCloudStorage,
    unlockedSupplyIds,
    wipeGoal,
    savedPresets,
    theme,
    bagId,
  ]);

  const activeBag = useMemo(
    () => BAG_OPTIONS.find((b) => b.id === bagId) ?? BAG_OPTIONS[2],
    [bagId]
  );

  const loadoutTotals = useMemo(() => {
    let count = 0;
    let cost = 0;
    let slots = 0;
    for (const [id, qty] of Object.entries(loadoutCart)) {
      if (qty <= 0) continue;
      const src = WEAPONS_BY_ID[id] ?? ITEMS_BY_ID[id];
      if (!src) continue;
      count += qty;
      cost += getItemBuyPrice(src) * qty;
      slots += getItemSlots(id) * qty;
    }
    return { count, cost, slots };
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
      setToast({ text: `В закуп: ${label}`, actionTab: 'loadout' });
    },
    []
  );

  const handleBankProfitToGoal = useCallback((amount: number) => {
    if (amount <= 0) return;
    setWipeGoal((prev) => ({
      ...prev,
      savedUsd: Math.min(999_999_999, prev.savedUsd + Math.round(amount)),
    }));
    setToast({
      text: `В копилку цели: +${formatUsd(Math.round(amount))}`,
      actionTab: 'supplies',
    });
  }, []);

  const handleCopyBackupCode = async () => {
    const code = encodeBackupCode(
      {
        unlockedIds: [...unlockedSupplyIds],
        wipeGoal,
        savedPresets,
        theme,
        bagId,
      },
      SUPPLY_NODE_IDS
    );
    const ok = await copyToClipboard(code);
    if (ok) {
      hapticNotify('success');
      setBackupCopied(true);
      window.setTimeout(() => setBackupCopied(false), 2000);
    }
  };

  const handleRestoreBackup = () => {
    const result = decodeBackupCode(restoreInput, SUPPLY_NODE_IDS);
    if (!result.ok) {
      hapticNotify('error');
      setRestoreError(result.error);
      return;
    }
    hapticNotify('success');
    setRestoreError(null);
    setUnlockedSupplyIds(new Set(result.data.unlockedIds));
    setWipeGoal(result.data.wipeGoal);
    setSavedPresets(result.data.savedPresets);
    // Legacy custom barters field (`b`) in old RR1 codes is safely ignored.
    if (result.data.theme) {
      setTheme(normalizeThemeId(result.data.theme, 'auto'));
    }
    if (result.data.bagId && BAG_OPTIONS.some((b) => b.id === result.data.bagId)) {
      setBagId(result.data.bagId);
    }
    setRestoreInput('');
    setSettingsOpen(false);
    setToast({
      text: `Восстановлено: ${result.stats.unlockedCount} ${pluralizeRu(
        result.stats.unlockedCount,
        'узел',
        'узла',
        'узлов'
      )}, ${result.stats.presetsCount} ${pluralizeRu(
        result.stats.presetsCount,
        'сборка',
        'сборки',
        'сборок'
      )}`,
    });
  };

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
    hapticSelect();
    setTheme(nextTheme);
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)] flex flex-col">
      {/* Compact Single-Row Sticky Header (~50px): Brand + Live Timer Badge + Mini-Games + Settings */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--tabbar-bg)] backdrop-blur-md pt-safe">
        <div className="max-w-xl mx-auto px-2.5 sm:px-3.5 h-[50px] flex items-center justify-between gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => handleSelectTab('raid')}
            className="font-display text-[17px] sm:text-lg font-bold tracking-wider text-[var(--ink)] whitespace-nowrap shrink-0"
          >
            ROB RUN
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
            <FederalRaidTimer variant="header" onOpenSettings={() => setSettingsOpen(true)} />

            <button
              type="button"
              data-testid="open-minigames-btn"
              onClick={() => {
                hapticTap('light');
                setCasinoOpen(true);
              }}
              aria-label="Мини-игры"
              title="Мини-игры"
              className="h-9 px-2 sm:px-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] inline-flex items-center justify-center gap-1 text-[11px] sm:text-xs font-semibold text-[var(--ink)] whitespace-nowrap shrink-0 transition-colors"
            >
              <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
              <span>Игры</span>
            </button>

            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                setRestoreError(null);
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
          <LoadoutBuilder
            cart={loadoutCart}
            setCart={setLoadoutCart}
            bagId={bagId}
            setBagId={setBagId}
            savedPresets={savedPresets}
            setSavedPresets={setSavedPresets}
            unlockedSupplyIds={unlockedSupplyIds}
          />
        )}
        {activeTab === 'supplies' && (
          <SupplyTree
            theme={resolvedTheme}
            unlockedIds={unlockedSupplyIds}
            setUnlockedIds={setUnlockedSupplyIds}
            wipeGoal={wipeGoal}
            setWipeGoal={setWipeGoal}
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
            loadoutSlots={loadoutTotals.slots}
            bagSlots={activeBag.slots}
            bagNameShort={formatBagShortName(activeBag)}
            raidBurnedCost={raidBurnedCost}
            hasWipeGoal={wipeGoal.nodeIds.length > 0}
            onBankProfitToGoal={handleBankProfitToGoal}
          />
        )}
        {activeTab === 'map' && <MapModule onAddToLoadout={handleAddToLoadout} />}
      </main>

      {/* Cross-tab Toast Notification (2-line wrap so Mk1/Mk2/Mk3 never clips at 360px) */}
      {toast && (
        <div
          data-testid="app-toast"
          className="fixed top-[58px] left-0 right-0 z-50 px-3 pointer-events-none"
        >
          <div className="max-w-xl mx-auto pointer-events-auto rounded-2xl border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2.5 shadow-2xl flex items-center justify-between gap-2.5">
            <div className="flex items-start gap-2 min-w-0 flex-1 text-xs font-medium text-[var(--ink)]">
              <Check className="w-4 h-4 text-[var(--success)] shrink-0 mt-0.5" />
              <span className="leading-snug break-words line-clamp-2">{toast.text}</span>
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

      {/* Fixed Bottom Tab Bar */}
      <nav
        aria-label="Основная навигация"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-[var(--border)] bg-[var(--tabbar-bg)] backdrop-blur-md pb-safe"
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
                data-testid={`nav-tab-${item.key}`}
                data-active={active ? 'true' : 'false'}
                aria-current={active ? 'page' : undefined}
                onClick={() => handleSelectTab(item.key)}
                className={`relative my-1.5 min-h-[48px] px-0.5 rounded-2xl flex flex-col items-center justify-center gap-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)] ${
                  active
                    ? 'bg-[var(--accent-soft)] text-[var(--ink)]'
                    : 'bg-transparent text-[var(--ink-muted)] hover:text-[var(--ink)]'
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

      {/* Settings BottomSheet: Themes + Federal Raid + Progress Backup/Cloud + Wiki */}
      <BottomSheet
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title="Настройки трекера"
        subtitle={`База ROB RUN · v${APP_META.gameVersion} · проверено ${APP_META.verifiedDate}`}
      >
        <div className="space-y-4">
          {/* Compact 3×3 Theme Selector (9 themes: Auto + 8 dark/light palettes) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--ink)]">Тема оформления</span>
              <span className="text-[11px] text-[var(--ink-muted)] truncate">
                {theme === 'auto'
                  ? `Авто → ${THEMES.find((t) => t.id === resolvedTheme)?.name ?? 'Тёмная'}`
                  : THEMES.find((t) => t.id === theme)?.description}
              </span>
            </div>
            <div
              data-testid="theme-selector-grid"
              className="grid grid-cols-3 gap-1.5"
            >
              {THEMES.map((t) => {
                const active = t.id === theme;
                return (
                  <button
                    key={t.id}
                    type="button"
                    data-testid={`theme-option-${t.id}`}
                    aria-pressed={active}
                    onClick={() => handleSelectTheme(t.id)}
                    className={`relative min-h-[44px] px-2 py-2 rounded-xl border flex items-center gap-1.5 text-left ${
                      active
                        ? 'border-[var(--accent)] ring-1 ring-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]'
                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className="w-5 h-5 rounded-full shrink-0 border border-[var(--border-strong)]"
                      style={{
                        background: `linear-gradient(135deg, ${t.bgHex} 50%, ${t.accentHex} 50%)`,
                      }}
                    />
                    <span className="text-[11px] font-semibold leading-none whitespace-nowrap">
                      {t.name}
                    </span>
                    {active && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center shadow-sm"
                      >
                        <Check className="w-2.5 h-2.5 stroke-[3]" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Federal Raid Wipe Countdown Config */}
          <FederalRaidTimer variant="full" />

          {/* Progress Sync & Backup («Перенос прогресса») */}
          <section
            data-testid="settings-backup-section"
            className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-[var(--ink)]">Перенос прогресса</div>
                <div className="text-[11px] text-[var(--ink-muted)] mt-0.5">
                  Изучено: {unlockedSupplyIds.size} · Цели: {wipeGoal.nodeIds.length} · Сборки:{' '}
                  {savedPresets.length}
                </div>
              </div>
              <span className="px-2 py-1 rounded-lg border border-[var(--border)] bg-[var(--bg)] text-[10px] font-medium text-[var(--ink-secondary)] inline-flex items-center gap-1 whitespace-nowrap shrink-0">
                {hasCloudStorage ? (
                  <>
                    <Cloud className="w-3 h-3 text-[var(--success)]" /> Telegram Cloud
                  </>
                ) : (
                  <>
                    <HardDrive className="w-3 h-3 text-[var(--ink-muted)]" /> Локально
                  </>
                )}
              </span>
            </div>

            <button
              type="button"
              data-testid="copy-backup-code-btn"
              onClick={handleCopyBackupCode}
              className="w-full min-h-[42px] px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              {backupCopied ? (
                <>
                  <Check className="w-4 h-4" /> Код бэкапа скопирован ✓
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" /> Скопировать код бэкапа
                </>
              )}
            </button>

            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  data-testid="restore-backup-input"
                  value={restoreInput}
                  onChange={(e) => {
                    setRestoreInput(e.target.value);
                    if (restoreError) setRestoreError(null);
                  }}
                  placeholder="Вставьте код RR1-..."
                  aria-label="Код бэкапа прогресса"
                  className="flex-1 min-w-0 h-10 px-2.5 rounded-xl border border-[var(--border)] bg-[var(--bg)] font-mono-num text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
                />
                <button
                  type="button"
                  data-testid="restore-backup-btn"
                  onClick={handleRestoreBackup}
                  className="h-10 px-3 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] hover:border-[var(--accent)] text-xs font-semibold text-[var(--ink)] inline-flex items-center gap-1.5 shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  Восстановить
                </button>
              </div>
              {restoreError && (
                <p
                  data-testid="restore-backup-error"
                  className="text-[11px] text-[var(--danger)] leading-snug"
                >
                  {restoreError}
                </p>
              )}
            </div>
          </section>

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

      {/* Full-Screen Casino Mini-Games Overlay */}
      {casinoOpen && <CasinoOverlay onClose={() => setCasinoOpen(false)} />}
    </div>
  );
}
