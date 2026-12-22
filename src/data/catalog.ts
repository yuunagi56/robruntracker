import iconManifest from './icon-manifest.json';
import rawData from './robrun-data.json';
import type {
  AppMeta,
  BagSpec,
  BaseUpgradeItem,
  CatalogItem,
  DecoderOptimizeMode,
  MapSummary,
  RaidBuildingSpec,
  ThemeId,
  WeaponGroup,
  WeaponItem,
} from '../types';

export const APP_META: AppMeta = (rawData as unknown as { meta: AppMeta }).meta ?? {
  gameVersion: '0.7.0',
  verifiedDate: '13 дек 2026',
  source: 'ROB RUN Wiki',
};

export const WEAPONS: WeaponItem[] = rawData.weapons as WeaponItem[];

const EXTRA_SHOP_MEDS: CatalogItem[] = [
  {
    id: 'painkiller_2',
    nameRu: 'Обезболивающие (Эпик)',
    nameEn: 'Epic Painkillers',
    categoryRu: 'Медицина',
    rarity: 'Эпический',
    buyPrice: 1600,
    fenceMin: 640,
    fenceMax: 960,
    url: 'https://robrun.wiki/ru/items/painkiller_2',
    hasIcon: true,
    traderTier: 2,
    descriptionRu: 'Эпические обезболивающие. Восстанавливают 40 HP.',
    sourceNote: 'Восст. 40 HP · Поставки (Тир II)',
  },
  {
    id: 'injector_2',
    nameRu: 'Инъектор (Легендарный)',
    nameEn: 'Legendary Injector',
    categoryRu: 'Медицина',
    rarity: 'Легендарный',
    buyPrice: 6000,
    fenceMin: 2400,
    fenceMax: 3600,
    url: 'https://robrun.wiki/ru/items/injector_2',
    hasIcon: true,
    traderTier: 3,
    descriptionRu: 'Легендарный стимулятор-инъектор с мощным восстановлением здоровья.',
    sourceNote: 'Усиленный реген HP · Поставки (Тир III)',
  },
];

const RAW_ITEMS: CatalogItem[] = rawData.items as CatalogItem[];
const RAW_ITEM_IDS = new Set(RAW_ITEMS.map((i) => i.id));
export const ALL_ITEMS: CatalogItem[] = [
  ...RAW_ITEMS,
  ...EXTRA_SHOP_MEDS.filter((m) => !RAW_ITEM_IDS.has(m.id)),
];
export const MAP_SUMMARY: MapSummary = rawData.mapSummary as unknown as MapSummary;
export const BASE_UPGRADES: BaseUpgradeItem[] =
  ((rawData as unknown as { baseUpgrades?: BaseUpgradeItem[] }).baseUpgrades) ?? [];

export const ITEMS_BY_ID: Record<string, CatalogItem> = Object.fromEntries(
  ALL_ITEMS.map((item) => [item.id, item])
);

export const WEAPONS_BY_ID: Record<string, WeaponItem> = Object.fromEntries(
  WEAPONS.map((weapon) => [weapon.id, weapon])
);

// Group all 46 weapons by model family so each gun is 1 card with [Mk1 | Mk2 | Mk3] switcher
export const WEAPON_GROUPS: WeaponGroup[] = (() => {
  const map = new Map<string, WeaponGroup>();
  for (const w of WEAPONS) {
    const mkMatch = w.nameRu.match(/\s+(Mk\d+)$/i);
    const mk = mkMatch ? mkMatch[1].replace(/^mk/i, 'Mk') : 'База';
    const baseName = mkMatch ? w.nameRu.replace(/\s+Mk\d+$/i, '').trim() : w.nameRu;
    const baseKey = baseName.toLowerCase();

    let group = map.get(baseKey);
    if (!group) {
      group = {
        baseKey,
        baseName,
        rarity: w.rarity,
        variants: [],
        maxDps: w.dps,
        maxDamage: w.damage,
        minPrice: getItemBuyPrice(w),
      };
      map.set(baseKey, group);
    }
    group.variants.push({ mk, weapon: w });
    group.maxDps = Math.max(group.maxDps, w.dps);
    group.maxDamage = Math.max(group.maxDamage, w.damage);
    const p = getItemBuyPrice(w);
    if (p > 0 && (group.minPrice === 0 || p < group.minPrice)) {
      group.minPrice = p;
    }
  }
  for (const g of map.values()) {
    g.variants.sort((a, b) => a.mk.localeCompare(b.mk, 'en'));
  }
  return [...map.values()];
})();

