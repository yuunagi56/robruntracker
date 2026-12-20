import type { ResolvedThemeId, ThemeId } from '../types';

interface TelegramWebApp {
  ready: () => void;
  expand: () => void;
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

const THEME_HEX: Record<ResolvedThemeId, string> = {
  noir: '#08080a',
  paper: '#f6f6f8',
};

export function resolveTheme(theme: ThemeId): ResolvedThemeId {
  if (theme === 'noir' || theme === 'paper') return theme;
  try {
    const scheme = window.Telegram?.WebApp?.colorScheme;
    if (scheme === 'light') return 'paper';
    if (scheme === 'dark') return 'noir';
    if (window.matchMedia?.('(prefers-color-scheme: light)').matches) {
      return 'paper';
    }
  } catch {
    // ignore
  }
  return 'noir';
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
  if (!tg) return;
  const resolved = resolveTheme(theme);
  const hex = THEME_HEX[resolved];
  try {
    tg.setHeaderColor?.(hex);
    tg.setBackgroundColor?.(hex);
  } catch {
    // Ignore unsupported Telegram client versions
  }
}

export function hapticTap(style: 'light' | 'medium' | 'heavy' = 'light'): void {
  try {
    window.Telegram?.WebApp?.HapticFeedback?.impactOccurred(style);
  } catch {
    // Ignore outside Telegram
  }
}

export function hapticNotify(type: 'success' | 'warning' | 'error' = 'success'): void {
  try {
    window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred(type);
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
