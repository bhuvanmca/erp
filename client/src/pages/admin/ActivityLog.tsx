import { useState } from 'react';
import { Link } from 'react-router-dom';
import { DatePicker, Input, Select, Space, Table, Tag, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import type { Dayjs } from 'dayjs';
import { api, type Paged } from '../../api/client';
import { UserSelect } from '../../components/common';
import { dateTime } from '../../lib/format';

const ACTION_COLORS: Record<string, string> = {
  CREATE: 'green',
  UPDATE: 'blue',
  DELETE: 'red',
  STATUS: 'purple',
  LOGIN: 'default',
  ADMIN_DELETE: 'volcano',
  ADMIN_STATUS: 'magenta',
};

/** Pages a logged record can be opened at. */
const RECORD_LINKS: Record<string, string> = {
  Lead: '/leads',
  Quotation: '/quotations',
  SalesOrder: '/orders',
  PurchaseOrder: '/purchase-orders',
};

/** A one-line summary of a log entry's data; the full JSON shows when the row is expanded. */
function summary(data: unknown): string {
  if (!data || typeof data !== 'object') return '';
  return Object.entries(data as Record<string, unknown>)
    .filter(([, v]) => v != null && typeof v !== 'object')
    .slice(0, 4)
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(' · ');
}

/** Who did what and when, from the audit log. */
export default function ActivityLog() {
  const [page, setPage] = useState(1);
  const [userId, setUserId] = useState<number | undefined>();
  const [entity, setEntity] = useState<string | undefined>();
  const [action, setAction] = useState<string | undefined>();
  const [q, setQ] = useState('');
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const filters = {
    userId,
    entity,
    action,
    q: q || undefined,
    from: range?.[0]?.startOf('day').toISOString(),
    to: range?.[1]?.endOf('day').toISOString(),
  };
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    setPage(1);
    set(v);
  };

  const facets = useQuery({ queryKey: ['/admin/audit/facets'], queryFn: async () => (await api.get('/admin/audit/facets')).data });
  const list = useQuery({
    queryKey: ['/admin/audit', { page, ...filters }],
    queryFn: async () => (await api.get<Paged<any>>('/admin/audit', { params: { page, pageSize: 50, ...filters } })).data,
    placeholderData: (p) => p,
  });

  return (
    <>
      <Space wrap style={{ marginBottom: 12 }}>
        <UserSelect allowClear placeholder="Any user" style={{ width: 180 }} value={userId} onChange={reset(setUserId)} />
        <Select allowClear placeholder="Any record type" style={{ width: 170 }} value={entity} onChange={reset(setEntity)} options={(facets.data?.entities ?? []).map((e: string) => ({ value: e, label: e }))} />
        <Select allowClear placeholder="Any action" style={{ width: 160 }} value={action} onChange={reset(setAction)} options={(facets.data?.actions ?? []).map((a: string) => ({ value: a, label: a }))} />
        <DatePicker.RangePicker format="DD MMM YYYY" value={range} onChange={reset(setRange)} />
        <Input.Search allowClear placeholder="Record id" style={{ width: 140 }} onSearch={reset(setQ)} />
      </Space>
      <Table
        rowKey="id"
        size="small"
        loading={list.isFetching}
        dataSource={list.data?.data}
        scroll={{ x: 'max-content' }}
        pagination={{ current: page, total: list.data?.total, pageSize: 50, onChange: setPage, showSizeChanger: false }}
        expandable={{
          rowExpandable: (r) => r.data != null,
          expandedRowRender: (r) => <pre style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>{JSON.stringify(r.data, null, 2)}</pre>,
        }}
        columns={[
          { title: 'When', dataIndex: 'createdAt', render: dateTime, width: 170 },
          { title: 'User', render: (_, r) => r.user?.name ?? '—' },
          { title: 'Action', dataIndex: 'action', render: (v) => <Tag color={ACTION_COLORS[v]}>{v}</Tag> },
          {
            title: 'Record',
            render: (_, r) => {
              const base = RECORD_LINKS[r.entity];
              const text = `${r.entity}${r.entityId ? ` #${r.entityId}` : ''}`;
              // Deleted records have no page to open.
              return base && r.entityId && r.action !== 'ADMIN_DELETE' && r.action !== 'DELETE' ? <Link to={`${base}/${r.entityId}`}>{text}</Link> : text;
            },
          },
          { title: 'Details', render: (_, r) => <Typography.Text type="secondary">{summary(r.data)}</Typography.Text> },
        ]}
      />
    </>
  );
}
