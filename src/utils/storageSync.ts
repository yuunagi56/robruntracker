import { normalizeThemeId } from '../data/themes';
import type { BarterRecipe, SavedLoadoutPreset, ThemeId, WipeGoalState } from '../types';
import { supportsTelegramCloudStorage } from './telegram';

const CLOUD_KEYS = {
  unlocks: 'rr_v1_unlocks',
  goals: 'rr_v1_goals',
  prefs: 'rr_v1_prefs',
  presetsMeta: 'rr_v1_presets_n',
  presetsPrefix: 'rr_v1_presets_',
  bartersMeta: 'rr_v1_barters_n',
  bartersPrefix: 'rr_v1_barters_',
} as const;

const CHUNK_LIMIT = 3500;
const BACKUP_PREFIX = 'RR1-';

export interface ProgressBackupPayload {
  unlockedIds: string[];
  wipeGoal: WipeGoalState;
  savedPresets: SavedLoadoutPreset[];
  customBarters?: BarterRecipe[];
  theme?: ThemeId;
  bagId?: string;
}

export type DecodeBackupResult =
  | {
      ok: true;
      data: ProgressBackupPayload;
      stats: { unlockedCount: number; presetsCount: number; goalsCount: number; bartersCount: number };
    }
  | { ok: false; error: string };

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const b64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(bytes).toString('base64');
  return b64.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  if (typeof atob === 'function') {
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(padded, 'base64'));
}

/**
 * Encodes unlocked supply node IDs into a compact ~30-char Base64URL bitmask
 * ordered by allOrderedIds (fits effortlessly inside Telegram CloudStorage's 4096-byte limit).
 */
export function encodeUnlockedBitmask(
  unlockedIds: ReadonlySet<string> | string[],
  allOrderedIds: string[]
): string {
  const set = unlockedIds instanceof Set ? unlockedIds : new Set(unlockedIds);
  const byteLen = Math.ceil(allOrderedIds.length / 8);
  const bytes = new Uint8Array(byteLen);
  for (let i = 0; i < allOrderedIds.length; i++) {
    if (set.has(allOrderedIds[i])) {
      bytes[i >> 3] |= 1 << (i & 7);
    }
  }
  return toBase64Url(bytes);
}

/**
 * Decodes a Base64URL bitmask back into valid unlocked supply node IDs.
 */
