import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Input, Progress, Segmented, Select, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { ClockCircleOutlined, WarningFilled } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader, StatusTag } from '../../components/common';
import { date } from '../../lib/format';
import { ORDER_STATUSES, options } from '../../lib/labels';
import { useFilterPageReset, useViewFilter } from '../../lib/viewFilter';
import { StageCell, StagePanel, type Stage, type StepSummary } from './StagePanel';

interface Row {
  id: number;
  number: string;
  orderDate: string;
  status: string;
  customer: { name: string; city: string | null };
  steps: Record<number, StepSummary>;
  progress: { done: number; total: number; currentStageId: number | null; lastActivityAt: string; idleDays: number; stuck: boolean };
}

/** Where each order is in its execution, with a panel per stage for dates, notes and photos. */
export default function Execution() {
  const { can } = useAuth();
  const editable = can('execution:write');
  const [page, setPage] = useState(1);
  const vf = useViewFilter();
  useFilterPageReset(setPage);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string[]>([]);
  const [stageId, setStageId] = useState<number | undefined>();
  const [show, setShow] = useState<'all' | 'stuck'>('all');
  const [open, setOpen] = useState<{ orderId: number; number: string; stage: Stage } | null>(null);

  const params = { page, q: q || undefined, status: status.join(',') || undefined, stageId, stuck: show === 'stuck' || undefined, ...vf.params };
  const list = useQuery({
    queryKey: ['/execution', 'orders', params],
    queryFn: async () => (await api.get('/execution/orders', { params })).data as { stages: Stage[]; data: Row[]; total: number; counts: { stuck: number; complete: number } },
    placeholderData: (p) => p,
  });
  const stages = list.data?.stages ?? [];
  const stageName = (id: number | null) => stages.find((s) => s.id === id)?.name;
  const reset = <T,>(set: (v: T) => void) => (v: T) => {
    setPage(1);
    set(v);
  };

  return (
    <>
      <PageHeader
        title="Execution"
        sub={list.data ? `${list.data.counts.stuck} stuck · ${list.data.counts.complete} complete` : undefined}
        extra={
          <>
            <Segmented
              value={show}
              onChange={(v) => reset(setShow)(v as 'all' | 'stuck')}
              options={[
                { value: 'all', label: 'All orders' },
                { value: 'stuck', label: <Space size={4}><WarningFilled style={{ color: '#e09a00' }} />Stuck 7+ days</Space> },
              ]}
            />
            <Select allowClear placeholder="Current stage" style={{ width: 170 }} value={stageId} onChange={reset(setStageId)} options={stages.map((s) => ({ value: s.id, label: s.name }))} />
            <Select mode="multiple" allowClear placeholder="Status (all but cancelled)" style={{ minWidth: 200 }} value={status} onChange={reset(setStatus)} options={options(ORDER_STATUSES)} />
            <Input.Search allowClear placeholder="Order no., customer, phone" onSearch={reset(setQ)} style={{ width: 230 }} />
          </>
        }
      />
      <Table
        rowKey="id"
        loading={list.isFetching}
        dataSource={list.data?.data}
        scroll={{ x: 'max-content' }}
        pagination={{ current: page, total: list.data?.total, pageSize: 20, onChange: setPage, showSizeChanger: false }}
        columns={[
          {
            title: 'Order',
            fixed: 'left' as const,
            render: (_: unknown, r: Row) => (
              <div>
                <Link to={`/orders/${r.id}`}>{r.number}</Link>
                <div style={{ fontSize: 12, color: '#666666' }}>{r.customer.name}</div>
              </div>
            ),
          },
          { title: 'Status', dataIndex: 'status', render: (v: string) => <StatusTag value={v} /> },
          {
            title: 'Progress',
            width: 190,
            render: (_: unknown, r: Row) => {
              const p = r.progress;
              const complete = p.currentStageId === null;
              return (
                <div style={{ minWidth: 160 }}>
                  <Progress
                    percent={p.total ? Math.round((p.done / p.total) * 100) : 0}
                    size="small"
                    strokeColor={complete ? '#0aac23' : p.stuck ? '#fbb315' : undefined}
                    format={() => `${p.done}/${p.total}`}
                  />
                  <div style={{ fontSize: 12, color: '#666666' }}>{complete ? 'All stages done' : `Next: ${stageName(p.currentStageId) ?? ''}`}</div>
                </div>
              );
            },
          },
          {
            title: 'Last moved',
            render: (_: unknown, r: Row) => (
              <Tooltip title={`Last stage done or order date: ${date(r.progress.lastActivityAt)}`}>
                {r.progress.stuck ? (
                  <Tag color="orange" icon={<WarningFilled />}>Stuck {r.progress.idleDays} days</Tag>
                ) : (
                  <Typography.Text type="secondary">
                    <ClockCircleOutlined /> {r.progress.idleDays === 0 ? 'today' : `${r.progress.idleDays} days ago`}
                  </Typography.Text>
                )}
              </Tooltip>
            ),
          },
          ...stages.map((s) => ({
            title: s.name,
            key: `stage-${s.id}`,
            align: 'center' as const,
            render: (_: unknown, r: Row) => <StageCell step={r.steps[s.id]} onOpen={() => setOpen({ orderId: r.id, number: r.number, stage: s })} />,
          })),
        ]}
      />
      {open && <StagePanel orderId={open.orderId} orderNumber={open.number} stage={open.stage} editable={editable} onClose={() => setOpen(null)} />}
    </>
  );
}
