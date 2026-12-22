import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Cross,
  Flame,
  KeyRound,
  LogOut,
  MapPin as MapPinIcon,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import mapPinsRaw from '../data/map-pins.json';
import { MAP_SUMMARY, formatUsd, getRarityColorVar } from '../data/catalog';
import type { MapPin } from '../types';
import { buildMapClusters, type PinCluster } from '../utils/mapClustering';
import { hapticNotify, hapticTap } from '../utils/telegram';
import { BottomSheet } from './BottomSheet';
import { ItemIcon } from './ItemIcon';

const MAP_IMAGE_SRC = `${import.meta.env.BASE_URL}map/looty-bay.webp`;
const MAP_PINS = mapPinsRaw as unknown as MapPin[];

const TYPE_LABELS: Record<string, string> = {
  LootNodeView: 'Узлы обыска',
  RandomLootView: 'Точки лута',
  ContainerEntityView: 'Сейфы и шкафы',
  AccessEntityView: 'Закрытые двери',
  CumulativeChargerView: 'Взлом USB',
  CashWithdrawalEntityView: 'Банкоматы',
  LocationEventCargoContainerView: 'Грузы',
  LootObjectView: 'Ценные объекты',
  CashLootNodeView: 'Наличные',
};

const CATEGORIES = [
  'Все',
  'Особое',
  'Оружие',
  'Снаряжение',
  'Магазин',
  'Отель',
  'Жильё',
  'Медицина',
  'Электроника',
  'Кафе',
];

const DISTRICT_LABELS = [
  { name: 'ЛОРЕН-ХИЛЛЗ', xPct: 29.5, yPct: 11.5 },
  { name: 'САННИ-БИЧ', xPct: 19.5, yPct: 39.5 },
  { name: 'ПАРКСАЙД', xPct: 49.5, yPct: 47.5 },
  { name: 'ДАУНТАУН', xPct: 78.2, yPct: 26.2 },
];

// Inset cleanly from viewport edges and clear of Parkside / Downtown pins
const SERVICE_MARKERS = [
  { id: 'exit-west', kind: 'exit' as const, label: 'Выход · Запад', xPct: 10.5, yPct: 77.8 },
  { id: 'exit-east', kind: 'exit' as const, label: 'Выход · Восток', xPct: 89.2, yPct: 73.5 },
  { id: 'hospital', kind: 'hospital' as const, label: 'Больница (Спавн)', xPct: 52.0, yPct: 59.5 },
];

const TIER_META: Record<MapPin['tier'], { color: string; label: string; rank: number }> = {
  S: { color: '#ff4d4d', label: 'Топ-ограбление', rank: 4 },
  A: { color: '#ffd500', label: 'Оружие / Ювелирка', rank: 3 },
  B: { color: '#e375ff', label: 'Электроника / Мед', rank: 2 },
  C: { color: '#67f835', label: 'Магазины / Дома', rank: 1 },
};

type KeyFilterMode = 'all' | 'no-key' | 'need-key';

interface MapModuleProps {
  onAddToLoadout: (items: Record<string, number>, label: string) => void;
}

