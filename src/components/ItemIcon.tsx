import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { getIconSrc, getRarityColorVar, getWikiIconFallback } from '../data/catalog';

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

export function ItemIcon({
  id,
  alt,
  size = 'md',
  rarity,
  eager = false,
  className = '',
}: ItemIconProps) {
  const localSrc = getIconSrc(id);
  const [stage, setStage] = useState<'local' | 'wiki' | 'fallback'>(localSrc ? 'local' : 'wiki');

  useEffect(() => {
    setStage(getIconSrc(id) ? 'local' : 'wiki');
  }, [id]);

  const src = stage === 'local' ? localSrc ?? getWikiIconFallback(id) : getWikiIconFallback(id);
  const rarityColor = rarity ? getRarityColorVar(rarity) : undefined;

  return (
    <div
      className={`relative shrink-0 rounded-xl border bg-[var(--icon-bg)] flex items-center justify-center overflow-hidden ${SIZE_CLASSES[size]} ${className}`}
      style={{
        borderColor: rarityColor ? `color-mix(in srgb, ${rarityColor} 45%, var(--border))` : 'var(--border)',
      }}
    >
      {stage === 'fallback' ? (
        <Package className="w-6 h-6 text-[var(--ink-muted)]" strokeWidth={1.6} aria-hidden="true" />
      ) : (
        <img
          src={src}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain select-none"
          onError={() => {
            setStage((prev) => (prev === 'local' ? 'wiki' : 'fallback'));
          }}
        />
      )}
    </div>
  );
}
