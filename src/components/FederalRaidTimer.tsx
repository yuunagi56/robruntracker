import { useEffect, useMemo, useState } from 'react';
import { Clock } from 'lucide-react';
import { hapticTap } from '../utils/telegram';

const STORAGE_SERVER_KEY = 'robrun_server_cycle_v1';
const CYCLE_EVENT = 'robrun_server_cycle_updated';

interface ServerConfig {
  region: 'EU' | 'US';
  ageDays: number;
}

function readServerConfig(): ServerConfig {
  try {
    const saved = localStorage.getItem(STORAGE_SERVER_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as Partial<ServerConfig>;
      if (
        (parsed.region === 'EU' || parsed.region === 'US') &&
        typeof parsed.ageDays === 'number'
      ) {
        return { region: parsed.region, ageDays: Math.min(6, Math.max(0, parsed.ageDays)) };
      }
    }
  } catch {
    // ignore
  }
  return { region: 'EU', ageDays: 2 };
}

function getNextFederalRaidUtc(region: 'EU' | 'US', ageDays: number, now: Date): Date {
  const openHourUtc = region === 'EU' ? 17 : 1;
  const openDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), openHourUtc, 0, 0)
  );
  if (openDate.getTime() > now.getTime()) {
    openDate.setUTCDate(openDate.getUTCDate() - 1);
  }
  openDate.setUTCDate(openDate.getUTCDate() - ageDays);
  return new Date(openDate.getTime() + 7 * 24 * 60 * 60 * 1000);
}

function formatCountdown(ms: number): string {
  if (ms <= 0) return 'Идёт облава';
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const hh = String(h).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return d > 0 ? `${d}д ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`;
}

function formatHeaderCountdown(ms: number): string {
  if (ms <= 0) return 'Облава';
  const totalSec = Math.floor(ms / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const hh = String(h).padStart(2, '0');
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return d > 0 ? `${d}д ${hh}:${mm}` : `${hh}:${mm}:${ss}`;
}

interface FederalRaidTimerProps {
  variant?: 'header' | 'full';
  onOpenSettings?: () => void;
}

export function FederalRaidTimer({ variant = 'full', onOpenSettings }: FederalRaidTimerProps) {
  const [config, setConfig] = useState<ServerConfig>(readServerConfig);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onSync = () => setConfig(readServerConfig());
    window.addEventListener(CYCLE_EVENT, onSync);
    window.addEventListener('storage', onSync);
    return () => {
      window.removeEventListener(CYCLE_EVENT, onSync);
      window.removeEventListener('storage', onSync);
    };
  }, []);

  const updateConfig = (next: ServerConfig) => {
    setConfig(next);
    try {
      localStorage.setItem(STORAGE_SERVER_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(CYCLE_EVENT));
    } catch {
      // ignore
    }
  };

  const wipeDate = useMemo(
    () => getNextFederalRaidUtc(config.region, config.ageDays, now),
    [config.region, config.ageDays, now]
  );
  const msLeft = wipeDate.getTime() - now.getTime();
  const isUrgent = msLeft > 0 && msLeft < 24 * 60 * 60 * 1000;

  if (variant === 'header') {
    return (
      <button
        type="button"
        onClick={() => {
          hapticTap('light');
          onOpenSettings?.();
        }}
        aria-label={`Federal Raid через ${formatHeaderCountdown(msLeft)}, сервер ${config.region}. Открыть настройки`}
        className="h-9 px-2 sm:px-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] inline-flex items-center gap-1 sm:gap-1.5 max-w-full min-w-0 transition-colors"
      >
        <Clock
          className="w-3.5 h-3.5 shrink-0"
          style={{ color: isUrgent ? 'var(--danger)' : 'var(--ink-secondary)' }}
        />
        <span
          className="font-mono-num text-[11px] sm:text-xs font-semibold whitespace-nowrap truncate"
          style={{ color: isUrgent ? 'var(--danger)' : 'var(--ink)' }}
        >
          {formatHeaderCountdown(msLeft)}
        </span>
        <span className="text-[10.5px] sm:text-[11px] font-medium text-[var(--ink-muted)] whitespace-nowrap shrink-0">
          · {config.region}
        </span>
      </button>
    );
  }

  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ink)]">
            <Clock className="w-4 h-4 text-[var(--ink-secondary)]" />
            Federal Raid (вайп)
          </div>
          <p className="text-xs text-[var(--ink-muted)] mt-0.5">
            Цикл 7 дней · EU 17:00 UTC · East US 01:00 UTC
          </p>
        </div>
        <div className="text-right shrink-0">
          <div
            className="font-display text-2xl font-bold font-mono-num leading-none"
            style={{ color: isUrgent ? 'var(--danger)' : 'var(--ink)' }}
          >
            {formatCountdown(msLeft)}
          </div>
          <div className="text-[11px] text-[var(--ink-muted)] font-mono-num mt-1">
            {wipeDate.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}{' '}
            {wipeDate.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <div className="grid grid-cols-2 p-1 rounded-xl border border-[var(--border)] bg-[var(--bg)]">
          {(['EU', 'US'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => {
                hapticTap('light');
                updateConfig({ ...config, region: r });
              }}
              className={`min-h-[38px] rounded-lg text-xs font-semibold transition-colors ${
                config.region === r
                  ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                  : 'text-[var(--ink-secondary)]'
              }`}
            >
              {r === 'EU' ? 'EU 17:00' : 'US 01:00'}
            </button>
          ))}
        </div>

        <select
          aria-label="Возраст сервера"
          value={config.ageDays}
          onChange={(e) => {
            hapticTap('light');
            updateConfig({ ...config, ageDays: Number(e.target.value) });
          }}
          className="min-h-[44px] rounded-xl border border-[var(--border)] bg-[var(--bg)] px-2.5 text-xs font-medium text-[var(--ink)]"
        >
          <option value={0}>День 1 (сегодня)</option>
          <option value={1}>День 2 (−1 дн.)</option>
          <option value={2}>День 3 (−2 дн.)</option>
          <option value={3}>День 4 (−3 дн.)</option>
          <option value={4}>День 5 (−4 дн.)</option>
          <option value={5}>День 6 (−5 дн.)</option>
          <option value={6}>День 7 (финал)</option>
        </select>
      </div>
    </div>
  );
}