// Strictly shop-buyable weapons for Loadout Builder (excludes loot-only guns/variants)
export const BUYABLE_WEAPONS: WeaponItem[] = WEAPONS.filter(
  (w) => w.buyPrice !== null && w.buyPrice > 0
);

export const BUYABLE_WEAPON_GROUPS: WeaponGroup[] = WEAPON_GROUPS.map((g) => {
  const buyableVariants = g.variants.filter(
    (v) => v.weapon.buyPrice !== null && v.weapon.buyPrice > 0
  );
  if (buyableVariants.length === 0) return null;
  const minPrice = Math.min(...buyableVariants.map((v) => v.weapon.buyPrice!));
  const maxDps = Math.max(...buyableVariants.map((v) => v.weapon.dps));
  const maxDamage = Math.max(...buyableVariants.map((v) => v.weapon.damage));
  return {
    ...g,
    variants: buyableVariants,
    minPrice,
    maxDps,
    maxDamage,
  };
}).filter((g): g is WeaponGroup => g !== null);

export const THEMES: {
  id: ThemeId;
  name: string;
  description: string;
  swatchBg: string;
  swatchAccent: string;
}[] = [
  { id: 'auto', name: 'Авто (Telegram)', description: 'По теме клиента', swatchBg: '#18181c', swatchAccent: '#e4e4e7' },
  { id: 'noir', name: 'Тёмная', description: 'Строгий ч/б', swatchBg: '#08080a', swatchAccent: '#ffffff' },
  { id: 'paper', name: 'Светлая', description: 'Дневной режим', swatchBg: '#f6f6f8', swatchAccent: '#09090b' },
];

export const BAG_OPTIONS: BagSpec[] = [
  { id: 'none', nameRu: 'Без сумки (карманы)', slots: 10, iconId: 'belt_1' },
  { id: 'backpack_2', nameRu: 'Спортивная сумка I', slots: 22, iconId: 'backpack_2' },
  { id: 'backpack_3', nameRu: 'Спортивная сумка II', slots: 34, iconId: 'backpack_3' },
  { id: 'backpack_4', nameRu: 'Спортивная сумка III', slots: 46, iconId: 'backpack_4' },
];

export const RAID_BUILDINGS: RaidBuildingSpec[] = [
  { id: 'home_1', iconId: 'home_1', nameRu: 'Трейлер', category: 'Жильё', baseDefense: 5, fuseSlots: 9, maxDefense: 50, buyPrice: 10000 },
  { id: 'home_2', iconId: 'home_2', nameRu: 'Небольшой дом', category: 'Жильё', baseDefense: 15, fuseSlots: 27, maxDefense: 150, buyPrice: 600000 },
  { id: 'home_3', iconId: 'home_3', nameRu: 'Особняк', category: 'Жильё', baseDefense: 30, fuseSlots: 42, maxDefense: 240, buyPrice: null },
  { id: 'storage_building_1', iconId: 'storage_building_1', nameRu: 'Склад', category: 'Постройки', baseDefense: 10, fuseSlots: 15, maxDefense: 85, buyPrice: 100000 },
  { id: 'car_garage_2', iconId: 'car_garage_2', nameRu: 'Большой автогараж', category: 'Постройки', baseDefense: 6, fuseSlots: 12, maxDefense: 66, buyPrice: 70000 },
  { id: 'car_garage_1', iconId: 'car_garage_1', nameRu: 'Автогараж', category: 'Постройки', baseDefense: 4, fuseSlots: 6, maxDefense: 34, buyPrice: 25000 },
  { id: 'workshop_building_1', iconId: 'workshop_building_1', nameRu: 'Мастерская', category: 'Постройки', baseDefense: 5, fuseSlots: 9, maxDefense: 50, buyPrice: 75000 },
  { id: 'narco_farm_1', iconId: 'narco_farm_1', nameRu: 'Плантация', category: 'Постройки', baseDefense: 5, fuseSlots: 9, maxDefense: 50, buyPrice: 100000 },
  { id: 'meth_lab_1', iconId: 'meth_lab_1', nameRu: 'Хим. лаборатория', category: 'Постройки', baseDefense: 3, fuseSlots: 6, maxDefense: 33, buyPrice: 110000 },
  { id: 'wall_2', iconId: 'wall_2', nameRu: 'Сетчатый забор', category: 'Заборы', baseDefense: 2, fuseSlots: 3, maxDefense: 17, buyPrice: 15000 },
  { id: 'wall_3', iconId: 'wall_3', nameRu: 'Металлический забор', category: 'Заборы', baseDefense: 5, fuseSlots: 6, maxDefense: 35, buyPrice: 50000 },
  { id: 'wall_4', iconId: 'wall_4', nameRu: 'Бетонный забор', category: 'Заборы', baseDefense: 10, fuseSlots: 9, maxDefense: 55, buyPrice: 500000 },
];