export function decodeUnlockedBitmask(mask: string, allOrderedIds: string[]): string[] {
  if (!mask || typeof mask !== 'string') return [];
  try {
    const bytes = fromBase64Url(mask);
    const out: string[] = [];
    for (let i = 0; i < allOrderedIds.length; i++) {
      const byte = bytes[i >> 3] ?? 0;
      if ((byte & (1 << (i & 7))) !== 0) {
        out.push(allOrderedIds[i]);
      }
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Generates a versioned, compact Base64URL backup code (prefix `RR1-`).
 */
export function encodeBackupCode(
  payload: ProgressBackupPayload,
  allOrderedNodeIds: string[]
): string {
  const compact = {
    v: 1,
    u: encodeUnlockedBitmask(payload.unlockedIds, allOrderedNodeIds),
    g: {
      n: payload.wipeGoal.nodeIds.slice(0, 3),
      s: Math.max(0, Math.round(payload.wipeGoal.savedUsd)),
    },
    p: payload.savedPresets.slice(0, 12).map((p) => ({
      i: p.id,
      n: p.name.slice(0, 48),
      m: p.items,
      c: p.createdAt,
    })),
    ...(payload.customBarters && payload.customBarters.length > 0
      ? {
          b: payload.customBarters.slice(0, 20).map((b) => ({
            i: b.id,
            n: b.name.slice(0, 48),
            t: b.targetItemId,
            $: Math.max(0, Math.round(b.cashCost)),
            g: b.ingredients.slice(0, 5).map((ing) => [ing.itemId, ing.qty] as const),
          })),
        }
      : {}),
    th: payload.theme,
    bag: payload.bagId,
  };
  const json = JSON.stringify(compact);
  const bytes = new TextEncoder().encode(json);
  return `${BACKUP_PREFIX}${toBase64Url(bytes)}`;
}

/**
 * Validates and decodes a `RR1-...` progress backup string.
 */
export function decodeBackupCode(
  rawInput: string,
  allOrderedNodeIds: string[]
): DecodeBackupResult {
  const trimmed = rawInput.trim().replace(/\s+/g, '');
  if (!trimmed) {
    return { ok: false, error: 'Вставьте код бэкапа в поле ввода.' };
  }
  if (!trimmed.startsWith(BACKUP_PREFIX)) {
    return { ok: false, error: 'Неверный формат кода (должен начинаться с RR1-).' };
  }
  try {
    const bytes = fromBase64Url(trimmed.slice(BACKUP_PREFIX.length));
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || parsed.v !== 1) {
      return { ok: false, error: 'Неподдерживаемая версия кода бэкапа.' };
    }

    const validNodeSet = new Set(allOrderedNodeIds);
    const unlockedIds =
      typeof parsed.u === 'string'
        ? decodeUnlockedBitmask(parsed.u, allOrderedNodeIds)
        : [];

    const rawGoal = parsed.g as { n?: unknown; s?: unknown } | undefined;
    const goalIds = Array.isArray(rawGoal?.n)
      ? rawGoal.n
          .filter((x): x is string => typeof x === 'string' && validNodeSet.has(x))
          .slice(0, 3)
      : [];
    const savedUsd =
      typeof rawGoal?.s === 'number' && Number.isFinite(rawGoal.s) && rawGoal.s >= 0
        ? Math.round(rawGoal.s)
        : 0;

    const rawPresets = Array.isArray(parsed.p) ? parsed.p : [];
    const savedPresets: SavedLoadoutPreset[] = rawPresets
      .map((entry): SavedLoadoutPreset | null => {
        if (!entry || typeof entry !== 'object') return null;
        const e = entry as Record<string, unknown>;
        if (typeof e.n !== 'string' || !e.m || typeof e.m !== 'object') return null;
        const items: Record<string, number> = {};
        for (const [k, v] of Object.entries(e.m as Record<string, unknown>)) {
          if (typeof v === 'number' && v > 0 && Number.isFinite(v)) {
            items[k] = Math.min(99, Math.round(v));
          }
        }
        if (Object.keys(items).length === 0) return null;
        return {
          id: typeof e.i === 'string' ? e.i : `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: e.n.slice(0, 48),
          items,
          createdAt: typeof e.c === 'number' ? e.c : Date.now(),
        };
      })
      .filter((x): x is SavedLoadoutPreset => x !== null)
      .slice(0, 12);

    const rawBarters = Array.isArray(parsed.b) ? parsed.b : [];
    const customBarters: BarterRecipe[] = rawBarters
      .map((entry): BarterRecipe | null => {
        if (!entry || typeof entry !== 'object') return null;
        const e = entry as Record<string, unknown>;
        if (typeof e.t !== 'string' || !Array.isArray(e.g)) return null;
        const ingredients = e.g
          .map((row) => {
            if (!Array.isArray(row) || typeof row[0] !== 'string' || typeof row[1] !== 'number') {
              return null;
            }
            return { itemId: row[0], qty: Math.max(1, Math.min(99, Math.round(row[1]))) };
          })
          .filter((x): x is { itemId: string; qty: number } => x !== null)
          .slice(0, 5);
        if (ingredients.length === 0) return null;
        return {
          id: typeof e.i === 'string' ? e.i : `b_${Date.now()}`,
          name: typeof e.n === 'string' ? e.n.slice(0, 48) : 'Мой бартер',
          targetItemId: e.t,
          cashCost: typeof e.$ === 'number' && Number.isFinite(e.$) && e.$ >= 0 ? Math.round(e.$) : 0,
          ingredients,
          verified: false,
        };
      })
      .filter((x): x is BarterRecipe => x !== null)
      .slice(0, 20);

    const theme =
      typeof parsed.th === 'string'
        ? normalizeThemeId(parsed.th, 'auto')
        : undefined;
    const bagId = typeof parsed.bag === 'string' ? parsed.bag : undefined;

    return {
      ok: true,
      data: {
        unlockedIds,
        wipeGoal: { nodeIds: goalIds, savedUsd },
        savedPresets,
        customBarters,
        theme,
        bagId,
      },
      stats: {
        unlockedCount: unlockedIds.length,
        presetsCount: savedPresets.length,
        goalsCount: goalIds.length,
        bartersCount: customBarters.length,
      },
    };
  } catch {
    return { ok: false, error: 'Код бэкапа повреждён или скопирован не полностью.' };
  }
}

function cloudSetRaw(key: string, value: string): Promise<void> {
  return new Promise((resolve) => {
    if (!supportsTelegramCloudStorage()) {
      resolve();
      return;
    }
    try {
      window.Telegram!.WebApp!.CloudStorage!.setItem(key, value, () => resolve());
    } catch {
      resolve();
    }
  });
}

function cloudGetItemsRaw(keys: string[]): Promise<Record<string, string>> {
  return new Promise((resolve) => {
    if (!supportsTelegramCloudStorage() || keys.length === 0) {
      resolve({});
      return;
    }
    try {
      window.Telegram!.WebApp!.CloudStorage!.getItems(keys, (err, values) => {
        if (err || !values) resolve({});
        else resolve(values);
      });
    } catch {
      resolve({});
    }
  });
}

async function cloudWriteChunked(metaKey: string, prefix: string, value: string): Promise<void> {
  if (!supportsTelegramCloudStorage()) return;
  const chunks: string[] = [];
  for (let i = 0; i < value.length; i += CHUNK_LIMIT) {
    chunks.push(value.slice(i, i + CHUNK_LIMIT));
  }
  await cloudSetRaw(metaKey, String(chunks.length));
  await Promise.all(chunks.map((chunk, idx) => cloudSetRaw(`${prefix}${idx}`, chunk)));
}

async function cloudReadChunked(metaKey: string, prefix: string): Promise<string | null> {
  const metaMap = await cloudGetItemsRaw([metaKey]);
  const count = Number(metaMap[metaKey] ?? 0);
  if (!count || Number.isNaN(count) || count <= 0 || count > 16) return null;
  const keys = Array.from({ length: count }, (_, i) => `${prefix}${i}`);
  const chunkMap = await cloudGetItemsRaw(keys);
  let joined = '';
  for (const k of keys) {
    if (typeof chunkMap[k] !== 'string') return null;
    joined += chunkMap[k];
  }
  return joined;
}

/**
 * Saves progress compactly to Telegram.WebApp.CloudStorage (respecting 4096-byte key limit).
 * LocalStorage persistence continues transparently in parallel.
 */
export async function syncProgressToCloud(
  payload: ProgressBackupPayload,
  allOrderedNodeIds: string[]
): Promise<void> {
  if (!supportsTelegramCloudStorage()) return;
  const mask = encodeUnlockedBitmask(payload.unlockedIds, allOrderedNodeIds);
  const goalsJson = JSON.stringify({
    n: payload.wipeGoal.nodeIds.slice(0, 3),
    s: Math.max(0, Math.round(payload.wipeGoal.savedUsd)),
  });
  const prefsJson = JSON.stringify({
    t: payload.theme ?? 'auto',
    b: payload.bagId ?? 'backpack_3',
  });
  await Promise.all([
    cloudSetRaw(CLOUD_KEYS.unlocks, mask),
    cloudSetRaw(CLOUD_KEYS.goals, goalsJson),
    cloudSetRaw(CLOUD_KEYS.prefs, prefsJson),
    cloudWriteChunked(
      CLOUD_KEYS.presetsMeta,
      CLOUD_KEYS.presetsPrefix,
      JSON.stringify(payload.savedPresets.slice(0, 12))
    ),
  ]);
}

/**
 * Hydrates saved progress from Telegram.WebApp.CloudStorage on app launch if available.
 */
export async function loadProgressFromCloud(
  allOrderedNodeIds: string[]
): Promise<Partial<ProgressBackupPayload> | null> {
  if (!supportsTelegramCloudStorage()) return null;
  const base = await cloudGetItemsRaw([
    CLOUD_KEYS.unlocks,
    CLOUD_KEYS.goals,
    CLOUD_KEYS.prefs,
  ]);
  const [presetsStr, bartersStr] = await Promise.all([
    cloudReadChunked(CLOUD_KEYS.presetsMeta, CLOUD_KEYS.presetsPrefix),
    cloudReadChunked(CLOUD_KEYS.bartersMeta, CLOUD_KEYS.bartersPrefix),
  ]);

  const result: Partial<ProgressBackupPayload> = {};
  let hasAny = false;

  if (base[CLOUD_KEYS.unlocks]) {
    result.unlockedIds = decodeUnlockedBitmask(base[CLOUD_KEYS.unlocks], allOrderedNodeIds);
    hasAny = true;
  }
  if (base[CLOUD_KEYS.goals]) {
    try {
      const g = JSON.parse(base[CLOUD_KEYS.goals]) as { n?: string[]; s?: number };
      result.wipeGoal = {
        nodeIds: Array.isArray(g.n) ? g.n.slice(0, 3) : [],
        savedUsd: typeof g.s === 'number' && g.s >= 0 ? Math.round(g.s) : 0,
      };
      hasAny = true;
    } catch {
      // ignore malformed cloud data
    }
  }
  if (base[CLOUD_KEYS.prefs]) {
    try {
      const pr = JSON.parse(base[CLOUD_KEYS.prefs]) as { t?: string; b?: string };
      if (typeof pr.t === 'string') result.theme = normalizeThemeId(pr.t, 'auto');
      if (typeof pr.b === 'string') result.bagId = pr.b;
      hasAny = true;
    } catch {
      // ignore
    }
  }
  if (presetsStr) {
    try {
      const p = JSON.parse(presetsStr);
      if (Array.isArray(p)) {
        result.savedPresets = p as SavedLoadoutPreset[];
        hasAny = true;
      }
    } catch {
      // ignore
    }
  }
  if (bartersStr) {
    try {
      const b = JSON.parse(bartersStr);
      if (Array.isArray(b)) {
        result.customBarters = b as BarterRecipe[];
        hasAny = true;
      }
    } catch {
      // ignore
    }
  }

  return hasAny ? result : null;
}
