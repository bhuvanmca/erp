import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

dayjs.extend(relativeTime);

export const bytes = (n: number | null | undefined) => {
  if (n == null) return '—';
  if (n >= 1024 ** 3) return `${(n / 1024 ** 3).toFixed(1)} GB`;
  if (n >= 1024 ** 2) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
};

export const ago = (d: string | Date | null | undefined) => (d ? dayjs(d).fromNow() : '—');

export const duration = (sec: number) => {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
};

export const hoursSince = (d: string | Date | null | undefined) => (d ? dayjs().diff(dayjs(d), 'hour', true) : Infinity);

/** Status colour for a dashboard tile. */
export type Level = 'ok' | 'warn' | 'bad';
export const LEVEL_COLOR: Record<Level, string> = { ok: '#16a34a', warn: '#d97706', bad: '#dc2626' };