export function MapModule({ onAddToLoadout }: MapModuleProps) {
  const [selectedDistrict, setSelectedDistrict] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('Все');
  const [keyFilter, setKeyFilter] = useState<KeyFilterMode>('all');
  const [search, setSearch] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showServices, setShowServices] = useState(true);
  const [showDangerZones, setShowDangerZones] = useState(true);

  const [selectedPinId, setSelectedPinId] = useState<string>('looty-bay-bank');
  const [inspectorOpen, setInspectorOpen] = useState<boolean>(false);
  const [clusterPicker, setClusterPicker] = useState<PinCluster | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Smooth pan & zoom state
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  const gestureRef = useRef<{
    mode: 'none' | 'pan' | 'pinch';
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    startZoom: number;
    startDist: number;
    midX: number;
    midY: number;
    moved: boolean;
  }>({
    mode: 'none',
    startX: 0,
    startY: 0,
    startPanX: 0,
    startPanY: 0,
    startZoom: 1,
    startDist: 0,
    midX: 0,
    midY: 0,
    moved: false,
  });

  // Lock body scroll when fullscreen map is open
  useEffect(() => {
    if (!isFullscreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [isFullscreen]);

  const clampPan = useCallback((nextX: number, nextY: number, nextZoom: number) => {
    const vp = viewportRef.current;
    const content = contentRef.current;
    if (!vp || !content) return { x: 0, y: 0 };
    const vpW = vp.clientWidth;
    const vpH = vp.clientHeight;
    const baseW = content.offsetWidth;
    const baseH = content.offsetHeight;
    const scaledW = baseW * nextZoom;
    const scaledH = baseH * nextZoom;

    let x = nextX;
    let y = nextY;

    if (scaledW <= vpW) {
      x = (vpW - scaledW) / 2;
    } else {
      x = Math.min(0, Math.max(vpW - scaledW, x));
    }

    if (scaledH <= vpH) {
      y = (vpH - scaledH) / 2;
    } else {
      y = Math.min(0, Math.max(vpH - scaledH, y));
    }

    return { x, y };
  }, []);

  const applyZoomAtPoint = useCallback(
    (nextZoomRaw: number, focalX: number, focalY: number, baseZoom = zoom, basePan = pan) => {
      const nextZoom = Math.min(3, Math.max(1, Number(nextZoomRaw.toFixed(3))));
      if (nextZoom <= 1.001) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
        return;
      }
      const ratio = nextZoom / baseZoom;
      const nextX = focalX - (focalX - basePan.x) * ratio;
      const nextY = focalY - (focalY - basePan.y) * ratio;
      setZoom(nextZoom);
      setPan(clampPan(nextX, nextY, nextZoom));
    },
    [zoom, pan, clampPan]
  );

  const handleZoomButton = (delta: number) => {
    hapticTap('light');
    const vp = viewportRef.current;
    const cx = vp ? vp.clientWidth / 2 : 180;
    const cy = vp ? vp.clientHeight / 2 : 150;
    applyZoomAtPoint(zoom + delta, cx, cy);
  };

  const handleResetView = () => {
    hapticTap('light');
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Touch handlers: 1-finger pan + 2-finger pinch-to-zoom
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const vp = viewportRef.current;
    if (!vp) return;
    const rect = vp.getBoundingClientRect();

    if (e.touches.length === 2) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
      const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
      gestureRef.current = {
        mode: 'pinch',
        startX: midX,
        startY: midY,
        startPanX: pan.x,
        startPanY: pan.y,
        startZoom: zoom,
        startDist: Math.max(10, dist),
        midX,
        midY,
        moved: true,
      };
    } else if (e.touches.length === 1 && zoom > 1) {
      const t = e.touches[0];
      gestureRef.current = {
        mode: 'pan',
        startX: t.clientX,
        startY: t.clientY,
        startPanX: pan.x,
        startPanY: pan.y,
        startZoom: zoom,
        startDist: 0,
        midX: 0,
        midY: 0,
        moved: false,
      };
    } else {
      gestureRef.current.mode = 'none';
      gestureRef.current.moved = false;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    const vp = viewportRef.current;
    if (!vp) return;

    if (e.touches.length === 2) {
      e.preventDefault();
      const rect = vp.getBoundingClientRect();
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
      const midY = (t1.clientY + t2.clientY) / 2 - rect.top;

      if (g.mode !== 'pinch') {
        gestureRef.current = {
          mode: 'pinch',
          startX: midX,
          startY: midY,
          startPanX: pan.x,
          startPanY: pan.y,
          startZoom: zoom,
          startDist: Math.max(10, dist),
          midX,
          midY,
          moved: true,
        };
        return;
      }

      const scaleFactor = dist / g.startDist;
      const nextZoom = Math.min(3, Math.max(1, g.startZoom * scaleFactor));
      const ratio = nextZoom / g.startZoom;
      const panX = midX - (g.midX - g.startPanX) * ratio;
      const panY = midY - (g.midY - g.startPanY) * ratio;

      setZoom(Number(nextZoom.toFixed(3)));
      setPan(nextZoom <= 1.001 ? { x: 0, y: 0 } : clampPan(panX, panY, nextZoom));
    } else if (e.touches.length === 1 && g.mode === 'pan' && zoom > 1) {
      const t = e.touches[0];
      const dx = t.clientX - g.startX;
      const dy = t.clientY - g.startY;
      if (Math.hypot(dx, dy) > 5) g.moved = true;
      setPan(clampPan(g.startPanX + dx, g.startPanY + dy, zoom));
    }
  };

  const handleTouchEnd = () => {
    if (gestureRef.current.mode !== 'none') {
      setTimeout(() => {
        gestureRef.current.mode = 'none';
        gestureRef.current.moved = false;
      }, 40);
    }
  };

  // Mouse drag-to-pan on desktop when zoomed in
  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (zoom <= 1 || e.button !== 0) return;
    gestureRef.current = {
      mode: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
      startZoom: zoom,
      startDist: 0,
      midX: 0,
      midY: 0,
      moved: false,
    };
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const g = gestureRef.current;
    if (g.mode !== 'pan') return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (Math.hypot(dx, dy) > 5) g.moved = true;
    setPan(clampPan(g.startPanX + dx, g.startPanY + dy, zoom));
  };

  const handleMouseUp = () => {
    if (gestureRef.current.mode === 'pan') {
      setTimeout(() => {
        gestureRef.current.mode = 'none';
        gestureRef.current.moved = false;
      }, 40);
    }
  };

  const activeFilterCount =
    (selectedDistrict !== 'all' ? 1 : 0) +
    (selectedCategory !== 'Все' ? 1 : 0) +
    (keyFilter !== 'all' ? 1 : 0);

  const matchingPins = useMemo(() => {
    const q = search.trim().toLowerCase();
    return MAP_PINS.filter((pin) => {
      if (selectedDistrict !== 'all' && pin.district !== selectedDistrict) return false;
      if (selectedCategory !== 'Все' && pin.category !== selectedCategory) return false;
      if (keyFilter === 'need-key' && pin.keys.length === 0) return false;
      if (keyFilter === 'no-key' && pin.keys.length > 0) return false;
      if (!q) return true;
      if (
        pin.nameRu.toLowerCase().includes(q) ||
        pin.district.toLowerCase().includes(q) ||
        pin.category.toLowerCase().includes(q)
      ) {
        return true;
      }
      return (
        pin.topLoot.some((l) => l.name.toLowerCase().includes(q)) ||
        pin.featuredLoot.some((l) => l.nameRu.toLowerCase().includes(q))
      );
    });
  }, [selectedDistrict, selectedCategory, keyFilter, search]);

  const clusters = useMemo(() => buildMapClusters(matchingPins, zoom), [matchingPins, zoom]);

  const selectedPin = useMemo(
    () => MAP_PINS.find((p) => p.id === selectedPinId) ?? MAP_PINS[0],
    [selectedPinId]
  );

  const sortedPins = useMemo(
    () =>
      [...matchingPins].sort(
        (a, b) => TIER_META[b.tier].rank - TIER_META[a.tier].rank || b.totalPoints - a.totalPoints
      ),
    [matchingPins]
  );

  const zoomToClusterArea = useCallback(
    (cluster: PinCluster) => {
      const vp = viewportRef.current;
      const content = contentRef.current;
      const nextZoom = 2.1;
      if (vp && content) {
        const targetX = (cluster.xPct / 100) * content.offsetWidth;
        const targetY = (cluster.yPct / 100) * content.offsetHeight;
        const rawPanX = vp.clientWidth / 2 - targetX * nextZoom;
        const rawPanY = vp.clientHeight / 2 - targetY * nextZoom;
        setZoom(nextZoom);
        setPan(clampPan(rawPanX, rawPanY, nextZoom));
      } else {
        setZoom(nextZoom);
      }
    },
    [clampPan]
  );

  const handleOpenPin = (pinId: string) => {
    if (gestureRef.current.moved) return;
    hapticTap('medium');
    setSelectedPinId(pinId);
    setClusterPicker(null);
    setInspectorOpen(true);
  };

  const handleTapCluster = (cluster: PinCluster) => {
    if (gestureRef.current.moved) return;
    if (cluster.pins.length === 1) {
      handleOpenPin(cluster.pins[0].id);
      return;
    }
    hapticTap('medium');
    // Immediately zoom into the cluster so it splits into individual pins AND open its quick-pick sheet
    zoomToClusterArea(cluster);
    setClusterPicker(cluster);
  };

  const handleZoomToCluster = (cluster: PinCluster) => {
    hapticTap('light');
    setClusterPicker(null);
    zoomToClusterArea(cluster);
  };

  const handleAddKeyRequirements = (keyEntry: MapPin['keys'][number]) => {
    const bundle: Record<string, number> = {};
    if (keyEntry.iconId) bundle[keyEntry.iconId] = 1;
    if (keyEntry.miniDrillCount > 0) bundle.mini_drill_1 = keyEntry.miniDrillCount;
    if (keyEntry.usbCount > 0) bundle.usb_1_cumulative = keyEntry.usbCount;
    hapticNotify('success');
    onAddToLoadout(bundle, `Набор для «${selectedPin.nameRu}»`);
  };

  const renderMapCard = (fullscreen: boolean) => (
    <section
      className={
        fullscreen
          ? 'fixed inset-0 z-50 bg-[var(--bg)] flex flex-col pt-safe pb-safe'
          : 'rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden'
      }
    >
      {/* Crisp High-Contrast Map Toolbar */}
      <div className="px-2.5 sm:px-3 py-2 border-b border-[var(--border)] bg-[var(--surface)] flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0 flex-1">
          <div className="text-xs sm:text-sm font-semibold text-[var(--ink)] truncate">
            Лути-Бей · {matchingPins.length} из {MAP_PINS.length}
          </div>
          <div
            data-testid="map-toolbar-subtitle"
            className="text-[10.5px] sm:text-[11px] text-[var(--ink-muted)] whitespace-nowrap"
          >
            {zoom < 1.65
              ? 'Пинч-зум · тап по метке'
              : `Зум ${Math.round(zoom * 100)}% · тяните карту`}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label="Уменьшить масштаб"
            onClick={() => handleZoomButton(-0.4)}
            disabled={zoom <= 1}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] flex items-center justify-center text-[var(--ink)] disabled:opacity-35 hover:border-[var(--accent)] transition-colors"
          >
            <ZoomOut className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          <button
            type="button"
            aria-label="Сбросить масштаб"
            onClick={handleResetView}
            className="min-h-[32px] sm:min-h-[36px] px-1.5 sm:px-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] text-[10.5px] sm:text-[11px] font-mono-num font-bold text-[var(--ink)] hover:border-[var(--accent)] inline-flex items-center gap-1"
          >
            <RotateCcw className="w-3 h-3" />
            <span>{Math.round(zoom * 100)}%</span>
          </button>
          <button
            type="button"
            aria-label="Увеличить масштаб"
            onClick={() => handleZoomButton(0.4)}
            disabled={zoom >= 3}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-elevated)] flex items-center justify-center text-[var(--ink)] disabled:opacity-35 hover:border-[var(--accent)] transition-colors"
          >
            <ZoomIn className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          </button>
          <button
            type="button"
            aria-label={fullscreen ? 'Свернуть карту' : 'Развернуть карту на весь экран'}
            onClick={() => {
              hapticTap('medium');
              setIsFullscreen((v) => !v);
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-[var(--border-strong)] bg-[var(--accent)] text-[var(--accent-ink)] flex items-center justify-center transition-opacity hover:opacity-90"
          >
            {fullscreen ? (
              <Minimize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            ) : (
              <Maximize2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            )}
          </button>
        </div>
      </div>

      {/* Interactive Pan + Pinch-to-Zoom Viewport */}
      <div
        ref={viewportRef}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseUp}
        className={`relative w-full overflow-hidden bg-[#599ea8] select-none ${
          zoom > 1 ? 'touch-none cursor-grab active:cursor-grabbing' : 'touch-pan-y'
        } ${fullscreen ? 'flex-1 flex items-center justify-center' : ''}`}
      >
        <div
          ref={contentRef}
          className="relative w-full will-change-transform"
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: '0 0',
          }}
        >
          <img
            src={MAP_IMAGE_SRC}
            alt="Интерактивная карта ROB RUN Лути-Бей"
            draggable={false}
            className="block w-full h-auto pointer-events-none"
          />

          {/* District Labels */}
          {DISTRICT_LABELS.map((dl) => (
            <div
              key={dl.name}
              style={{ left: `${dl.xPct}%`, top: `${dl.yPct}%` }}
              className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-10 px-1.5 py-0.5 rounded-md bg-black/65 text-white/95 border border-white/15 text-[8px] sm:text-[10px] font-bold tracking-wider whitespace-nowrap shadow"
            >
              {dl.name}
            </div>
          ))}

          {/* Subtle PvP Danger Zone Halos (thin & semi-transparent so they don't blur at 100%) */}
          {showDangerZones &&
            MAP_PINS.filter((p) => p.tier === 'S').map((p) => (
              <div
                key={`danger-${p.id}`}
                style={{ left: `${p.xPct}%`, top: `${p.yPct}%` }}
                aria-hidden="true"
                className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-[5] w-[8.8%] aspect-square rounded-full border border-dashed border-[#ff4d4d]/55 bg-[#ff4d4d]/8"
              />
            ))}

          {/* Evacuation Exits & Hospital Markers (kept at z-10 below interactive pins/clusters) */}
          {showServices &&
            SERVICE_MARKERS.map((srv) => (
              <div
                key={srv.id}
                style={{ left: `${srv.xPct}%`, top: `${srv.yPct}%` }}
                title={srv.label}
                className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 z-10 px-1.5 py-0.5 rounded-md border text-[8px] sm:text-[9px] font-bold inline-flex items-center gap-0.5 whitespace-nowrap shadow ${
                  srv.kind === 'exit'
                    ? 'bg-[#052e16]/90 border-[#22c55e]/85 text-[#86efac]'
                    : 'bg-[#0f172a]/90 border-[#38bdf8]/85 text-[#bae6fd]'
                }`}
              >
                {srv.kind === 'exit' ? (
                  <LogOut className="w-2.5 h-2.5 shrink-0" />
                ) : (
                  <Cross className="w-2.5 h-2.5 shrink-0" />
                )}
                <span>{srv.kind === 'exit' ? 'Выход' : 'Больница'}</span>
              </div>
            ))}

          {/* Smart Clustered / Individual Loot-Tier Colored Pin Buttons (z-20 / z-30) */}
          {clusters.map((cluster) => {
            const isCluster = cluster.pins.length > 1;
            const singlePin = cluster.pins[0];
            const isSelected = !isCluster && singlePin.id === selectedPin.id && inspectorOpen;
            const tierColor = TIER_META[cluster.topTier].color;

            if (isCluster) {
              return (
                <button
                  key={cluster.id}
                  type="button"
                  data-testid="map-cluster-btn"
                  aria-label={`Кластер: ${cluster.pins.length} зданий`}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleTapCluster(cluster);
                  }}
                  style={{
                    left: `${cluster.xPct}%`,
                    top: `${cluster.yPct}%`,
                    borderColor: tierColor,
                  }}
                  className="absolute -translate-x-1/2 -translate-y-1/2 z-30 w-8 h-8 rounded-full bg-[#09090b]/92 border-2 text-white font-mono-num text-xs font-bold flex items-center justify-center shadow-[0_3px_10px_rgba(0,0,0,0.6)] active:scale-95 transition-transform cursor-pointer"
                >
                  {cluster.pins.length}
                </button>
              );
            }

            return (
              <button
                key={singlePin.id}
                type="button"
                title={`${singlePin.nameRu} (${singlePin.district})`}
                aria-label={`${singlePin.nameRu} — ${singlePin.district}`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleOpenPin(singlePin.id);
                }}
                style={{
                  left: `${singlePin.xPct}%`,
                  top: `${singlePin.yPct}%`,
                  boxShadow: isSelected
                    ? `0 0 0 2.5px ${tierColor}, 0 0 0 5px rgba(0,0,0,0.8)`
                    : `0 0 0 2px ${tierColor}, 0 2px 5px rgba(0,0,0,0.6)`,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform duration-150 cursor-pointer ${
                  isSelected
                    ? 'z-30 w-[6.2%] aspect-square min-w-[28px] min-h-[28px] bg-black/20 scale-110'
                    : 'z-20 w-[5.5%] aspect-square min-w-[24px] min-h-[24px] bg-transparent hover:scale-110'
                }`}
              >
                <span className="sr-only">{singlePin.nameRu}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Compact Color Legend */}
      <div className="px-3 py-2 border-t border-[var(--border)] bg-[var(--surface)] flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--ink-secondary)] shrink-0">
        {(['S', 'A', 'B', 'C'] as const).map((t) => (
          <span key={t} className="inline-flex items-center gap-1.5">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: TIER_META[t].color }}
            />
            <span>{TIER_META[t].label}</span>
          </span>
        ))}
      </div>
    </section>
  );

  return (
    <div className="space-y-3.5 pb-6">
      {/* Compact 1-line Search + Filter Drawer Trigger */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[var(--ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Поиск здания или лута..."
            className="w-full min-h-[44px] pl-9 pr-8 rounded-xl border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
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

        <button
          type="button"
          onClick={() => {
            hapticTap('light');
            setFiltersOpen((v) => !v);
          }}
          className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            filtersOpen || activeFilterCount > 0
              ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink)]'
          }`}
        >
          <SlidersHorizontal className="w-4 h-4" />
          <span>Фильтры{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ''}</span>
        </button>
      </div>

      {/* Collapsible Filter Panel — unified filled active chip style across ALL filter rows */}
      {filtersOpen && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-3">
          {/* Keys Filter */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-[var(--ink-muted)]">Доступ / Ключи</div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'all', label: 'Все' },
                  { id: 'no-key', label: 'Без ключа' },
                  { id: 'need-key', label: 'Нужен ключ' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    setKeyFilter(opt.id);
                  }}
                  className={`min-h-[36px] px-2.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap ${
                    keyFilter === opt.id
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Districts — unified filled active style */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-[var(--ink-muted)]">Район</div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setSelectedDistrict('all');
                }}
                className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold transition-colors ${
                  selectedDistrict === 'all'
                    ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                }`}
              >
                Все
              </button>
              {MAP_SUMMARY.districts.map((d) => (
                <button
                  key={d.district}
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    setSelectedDistrict(d.district);
                  }}
                  className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold transition-colors ${
                    selectedDistrict === d.district
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                  }`}
                >
                  {d.district}
                </button>
              ))}
            </div>
          </div>

          {/* Categories — EXACT SAME unified filled active style */}
          <div className="space-y-1.5">
            <div className="text-[11px] font-semibold text-[var(--ink-muted)]">Тип здания</div>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    hapticTap('light');
                    setSelectedCategory(cat);
                  }}
                  className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold transition-colors ${
                    selectedCategory === cat
                      ? 'border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]'
                      : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-secondary)] hover:text-[var(--ink)]'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          {/* Tactical Map Layers */}
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)]">
            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                setShowServices((v) => !v);
              }}
              className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 ${
                showServices
                  ? 'border-[var(--success)] bg-[var(--success)]/15 text-[var(--ink)]'
                  : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)]'
              }`}
            >
              <LogOut className="w-3.5 h-3.5 text-[var(--success)]" />
              Выходы и Больница
            </button>
            <button
              type="button"
              onClick={() => {
                hapticTap('light');
                setShowDangerZones((v) => !v);
              }}
              className={`min-h-[34px] px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 ${
                showDangerZones
                  ? 'border-[var(--danger)] bg-[var(--danger)]/15 text-[var(--ink)]'
                  : 'border-[var(--border)] bg-[var(--bg)] text-[var(--ink-muted)]'
              }`}
            >
              <Flame className="w-3.5 h-3.5 text-[var(--danger)]" />
              PvP-зоны
            </button>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  hapticTap('light');
                  setSelectedDistrict('all');
                  setSelectedCategory('Все');
                  setKeyFilter('all');
                }}
                className="ml-auto text-xs font-medium text-[var(--ink-muted)] hover:text-[var(--ink)]"
              >
                Сбросить
              </button>
            )}
          </div>
        </div>
      )}

      {/* Map Canvas (Inline or Fullscreen Overlay) */}
      {renderMapCard(isFullscreen)}

      {/* Quick Select List of Buildings with clear "т. лута" label */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[var(--ink)]">
            Здания ({sortedPins.length})
          </h2>
          <span className="text-xs text-[var(--ink-muted)]">Тапните для лута и ключей</span>
        </div>

        <div className="space-y-2">
          {sortedPins.map((pin) => {
            const tierMeta = TIER_META[pin.tier];
            return (
              <button
                key={pin.id}
                type="button"
                data-testid="map-building-card"
                data-building-id={pin.id}
                onClick={() => handleOpenPin(pin.id)}
                className="w-full min-h-[56px] rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] px-2.5 sm:px-3 py-2.5 text-left flex items-center justify-between gap-1.5 sm:gap-2 transition-colors"
              >
                <div className="flex items-start gap-2 min-w-0 flex-1">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 mt-1"
                    style={{ backgroundColor: tierMeta.color }}
                  />
                  <div className="min-w-0 flex-1">
                    <div
                      data-testid="map-building-title"
                      className="text-[13px] sm:text-sm font-semibold text-[var(--ink)] leading-snug whitespace-normal break-words"
                    >
                      {pin.nameRu}
                    </div>
                    <div className="text-[11px] sm:text-xs text-[var(--ink-muted)] mt-0.5 flex flex-wrap items-center gap-x-1 gap-y-0.5">
                      <span className="whitespace-nowrap">{pin.district}</span>
                      <span aria-hidden="true">·</span>
                      <span className="whitespace-nowrap">{pin.category}</span>
                      {pin.keys.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="whitespace-nowrap">Нужен&nbsp;ключ</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-0.5 sm:gap-1 font-mono-num text-[11px] sm:text-xs font-semibold text-[var(--ink)] whitespace-nowrap shrink-0">
                  <MapPinIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[var(--ink-muted)] shrink-0" />
                  <span>{pin.totalPoints}&nbsp;т.&nbsp;лута</span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Cluster Picker BottomSheet */}
      <BottomSheet
        open={Boolean(clusterPicker)}
        onClose={() => setClusterPicker(null)}
        title={`Рядом ${clusterPicker?.pins.length ?? 0} объектов`}
        subtitle="Выберите здание или приблизьте карту"
        headerRight={
          clusterPicker ? (
            <button
              type="button"
              onClick={() => handleZoomToCluster(clusterPicker)}
              className="min-h-[36px] px-3 rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center gap-1"
            >
              <ZoomIn className="w-3.5 h-3.5" /> Приблизить
            </button>
          ) : null
        }
      >
        <div className="space-y-2">
          {clusterPicker?.pins.map((pin) => (
            <button
              key={pin.id}
              type="button"
              onClick={() => handleOpenPin(pin.id)}
              className="w-full min-h-[56px] rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--accent)] px-2.5 sm:px-3 py-2.5 flex items-center justify-between gap-2 text-left"
            >
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 mt-1"
                  style={{ backgroundColor: TIER_META[pin.tier].color }}
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[13px] sm:text-sm font-semibold text-[var(--ink)] leading-snug whitespace-normal break-words">
                    {pin.nameRu}
                  </div>
                  <div className="text-[11px] sm:text-xs text-[var(--ink-muted)] mt-0.5">
                    {pin.category} · {pin.totalPoints}&nbsp;т.&nbsp;лута
                    {pin.keys.length > 0 ? ' · Нужен ключ' : ''}
                  </div>
                </div>
              </div>
              <span className="text-xs font-semibold text-[var(--ink-secondary)] whitespace-nowrap shrink-0">
                Открыть →
              </span>
            </button>
          ))}
        </div>
      </BottomSheet>

      {/* Building Inspector BottomSheet */}
      <BottomSheet
        open={inspectorOpen}
        onClose={() => setInspectorOpen(false)}
        title={selectedPin.nameRu}
        subtitle={`${selectedPin.district} · ${selectedPin.category} · ${selectedPin.totalPoints} т. лута`}
      >
        <div className="space-y-4">
          {selectedPin.descriptionRu && (
            <p className="text-xs sm:text-sm text-[var(--ink-secondary)] leading-relaxed">
              {selectedPin.descriptionRu}
            </p>
          )}

          {selectedPin.keys.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-[var(--border)]">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink)]">
                <KeyRound className="w-3.5 h-3.5 text-[var(--ink-secondary)]" />
                Ключи и закрытые комнаты
              </div>
              <div className="space-y-2.5">
                {selectedPin.keys.map((k, idx) => (
                  <div
                    key={`${k.nameRu}-${idx}`}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2.5"
                  >
                    <div className="flex items-start gap-3">
                      <ItemIcon id={k.iconId} alt={k.nameRu} size="md" />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs sm:text-sm font-semibold text-[var(--ink)] leading-snug">
                          {k.nameRu}
                        </div>
                        <div className="text-[11px] font-mono-num text-[var(--ink-secondary)] mt-0.5">
                          {[
                            k.safes > 0 ? `Сейфы: ${k.safes}` : null,
                            k.cabinets > 0 ? `Шкафы: ${k.cabinets}` : null,
                            k.computers > 0 ? `ПК: ${k.computers}` : null,
                            k.miniDrillCount > 0 ? `Мини-бур ×${k.miniDrillCount}` : null,
                            k.usbCount > 0 ? `USB ×${k.usbCount}` : null,
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'Доступ к закрытой зоне'}
                        </div>
                        {k.source && (
                          <div className="text-[11px] text-[var(--ink-muted)] mt-1 leading-snug">
                            Где взять: {k.source}
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAddKeyRequirements(k)}
                      className="w-full min-h-[40px] rounded-xl bg-[var(--accent)] text-[var(--accent-ink)] text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90"
                    >
                      <ShoppingBag className="w-3.5 h-3.5" />
                      <span>
                        + В закуп (ключ
                        {k.miniDrillCount > 0 ? ` + ${k.miniDrillCount}× бур` : ''}
                        {k.usbCount > 0 ? ` + ${k.usbCount}× USB` : ''})
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectedPin.featuredLoot.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-[var(--border)]">
              <div className="text-xs font-semibold text-[var(--ink)]">Ценная добыча в здании</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {selectedPin.featuredLoot.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 flex items-center gap-2.5"
                  >
                    <ItemIcon id={item.id} alt={item.nameRu} size="sm" rarity={item.rarity} />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-[var(--ink)] leading-snug break-words">
                        {item.nameRu}
                      </div>
                      {item.rarity && (
                        <div
                          className="text-[10px] font-semibold mt-0.5"
                          style={{ color: getRarityColorVar(item.rarity) }}
                        >
                          {item.rarity}
                        </div>
                      )}
                      {item.price !== null ? (
                        <div className="font-mono-num text-xs font-bold text-[var(--ink-secondary)] mt-0.5 whitespace-nowrap">
                          от {formatUsd(item.price)}
                        </div>
                      ) : item.priceNote ? (
                        <div className="text-[11px] text-[var(--ink-muted)] mt-0.5 leading-tight">
                          {item.priceNote}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {selectedPin.refills.length > 0 && (
            <div className="space-y-2 pt-3 border-t border-[var(--border)]">
              <div className="text-xs font-semibold text-[var(--ink)]">Зарядка предметов</div>
              <div className="grid grid-cols-2 gap-2">
                {selectedPin.refills.map((ref) => (
                  <div
                    key={ref.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 flex flex-col justify-between gap-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <ItemIcon id={ref.id} alt={ref.nameRu} size="xs" />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[var(--ink)] leading-tight break-words">
                          {ref.nameRu}
                        </div>
                        <div className="text-[11px] font-mono-num text-[var(--ink-muted)]">
                          {ref.points} очк.
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        hapticNotify('success');
                        onAddToLoadout({ [ref.id]: 1 }, ref.nameRu);
                      }}
                      className="w-full min-h-[32px] rounded-lg border border-[var(--border)] bg-[var(--bg)] hover:border-[var(--accent)] text-[11px] font-semibold text-[var(--ink)] inline-flex items-center justify-center gap-1"
                    >
                      <Plus className="w-3 h-3" /> В закуп
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {Object.keys(selectedPin.byType).length > 0 && (
            <div className="space-y-2 pt-3 border-t border-[var(--border)]">
              <div className="text-xs font-semibold text-[var(--ink)]">Точки по типам</div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                {Object.entries(selectedPin.byType).map(([type, count]) => (
                  <div
                    key={type}
                    className="flex items-center justify-between gap-2 py-1 border-b border-[var(--border)]"
                  >
                    <span className="text-[var(--ink-secondary)] truncate">
                      {TYPE_LABELS[type] ?? type}
                    </span>
                    <span className="font-mono-num font-semibold text-[var(--ink)]">{count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </BottomSheet>
    </div>
  );
}
