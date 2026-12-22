import type { ResolvedThemeId, ThemeId } from '../types';

export interface ThemeDefinition {
  id: ThemeId;
  name: string;
  description: string;
  isLight: boolean;
  bgHex: string;
  surfaceHex: string;
  accentHex: string;
}

export const THEMES: ThemeDefinition[] = [
  {
    id: 'auto',
    name: 'Авто',
    description: 'Как в Telegram',
    isLight: false,
    bgHex: '#18181c',
    surfaceHex: '#26262e',
    accentHex: '#f6f6f8',
  },
  {
    id: 'dark',
    name: 'Тёмная',
    description: 'Чистый монохром',
    isLight: false,
    bgHex: '#09090b',
    surfaceHex: '#121215',
    accentHex: '#ffffff',
  },
  {
    id: 'light',
    name: 'Светлая',
    description: 'Белый контраст',
    isLight: true,
    bgHex: '#f6f6f8',
    surfaceHex: '#ffffff',
    accentHex: '#09090b',
  },
  {
    id: 'crimson',
    name: 'Кармин',
    description: 'Стиль рейда',
    isLight: false,
    bgHex: '#0d090a',
    surfaceHex: '#171012',
    accentHex: '#ef4444',
  },
  {
    id: 'emerald',
    name: 'Изумруд',
    description: 'Тактический зелёный',
    isLight: false,
    bgHex: '#080d0b',
    surfaceHex: '#101916',
    accentHex: '#10b981',
  },
  {
    id: 'amber',
    name: 'Янтарь',
    description: 'Тёплое золото',
    isLight: false,
    bgHex: '#0e0b07',
    surfaceHex: '#18130d',
    accentHex: '#f59e0b',
  },
  {
    id: 'violet',
    name: 'Неон',
    description: 'Ночной фиолетовый',
    isLight: false,
    bgHex: '#090814',
    surfaceHex: '#121024',
    accentHex: '#8b5cf6',
  },
  {
    id: 'arctic',
    name: 'Арктика',
    description: 'Ледяной циан',
    isLight: false,
    bgHex: '#070d12',
    surfaceHex: '#0f1821',
    accentHex: '#06b6d4',
  },
  {
    id: 'sand',
    name: 'Бумага',
    description: 'Тёплая светлая',
    isLight: true,
    bgHex: '#f5f2eb',
    surfaceHex: '#ffffff',
    accentHex: '#292524',
  },
];

export const RESOLVED_THEME_IDS: readonly ResolvedThemeId[] = [
  'dark',
  'light',
  'crimson',
  'emerald',
  'amber',
  'violet',
  'arctic',
  'sand',
] as const;

export const VALID_THEME_IDS: ReadonlySet<ThemeId> = new Set<ThemeId>([
  'auto',
  ...RESOLVED_THEME_IDS,
]);

export const THEME_BG_HEX: Record<ResolvedThemeId, string> = {
  dark: '#09090b',
  light: '#f6f6f8',
  crimson: '#0d090a',
  emerald: '#080d0b',
  amber: '#0e0b07',
  violet: '#090814',
  arctic: '#070d12',
  sand: '#f5f2eb',
};

const LEGACY_THEME_MAP: Record<string, ThemeId> = {
  noir: 'dark',
  paper: 'light',
};

/**
 * Safely normalizes any stored/imported theme ID (including legacy 'noir' / 'paper')
 * into a valid ThemeId, falling back to `fallback` ('auto' by default) for unknown values.
 */
export function normalizeThemeId(
  raw: unknown,
  fallback: ThemeId = 'auto'
): ThemeId {
  if (typeof raw !== 'string') return fallback;
  const key = raw.trim().toLowerCase();
  if (key in LEGACY_THEME_MAP) {
    return LEGACY_THEME_MAP[key];
  }
  if (VALID_THEME_IDS.has(key as ThemeId)) {
    return key as ThemeId;
  }
  return fallback;
}

export function isLightTheme(theme: ResolvedThemeId): boolean {
  return theme === 'light' || theme === 'sand';
}