export const DECODER_TIERS = [
  {
    id: 'decoder_1',
    shortName: 'Декодер I',
    rarity: 'Необычный',
    points: 1,
    sourceNote: 'Лут в сейфах и шкафах',
    fenceMin: 1000,
    fenceMax: 1500,
    estCost: 1250,
  },
  {
    id: 'decoder_2',
    shortName: 'Декодер II',
    rarity: 'Эпический',
    points: 3,
    sourceNote: 'Бартер: 3× Д-I + 10 000 $',
    fenceMin: 5000,
    fenceMax: 7500,
    estCost: 13750,
  },
  {
    id: 'decoder_3',
    shortName: 'Декодер III',
    rarity: 'Легендарный',
    points: 5,
    sourceNote: 'Редкий лут',
    fenceMin: 40000,
    fenceMax: 60000,
    estCost: 50000,
  },
] as const;

export const FUSE_TIERS = [
  {
    id: 'defense_module_1',
    iconId: 'defense_module_1',
    nameRu: 'Предохранитель I',
    rarity: 'Необычный',
    points: 1,
    buyPrice: 20000,
    sourceNote: 'Ноутбук (Тир I)',
  },
  {
    id: 'defense_module_2',
    iconId: 'defense_module_2',
    nameRu: 'Предохранитель II',
    rarity: 'Эпический',
    points: 3,
    buyPrice: 100000,
    sourceNote: 'Ноутбук (Тир II)',
  },
  {
    id: 'defense_module_3',
    iconId: 'defense_module_3',
    nameRu: 'Предохранитель III',
    rarity: 'Легендарный',
    points: 5,
    buyPrice: 350000,
    sourceNote: 'Бартер: Пред. II + 250 000 $',
  },
] as const;

export const ALARM_SYSTEMS = [
  { id: 'location_alarm_1', nameRu: 'Охрана локации', rarity: 'Необычный', buyPrice: 30000, note: 'Оповещает всех на локации' },
  { id: 'personal_alarm_1', nameRu: 'Личная охрана', rarity: 'Эпический', buyPrice: 60000, note: 'Оповещает владельца' },
  { id: 'clan_alarm_1', nameRu: 'Клановая охрана', rarity: 'Легендарный', buyPrice: 200000, note: 'Оповещает весь клан' },
] as const;

export type LoadoutGroupKey = 'weapons' | 'ammo' | 'armor' | 'meds' | 'grenades' | 'breach' | 'defense';

// Strictly shop-buyable items for Loadout Builder (no loot-only / non-purchasable items)
export const LOADOUT_ITEM_IDS: Record<Exclude<LoadoutGroupKey, 'weapons'>, string[]> = {
  ammo: ['pistol_ammo_1', 'mp_ammo_1', 'shotgun_ammo_1', 'rifle_ammo_1'],
  armor: ['vest1_m1', 'vest2_m1', 'vest3_m1', 'vest4_m1', 'armor_plate_1'],
  meds: ['afak_1', 'painkiller_1', 'painkiller_2', 'injector_1', 'injector_2'],
  grenades: ['flash_grenade_1', 'frag_grenade_1'],
  breach: [
    'lockpick_1',
    'mini_drill_1',
    'storage_lockpick_1',
    'action_camera_1_cumulative',
    'tablet_1_cumulative',
  ],
  defense: [
    'defense_module_1',
    'defense_module_2',
    'location_alarm_1',
    'personal_alarm_1',
    'clan_alarm_1',
    'police_radio_1',
    'car_police_radio_1',
  ],
};

