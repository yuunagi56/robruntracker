import { THEME_BG_HEX, normalizeThemeId } from '../data/themes';
import type { ResolvedThemeId, ThemeId } from '../types';

interface TelegramWebApp {
  ready: () => void;
  expand: () => void;
  version?: string;
  isVersionAtLeast?: (version: string) => boolean;
  colorScheme?: 'light' | 'dark';
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  onEvent?: (event: string, cb: () => void) => void;
  offEvent?: (event: string, cb: () => void) => void;
  HapticFeedback?: {
    impactOccurred: (style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft') => void;
    notificationOccurred: (type: 'error' | 'success' | 'warning') => void;
    selectionChanged: () => void;
  };
  CloudStorage?: {
    setItem: (key: string, value: string, cb?: (err: string | null, stored?: boolean) => void) => void;
    getItem: (key: string, cb: (err: string | null, value?: string) => void) => void;
    getItems: (keys: string[], cb: (err: string | null, values?: Record<string, string>) => void) => void;
    removeItem: (key: string, cb?: (err: string | null, removed?: boolean) => void) => void;
    removeItems: (keys: string[], cb?: (err: string | null, removed?: boolean) => void) => void;
    getKeys: (cb: (err: string | null, keys?: string[]) => void) => void;
  };
  initDataUnsafe?: {
    user?: {
      first_name?: string;
      username?: string;
    };
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: TelegramWebApp;
    };
  }
}

function supportsWebAppVersion(tg: TelegramWebApp | undefined, minVersion: string): boolean {
  if (!tg) return false;
  try {
    if (typeof tg.isVersionAtLeast === 'function') {
      return tg.isVersionAtLeast(minVersion);
    }
    if (typeof tg.version === 'string') {
      const a = tg.version.split('.').map(Number);
      const b = minVersion.split('.').map(Number);
      for (let i = 0; i < Math.max(a.length, b.length); i++) {
        const av = a[i] || 0;
        const bv = b[i] || 0;
        if (av > bv) return true;
        if (av < bv) return false;
      }
      return true;
    }
  } catch {
    // ignore
  }
  return false;
}

export function supportsTelegramCloudStorage(): boolean {
  const tg = window.Telegram?.WebApp;
  return Boolean(tg?.CloudStorage && supportsWebAppVersion(tg, '6.9'));
}

export function resolveTheme(theme: ThemeId | string): ResolvedThemeId {
  const normalized = normalizeThemeId(theme, 'auto');
  if (normalized !== 'auto') return normalized;
  try {
    const scheme = window.Telegram?.WebApp?.colorScheme;
    if (scheme === 'light') return 'light';
    if (scheme === 'dark') return 'dark';
    if (window.matchMedia?.('(prefers-color-scheme: light)').matches) {
      return 'light';
    }
  } catch {
    // ignore
  }
  return 'dark';
}

export function initTelegramWebApp(theme: ThemeId): void {
  const tg = window.Telegram?.WebApp;
  if (!tg) return;
  try {
    tg.ready();
    tg.expand();
    syncTelegramTheme(theme);
  } catch {
    // Running outside Telegram WebApp container
  }
}

export function syncTelegramTheme(theme: ThemeId): void {
  const tg = window.Telegram?.WebApp;
  if (!tg || !supportsWebAppVersion(tg, '6.1')) return;
  const resolved = resolveTheme(theme);
  const bgHex = THEME_BG_HEX[resolved];
  try {
    tg.setBackgroundColor?.(bgHex);
  } catch {
    // Ignore unsupported Telegram client versions
  }
  try {
    if (supportsWebAppVersion(tg, '6.9')) {
      tg.setHeaderColor?.(bgHex);
    } else {
      tg.setHeaderColor?.('bg_color');
    }
  } catch {
    try {
      tg.setHeaderColor?.('bg_color');
    } catch {
      // ignore
    }
  }
}

export function hapticTap(style: 'light' | 'medium' | 'heavy' = 'light'): void {
  const tg = window.Telegram?.WebApp;
  if (!supportsWebAppVersion(tg, '6.1')) return;
  try {
    tg?.HapticFeedback?.impactOccurred(style);
  } catch {
    // Ignore outside Telegram
  }
}

export function hapticSelect(): void {
  const tg = window.Telegram?.WebApp;
  if (!supportsWebAppVersion(tg, '6.1')) return;
  try {
    tg?.HapticFeedback?.selectionChanged();
  } catch {
    // Ignore outside Telegram
  }
}

export function hapticNotify(type: 'success' | 'warning' | 'error' = 'success'): void {
  const tg = window.Telegram?.WebApp;
  if (!supportsWebAppVersion(tg, '6.1')) return;
  try {
    tg?.HapticFeedback?.notificationOccurred(type);
  } catch {
    // Ignore outside Telegram
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to textarea fallback
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(area);
    return ok;
  } catch {
    return false;
  }
}
