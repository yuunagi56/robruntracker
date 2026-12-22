import { useEffect, useState } from 'react';
import {
  Backpack,
  Car,
  Crosshair,
  FileText,
  Flame,
  FlaskConical,
  Gem,
  HeartPulse,
  Home,
  KeyRound,
  Package,
  Shield,
  Wrench,
} from 'lucide-react';
import { ITEMS_BY_ID, WEAPONS_BY_ID, getIconSrc, getRarityColorVar } from '../data/catalog';

interface ItemIconProps {
  id: string;
  alt: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  rarity?: string;
  eager?: boolean;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ItemIconProps['size']>, string> = {
  xs: 'w-9 h-9 p-1',
  sm: 'w-11 h-11 p-1',
  md: 'w-14 h-14 p-1.5',
  lg: 'w-[72px] h-[72px] sm:w-[76px] sm:h-[76px] p-1.5',
  xl: 'w-20 h-20 sm:w-[88px] sm:h-[88px] p-2',
};

const FALLBACK_ICON_SIZES: Record<NonNullable<ItemIconProps['size']>, string> = {
  xs: 'w-4 h-4',
  sm: 'w-5 h-5',
  md: 'w-6 h-6',
  lg: 'w-7 h-7',
  xl: 'w-8 h-8',
};

function getCategoryPlaceholderMeta(id: string): {
  Icon: typeof Package;
  color: string;
} {
  const weapon = WEAPONS_BY_ID[id];
  if (weapon) return { Icon: Crosshair, color: '#f97316' };

  const item = ITEMS_BY_ID[id];
  const cat = item?.categoryRu ?? '';
  const lowId = id.toLowerCase();

  if (cat === 'Оружие' || cat === 'Обслуживание оружия' || lowId.includes('weapon')) {
    return { Icon: Crosshair, color: '#f97316' };
  }
  if (cat === 'Броня' || cat === 'Защита' || lowId.includes('vest') || lowId.includes('defense')) {
    return { Icon: Shield, color: '#38bdf8' };
  }
  if (cat === 'Медицина' || lowId.includes('med') || lowId.includes('painkiller') || lowId.includes('injector')) {
    return { Icon: HeartPulse, color: '#ef4444' };
  }
  if (cat === 'Патроны' || cat === 'Гранаты' || lowId.includes('ammo') || lowId.includes('grenade')) {
    return { Icon: Flame, color: '#f59e0b' };
  }
  if (cat === 'Ключи' || cat === 'Инструменты взлома' || lowId.includes('key') || lowId.includes('lockpick')) {
    return { Icon: KeyRound, color: '#eab308' };
  }
  if (cat === 'Сумки и подсумки' || lowId.includes('backpack') || lowId.includes('belt')) {
    return { Icon: Backpack, color: '#a855f7' };
  }
  if (cat === 'Транспорт' || cat === 'Авто-апгрейды' || lowId.startsWith('car_')) {
    return { Icon: Car, color: '#22d3ee' };
  }
  if (cat === 'Постройки' || cat === 'Дом и участок' || cat === 'Мебель и объекты' || lowId.includes('home_') || lowId.includes('wall_')) {
    return { Icon: Home, color: '#94a3b8' };
  }
  if (cat === 'Лаборатория' || lowId.includes('lab') || lowId.includes('meth')) {
    return { Icon: FlaskConical, color: '#c084fc' };
  }
  if (cat === 'Документы' || lowId.includes('sale_') || lowId.includes('badge') || lowId.includes('manifest')) {
    return { Icon: FileText, color: '#60a5fa' };
  }
  if (cat === 'Ценности (краденое)' || cat === 'Грузы' || cat === 'Кумулятивные предметы') {
    return { Icon: Gem, color: '#facc15' };
  }
  if (cat === 'Верстаки и апгрейды' || cat === 'Инструменты') {
    return { Icon: Wrench, color: '#34d399' };
  }
  return { Icon: Package, color: '#a1a1aa' };
}

export function ItemIcon({
  id,
  alt,
  size = 'md',
  rarity,
  eager = false,
  className = '',
}: ItemIconProps) {
  const item = ITEMS_BY_ID[id];
  const rawLocalSrc = getIconSrc(id);
  // Never attempt external hotlinking; only render local WebP when present in local manifest
  const localSrc = item?.hasIcon === false && !rawLocalSrc ? null : rawLocalSrc;
  const [failed, setFailed] = useState(!localSrc);

  useEffect(() => {
    setFailed(!localSrc);
  }, [localSrc]);

  const effectiveRarity = rarity ?? item?.rarity ?? WEAPONS_BY_ID[id]?.rarity;
  const rarityColor = effectiveRarity ? getRarityColorVar(effectiveRarity) : undefined;
  const placeholder = getCategoryPlaceholderMeta(id);
  const PlaceholderIcon = placeholder.Icon;

  return (
    <div
      className={`relative shrink-0 rounded-xl border bg-[var(--icon-bg)] flex items-center justify-center overflow-hidden ${SIZE_CLASSES[size]} ${className}`}
      style={{
        borderColor: rarityColor
          ? `color-mix(in srgb, ${rarityColor} 45%, var(--border))`
          : 'var(--border)',
      }}
    >
      {failed || !localSrc ? (
        <div
          className="w-full h-full rounded-lg flex items-center justify-center"
          style={{
            backgroundColor: `color-mix(in srgb, ${rarityColor ?? placeholder.color} 14%, transparent)`,
          }}
          aria-label={alt}
        >
          <PlaceholderIcon
            className={FALLBACK_ICON_SIZES[size]}
            style={{ color: rarityColor ?? placeholder.color }}
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </div>
      ) : (
        <img
          src={localSrc}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          className="w-full h-full object-contain select-none"
          onError={() => setFailed(true)}
        />
      )}
    </div>
  );
}