export const QUICK_LOADOUT_PRESETS: {
  id: string;
  name: string;
  note: string;
  items: Record<string, number>;
}[] = [
  {
    id: 'budget',
    name: 'Эконом-выход',
    note: 'KL-545 Mk1 + Лёгкий бронежилет + патроны',
    items: {
      kl545_m1: 1,
      rifle_ammo_1: 3,
      vest1_m1: 1,
      armor_plate_1: 2,
      afak_1: 2,
      painkiller_1: 2,
      lockpick_1: 3,
    },
  },
  {
    id: 'standard',
    name: 'Стандарт PvP',
    note: 'RC 5.56 Mk2 + Штурмовой броник + гранаты',
    items: {
      rc556_m2: 1,
      rifle_ammo_1: 4,
      vest3_m1: 1,
      armor_plate_1: 3,
      afak_1: 3,
      injector_1: 2,
      flash_grenade_1: 2,
      frag_grenade_1: 1,
      mini_drill_1: 1,
    },
  },
  {
    id: 'heavy_raid',
    name: 'Топ-рейд',
    note: 'SR Reaper Mk3 + Тяжёлый броник + взлом',
    items: {
      srreaper_m3: 1,
      rifle_ammo_1: 5,
      vest4_m1: 1,
      armor_plate_1: 4,
      afak_1: 4,
      injector_1: 3,
      frag_grenade_1: 2,
      storage_lockpick_1: 1,
      decoder_3: 6,
    },
  },
];

// Budget auto-builder presets
export function buildLoadoutForBudget(budget: number): Record<string, number> {
  if (budget < 30000) {
    return {
      dp9_m1: 1,
      pistol_ammo_1: 3,
      vest1_m1: 1,
      afak_1: 2,
      painkiller_1: 2,
      lockpick_1: 2,
    };
  }
  if (budget < 80000) {
    return {
      kl545_m1: 1,
      rifle_ammo_1: 3,
      vest1_m1: 1,
      armor_plate_1: 2,
      afak_1: 2,
      painkiller_1: 2,
      lockpick_1: 3,
    };
  }
  if (budget < 180000) {
    return {
      rc556_m1: 1,
      rifle_ammo_1: 4,
      vest2_m1: 1,
      armor_plate_1: 3,
      afak_1: 3,
      injector_1: 2,
      flash_grenade_1: 2,
      mini_drill_1: 1,
    };
  }
  return {
    apscalar_m3: 1,
    mp_ammo_1: 5,
    vest3_m1: 1,
    armor_plate_1: 4,
    afak_1: 3,
    injector_1: 3,
    frag_grenade_1: 2,
    mini_drill_1: 2,
  };
}

function getWeaponAmmoId(weaponId: string): string {
  const id = weaponId.toLowerCase();
  if (id.includes('dp9') || id.includes('lbr44') || id.includes('vulture') || id.includes('cb45')) {
    return 'pistol_ammo_1';
  }
  if (id.includes('harris') || id.includes('ordr') || id.includes('tag12')) {
    return 'shotgun_ammo_1';
  }
  if (id.includes('mc10') || id.includes('jp7') || id.includes('apscalar')) {
    return 'mp_ammo_1';
  }
  return 'rifle_ammo_1';
}

/**
 * Builds a balanced raid loadout within budget using ONLY items passing `isAllowed(itemId)`.
 * Guarantees zero locked items are ever added when the player enables "Только изученное мной".
 */
