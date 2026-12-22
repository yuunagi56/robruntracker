export type ResolvedThemeId =
  | 'dark'
  | 'light'
  | 'crimson'
  | 'emerald'
  | 'amber'
  | 'violet'
  | 'arctic'
  | 'sand';

export type ThemeId = 'auto' | ResolvedThemeId;

export type ActiveTab = 'raid' | 'loadout' | 'supplies' | 'prices' | 'map';

export type DecoderOptimizeMode = 'cheap' | 'slots';

export interface AppMeta {
  gameVersion: string;
  verifiedDate: string;
  source: string;
}

export interface WeaponItem {
  id: string;
  nameRu: string;
  nameEn: string;
  rarity: string;
  damage: number;
  headshotDamage: number;
  rpm: number;
  magazine: number;
  rangeM: number;
  dps: number;
  buyPrice: number | null;
  fenceMin: number | null;
  fenceMax: number | null;
  url: string;
  hasIcon: boolean;
  reload?: string;
  ads?: string;
  equip?: string;
  fireMode?: string;
  researchPrice?: number;
  traderTier?: number | null;
  descriptionRu?: string;
  slots?: number;
}

export interface WeaponGroup {
  baseKey: string;
  baseName: string;
  rarity: string;
  variants: {
    mk: string;
    weapon: WeaponItem;
  }[];
  maxDps: number;
  maxDamage: number;
  minPrice: number;
}

export interface CatalogItem {
  id: string;
  nameRu: string;
  nameEn: string;
  categoryRu: string;
  rarity: string;
  fenceMin: number | null;
  fenceMax: number | null;
  buyPrice: number | null;
  url: string;
  hasIcon: boolean;
  researchPrice?: number;
  traderTier?: number | null;
  descriptionRu?: string;
  sourceNote?: string;
  slots?: number;
}

export interface BaseUpgradeItem {
  id: string;
  nameRu: string;
  researchPrice: number;
  buyPrice: number;
  traderTier: number;
  rarity: string;
  branch: string;
  descriptionRu: string;
  requires: string[];
}

export interface MapBuildingSummary {
  name: string;
  district: string;
  totalPoints: number;
  byType: Record<string, number>;
  lootTags: Record<string, number>;
  topLoot: { name: string; count: number }[];
}

export interface MapDistrictSummary {
  district: string;
  totalPoints: number;
  buildings: MapBuildingSummary[];
}

export interface MapSummary {
  totalPoints: number;
  districts: MapDistrictSummary[];
}

export interface RaidBuildingSpec {
  id: string;
  iconId: string;
  nameRu: string;
  category: 'Жильё' | 'Постройки' | 'Заборы';
  baseDefense: number;
  fuseSlots: number;
  maxDefense: number;
  buyPrice: number | null;
}

export interface SavedLoadoutPreset {
  id: string;
  name: string;
  items: Record<string, number>;
  createdAt: number;
}

export interface BaseBuildingEntry {
  uid: string;
  buildingId: string;
  label: string;
  fuse1: number;
  fuse2: number;
  fuse3: number;
  nearBunker: boolean;
  alarmId: string | null;
}

export interface RaidLogEntry {
  id: string;
  buildingName: string;
  targetDefense: number;
  spentD1: number;
  spentD2: number;
  spentD3: number;
  spentCost: number;
  completed: boolean;
  timestamp: number;
}

export interface MapPin {
  id: string;
  nameRu: string;
  district: string;
  category: string;
  tier: 'S' | 'A' | 'B' | 'C';
  xPct: number;
  yPct: number;
  descriptionRu: string;
  totalPoints: number;
  byType: Record<string, number>;
  topLoot: { name: string; count: number }[];
  featuredLoot: {
    id: string;
    nameRu: string;
    price: number | null;
    rarity?: string;
    priceNote?: string | null;
  }[];
  keys: {
    nameRu: string;
    iconId: string;
    opens: string;
    safes: number;
    cabinets: number;
    computers: number;
    miniDrillCount: number;
    usbCount: number;
    price?: number | null;
    source?: string;
  }[];
  refills: { id: string; nameRu: string; points: number }[];
}

export interface BagSpec {
  id: string;
  nameRu: string;
  slots: number;
  iconId: string;
}

export type SupplyBranchId =
  | 'weapons'
  | 'gear'
  | 'gadgets'
  | 'vehicles'
  | 'buildings'
  | 'furniture'
  | 'production'
  | 'documents';

export type SupplyModelArchetype =
  | 'weapon'
  | 'vehicle'
  | 'car-part'
  | 'armor'
  | 'bag'
  | 'med'
  | 'breach'
  | 'building'
  | 'security'
  | 'lab'
  | 'storage'
  | 'document';

export interface SupplyNode {
  id: string;
  nameRu: string;
  nameEn: string;
  branchId: SupplyBranchId;
  wikiCategory: string;
  requiredTier: number;
  researchCost: number;
  coinsCost: number;
  imprisonmentYears: number;
  rarity: string;
  buyPrice: number | null;
  fenceMin: number | null;
  fenceMax: number | null;
  descriptionRu: string;
  requires: string[];
  children: string[];
  catalogItemId: string | null;
  weaponId: string | null;
  iconId: string;
}

export interface WipeGoalState {
  nodeIds: string[];
  savedUsd: number;
}

export interface BarterIngredient {
  itemId: string;
  qty: number;
}

export interface BarterRecipe {
  id: string;
  name: string;
  targetItemId: string;
  cashCost: number;
  ingredients: BarterIngredient[];
  verified?: boolean;
  createdAt?: number;
}


