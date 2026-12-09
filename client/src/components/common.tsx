import { useState, type ReactNode } from 'react';
import { Select, Space, Tag, Typography, type SelectProps } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { api, type Paged } from '../api/client';
import { label, STATUS_COLORS } from '../lib/labels';
import { STATES } from '../lib/states';

export const StatusTag = ({ value }: { value?: string | null }) =>
  value ? <Tag color={STATUS_COLORS[value] ?? 'default'}>{label(value)}</Tag> : null;

/** Page title with action buttons. Without a title (a page shown inside another), only the actions show. */
export function PageHeader({ title, extra, sub }: { title?: ReactNode; extra?: ReactNode; sub?: ReactNode }) {
  if (!title && !extra) return null;
  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
      <div>
        {title && (
          <Typography.Title level={4} style={{ margin: 0 }}>
            {title}
          </Typography.Title>
        )}
        {sub && <Typography.Text type="secondary">{sub}</Typography.Text>}
      </div>
      {extra && <Space wrap>{extra}</Space>}
    </div>
  );
}

type RemoteProps = Omit<SelectProps, 'options' | 'onSearch'> & {
  endpoint: string;
  params?: Record<string, unknown>;
  /** builds the option label from a row */
  toLabel?: (row: any) => ReactNode;
  /** receives the full row when the value changes */
  onPick?: (row: any) => void;
  /** the currently selected row, so its label shows before any search */
  initial?: any;
};

/** Searchable select backed by a paged list endpoint (?q=). */
export function RemoteSelect({ endpoint, params, toLabel = (r) => r.name, onPick, onChange, initial, ...rest }: RemoteProps) {
  const [q, setQ] = useState('');
  const { data, isFetching } = useQuery({
    queryKey: [endpoint, 'select', q, params],
    queryFn: async () => (await api.get<Paged<any>>(endpoint, { params: { q, pageSize: 50, ...params } })).data.data,
    staleTime: 30_000,
  });
  return (
    <Select
      showSearch
      allowClear
      filterOption={false}
      onSearch={setQ}
      loading={isFetching}
      placeholder="Search…"
      options={[...(initial && !(data ?? []).some((r) => r.id === initial.id) ? [initial] : []), ...(data ?? [])].map((r) => ({
        value: r.id,
        label: toLabel(r),
        row: r,
      }))}
      {...rest}
      onChange={(v, opt) => {
        onChange?.(v, opt);
        onPick?.((opt as { row?: unknown } | undefined)?.row);
      }}
    />
  );
}

export const CustomerSelect = (p: Omit<RemoteProps, 'endpoint'>) => (
  <RemoteSelect endpoint="/customers" toLabel={(c) => `${c.name} · ${c.phone}`} {...p} />
);
export const SupplierSelect = (p: Omit<RemoteProps, 'endpoint'>) => (
  <RemoteSelect endpoint="/suppliers" params={{ active: true }} {...p} />
);
export const ProductSelect = (p: Omit<RemoteProps, 'endpoint'>) => (
  <RemoteSelect endpoint="/products" toLabel={(r) => `${r.sku} · ${r.name}`} {...p} params={{ active: true, ...p.params }} />
);
export const CategorySelect = (p: Omit<RemoteProps, 'endpoint'>) => <RemoteSelect endpoint="/categories" params={{ active: true }} {...p} />;

export function WarehouseSelect(p: SelectProps) {
  const { data } = useQuery({
    queryKey: ['/warehouses', 'all'],
    queryFn: async () => (await api.get<Paged<any>>('/warehouses', { params: { active: true, pageSize: 200 } })).data.data,
    staleTime: 60_000,
  });
  return <Select placeholder="Warehouse" options={(data ?? []).map((w) => ({ value: w.id, label: w.name }))} {...p} />;
}

export function UserSelect(p: SelectProps) {
  const { data } = useQuery({
    queryKey: ['/users/options'],
    queryFn: async () => (await api.get<any[]>('/users/options')).data,
    staleTime: 60_000,
  });
  return (
    <Select
      allowClear
      showSearch
      optionFilterProp="label"
      placeholder="Select person"
      options={(data ?? []).map((u) => ({ value: u.id, label: `${u.name} (${u.roleName})` }))}
      {...p}
    />
  );
}

export const StateSelect = (p: SelectProps) => (
  <Select showSearch optionFilterProp="label" placeholder="State" options={STATES.map((s) => ({ value: s.code, label: `${s.name} (${s.code})` }))} {...p} />
);