export function buildLoadoutForBudgetFiltered(
  budget: number,
  isAllowed?: (itemId: string) => boolean
): Record<string, number> {
  if (!isAllowed) {
    return buildLoadoutForBudget(budget);
  }

  const out: Record<string, number> = {};
  let remaining = Math.max(0, Math.round(budget));

  const tryAdd = (id: string, qty: number): boolean => {
    if (qty <= 0 || !isAllowed(id)) return false;
    const src = WEAPONS_BY_ID[id] ?? ITEMS_BY_ID[id];
    if (!src || src.buyPrice === null || src.buyPrice <= 0) return false;
    const cost = src.buyPrice * qty;
    if (cost > remaining) return false;
    out[id] = (out[id] ?? 0) + qty;
    remaining -= cost;
    return true;
  };

  // 1. Best affordable unlocked buyable weapon (up to ~65% of budget, fallback to cheapest unlocked)
  const unlockedWeapons = BUYABLE_WEAPONS.filter(
    (w) => w.buyPrice !== null && w.buyPrice > 0 && isAllowed(w.id)
  );
  if (unlockedWeapons.length > 0) {
    const weaponCap = Math.max(remaining * 0.65, Math.min(...unlockedWeapons.map((w) => w.buyPrice!)));
    const affordable = unlockedWeapons
      .filter((w) => (w.buyPrice ?? Infinity) <= weaponCap)
      .sort((a, b) => b.dps - a.dps || (b.buyPrice ?? 0) - (a.buyPrice ?? 0));
    const chosen =
      affordable[0] ??
      [...unlockedWeapons].sort((a, b) => (a.buyPrice ?? 0) - (b.buyPrice ?? 0))[0];
    if (chosen && tryAdd(chosen.id, 1)) {
      const ammoId = getWeaponAmmoId(chosen.id);
      if (!tryAdd(ammoId, 4)) {
        if (!tryAdd(ammoId, 3)) {
          tryAdd(ammoId, 2);
        }
      }
    }
  }

  // 2. Best affordable unlocked vest
  const vestOrder = ['vest4_m1', 'vest3_m1', 'vest2_m1', 'vest1_m1'];
  for (const vid of vestOrder) {
    const vest = ITEMS_BY_ID[vid];
    if (vest?.buyPrice && vest.buyPrice <= remaining * 0.55 && tryAdd(vid, 1)) {
      break;
    }
  }
  // If no vest fit 55%, try cheapest unlocked vest that fits remaining
  if (!vestOrder.some((v) => out[v])) {
    for (const vid of [...vestOrder].reverse()) {
      if (tryAdd(vid, 1)) break;
    }
  }

  // 3. Plates, meds, breach, and grenades from unlocked items
  tryAdd('armor_plate_1', remaining > 40000 ? 3 : 2) || tryAdd('armor_plate_1', 1);
  tryAdd('afak_1', remaining > 30000 ? 3 : 2) || tryAdd('afak_1', 1);
  tryAdd('injector_1', 2) || tryAdd('painkiller_1', 2) || tryAdd('painkiller_1', 1);
  tryAdd('frag_grenade_1', 1) || tryAdd('flash_grenade_1', 1);
  tryAdd('mini_drill_1', 1) || tryAdd('lockpick_1', 3) || tryAdd('lockpick_1', 1);

  return out;
}

