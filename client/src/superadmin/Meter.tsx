import type { ReactNode } from 'react';
import { Tooltip, Typography } from 'antd';
import { CheckCircleFilled, CloseCircleFilled, ExclamationCircleFilled } from '@ant-design/icons';

/*
 * A meter: one value against its limit, as a horizontal bar. The fill carries the state (good,
 * warning, critical) and the unfilled track is a lighter step of the same hue, so the state reads
 * across the whole bar. The state is always also given as an icon and a word, never colour alone.
 */

export type Status = 'good' | 'warning' | 'critical';

/** Status palette (fixed, never reused for anything else). Tracks are light tints of the same hue. */
export const STATUS: Record<Status, { fill: string; track: string; label: string; icon: ReactNode }> = {
  good: { fill: '#0aac23', track: '#d9f3dd', label: 'Normal', icon: <CheckCircleFilled style={{ color: '#0aac23' }} /> },
  warning: { fill: '#fbb315', track: '#fef0cf', label: 'High', icon: <ExclamationCircleFilled style={{ color: '#e09a00' }} /> },
  critical: { fill: '#dc3c3d', track: '#f8d8d8', label: 'Critical', icon: <CloseCircleFilled style={{ color: '#dc3c3d' }} /> },
};

/** Status of a value given the thresholds where it turns amber and red. */
export const statusOf = (value: number, warnAt: number, criticalAt: number): Status => (value >= criticalAt ? 'critical' : value >= warnAt ? 'warning' : 'good');

interface MeterProps {
  /** Name of the measure, e.g. "CPU temperature". */
  label: ReactNode;
  icon?: ReactNode;
  /** 0–1 share of the bar to fill. */
  ratio: number;
  status: Status;
  /** The figure shown at the right, e.g. "68.7 °C". */
  figure: ReactNode;
  /** Shown on hover: what the bar means and where the limits are. */
  hint?: ReactNode;
  /** Words to use for this meter's states instead of Normal / High / Critical. */
  statusWords?: Partial<Record<Status, string>>;
}

/** One row of a meter list: name and figure above, the bar below, state as icon + word. */
export function Meter({ label, icon, ratio, status, figure, hint, statusWords }: MeterProps) {
  const s = STATUS[status];
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  const row = (
    <div style={{ padding: '10px 0' }} role="meter" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={typeof label === 'string' ? label : undefined}>
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 6 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: '#191919' }}>
          {icon && <span style={{ color: '#666666' }}>{icon}</span>}
          {label}
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, whiteSpace: 'nowrap' }}>
          <Typography.Text strong style={{ fontVariantNumeric: 'tabular-nums' }}>
            {figure}
          </Typography.Text>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: '#666666', minWidth: 70 }}>
            {s.icon}
            {statusWords?.[status] ?? s.label}
          </span>
        </span>
      </div>
      <div style={{ height: 10, borderRadius: 5, background: s.track, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, minWidth: pct > 0 ? 4 : 0, height: '100%', borderRadius: 5, background: s.fill, transition: 'width 0.6s ease' }} />
      </div>
    </div>
  );
  return hint ? (
    <Tooltip title={hint} placement="topLeft">
      {row}
    </Tooltip>
  ) : (
    row
  );
}

/** A thin meter for inside a dashboard tile (no text: the tile carries the figure and state). */
export function MiniMeter({ ratio, status }: { ratio: number; status: Status }) {
  const s = STATUS[status];
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <div style={{ height: 6, borderRadius: 3, background: s.track, overflow: 'hidden', marginTop: 8 }} aria-hidden>
      <div style={{ width: `${pct}%`, minWidth: pct > 0 ? 3 : 0, height: '100%', borderRadius: 3, background: s.fill }} />
    </div>
  );
}