export function formatUsd(value: number | null | undefined): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${Math.round(value).toLocaleString('ru-RU')}\u00A0$`;
}

export function formatUsdRange(min: number | null, max: number | null): string {
  if (min === null && max === null) return '—';
  if (min !== null && max !== null && min !== max) {
    return `${Math.round(min).toLocaleString('ru-RU')}\u00A0–\u00A0${Math.round(max).toLocaleString('ru-RU')}\u00A0$`;
  }
  return formatUsd(min ?? max);
}

export function pluralizeRu(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return many;
  if (last > 1 && last < 5) return few;
  if (last === 1) return one;
  return many;
}

export function getOptimalDecoders(defense: number): {
  d3: number;
  d2: number;
  d1: number;
  totalPieces: number;
  slots: number;
  estCost: number;
} {
  return getOptimalDecodersByMode(defense, 'slots');
}

export function getOptimalDecodersByMode(
  defense: number,
  mode: DecoderOptimizeMode
): {
  d3: number;
  d2: number;
  d1: number;
  totalPieces: number;
  slots: number;
  estCost: number;
} {
  const points = Math.max(0, Math.ceil(defense));
  if (points === 0) {
    return { d3: 0, d2: 0, d1: 0, totalPieces: 0, slots: 0, estCost: 0 };
  }

  if (mode === 'cheap') {
    // Dynamic programming for exact minimum $ cost to deal >= points damage
    const c1 = DECODER_TIERS[0].estCost;
    const c2 = DECODER_TIERS[1].estCost;
    const c3 = DECODER_TIERS[2].estCost;
    const limit = points + 5;
    const dp = new Array<{ cost: number; pieces: number; d1: number; d2: number; d3: number }>(
      limit + 1
    );
    dp[0] = { cost: 0, pieces: 0, d1: 0, d2: 0, d3: 0 };

    const isBetter = (
      a: { cost: number; pieces: number },
      b: { cost: number; pieces: number } | undefined
    ) => {
      if (!b) return true;
      if (a.cost !== b.cost) return a.cost < b.cost;
      return a.pieces < b.pieces;
    };

    for (let p = 0; p < points; p++) {
      const cur = dp[p];
      if (!cur) continue;
      const steps = [
        { add: 1, cost: c1, k: 'd1' as const },
        { add: 3, cost: c2, k: 'd2' as const },
        { add: 5, cost: c3, k: 'd3' as const },
      ];
      for (const s of steps) {
        const nxt = Math.min(limit, p + s.add);
        const cand = {
          cost: cur.cost + s.cost,
          pieces: cur.pieces + 1,
          d1: cur.d1 + (s.k === 'd1' ? 1 : 0),
          d2: cur.d2 + (s.k === 'd2' ? 1 : 0),
          d3: cur.d3 + (s.k === 'd3' ? 1 : 0),
        };
        if (isBetter(cand, dp[nxt])) {
          dp[nxt] = cand;
        }
      }
    }

    let best = dp[points];
    for (let p = points + 1; p <= limit; p++) {
      if (dp[p] && isBetter(dp[p], best)) {
        best = dp[p];
      }
    }
    return {
      d3: best.d3,
      d2: best.d2,
      d1: best.d1,
      totalPieces: best.pieces,
      slots: best.pieces,
      estCost: best.cost,
    };
  }

  // 'slots' mode: minimum number of pieces/slots (prioritize Decoder III)
  const d3 = Math.floor(points / 5);
  const rem = points % 5;
  let d2 = 0;
  let d1 = 0;
  if (rem === 4) {
    d2 = 1;
    d1 = 1;
  } else if (rem === 3) {
    d2 = 1;
  } else {
    d1 = rem;
  }
  const totalPieces = d3 + d2 + d1;
  const estCost =
    d3 * DECODER_TIERS[2].estCost +
    d2 * DECODER_TIERS[1].estCost +
    d1 * DECODER_TIERS[0].estCost;
  return { d3, d2, d1, totalPieces, slots: totalPieces, estCost };
}

export function formatDecodersCompact(d3: number, d2: number, d1: number): string {
  const parts: string[] = [];
  if (d3 > 0) parts.push(`${d3}× Д-III`);
  if (d2 > 0) parts.push(`${d2}× Д-II`);
  if (d1 > 0) parts.push(`${d1}× Д-I`);
  return parts.length > 0 ? parts.join(' + ') : '0 шт.';
}

export function getDecoderSpentCost(d1: number, d2: number, d3: number): number {
  return (
    d1 * DECODER_TIERS[0].estCost +
    d2 * DECODER_TIERS[1].estCost +
    d3 * DECODER_TIERS[2].estCost
  );
}

export function getItemBuyPrice(item: { buyPrice: number | null; fenceMin: number | null; fenceMax: number | null }): number {
  if (item.buyPrice !== null) return item.buyPrice;
  if (item.fenceMin !== null) return item.fenceMin;
  return 0;
}

export function getItemSlots(id: string): number {
  const w = WEAPONS_BY_ID[id];
  if (w?.slots) return w.slots;
  const item = ITEMS_BY_ID[id];
  if (item?.slots) return item.slots;
  return 1;
}

export function getRarityColorVar(rarity: string | undefined): string {
  switch (rarity) {
    case 'Экзотический':
      return 'var(--rarity-exotic)';
    case 'Легендарный':
      return 'var(--rarity-legendary)';
    case 'Эпический':
      return 'var(--rarity-epic)';
    case 'Необычный':
      return 'var(--rarity-uncommon)';
    default:
      return 'var(--rarity-common)';
  }
}

export function getRarityOrder(rarity: string): number {
  switch (rarity) {
    case 'Экзотический':
      return 5;
    case 'Легендарный':
      return 4;
    case 'Эпический':
      return 3;
    case 'Необычный':
      return 2;
    case 'Обычный':
      return 1;
    default:
      return 0;
  }
}

const ICON_ALIASES = (iconManifest as { aliases: Record<string, string>; available: string[] }).aliases;
const ICON_AVAILABLE = new Set((iconManifest as { aliases: Record<string, string>; available: string[] }).available);

export function getIconSrc(id: string): string | null {
  const canonical = ICON_ALIASES[id] ?? id;
  if (ICON_AVAILABLE.has(id) || ICON_AVAILABLE.has(canonical)) {
    const base = import.meta.env?.BASE_URL ?? '/';
    return `${base}icons-webp/${canonical}.webp`;
  }
  return null;
}

