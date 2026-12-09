import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Input, Select, Table } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { api, type Paged } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader, StatusTag } from '../../components/common';
import { date } from '../../lib/format';
import { ORDER_STATUSES, options } from '../../lib/labels';
import { STAGES, StageCheckbox } from './StageCheckbox';
import { useFilterPageReset, useViewFilter } from '../../lib/viewFilter';

/** All sales orders with a tick box for each Execution stage. */
export default function Execution() {
  const { can } = useAuth();
  const editable = can('execution:write');
  const [page, setPage] = useState(1);
  const vf = useViewFilter();
  useFilterPageReset(setPage);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string[]>([]);

  const list = useQuery({
    queryKey: ['/execution', 'orders', { page, q, status, ...vf.params }],
    queryFn: async () =>
      (await api.get<Paged<any>>('/execution/orders', { params: { page, q, status: status.join(',') || undefined, ...vf.params } })).data,
    placeholderData: (p) => p,
  });

  return (
    <>
      <PageHeader
        title="Execution"
        extra={
          <>
            <Select mode="multiple" allowClear placeholder="Status (all but cancelled)" style={{ minWidth: 220 }} value={status} onChange={(v) => { setPage(1); setStatus(v); }} options={options(ORDER_STATUSES)} />
            <Input.Search allowClear placeholder="Order no., customer, phone" onSearch={(v) => { setPage(1); setQ(v); }} style={{ width: 240 }} />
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
          { title: 'Order', dataIndex: 'number', render: (v, r) => <Link to={`/orders/${r.id}`}>{v}</Link> },
          { title: 'Date', dataIndex: 'orderDate', render: date },
          { title: 'Customer', render: (_, r) => r.customer?.name },
          { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> },
          ...STAGES.map(({ stage, label }) => ({
            title: label,
            key: stage,
            align: 'center' as const,
            render: (_: unknown, r: any) => <StageCheckbox orderId={r.id} stage={stage} doneAt={r.stages[stage]} editable={editable} />,
          })),
        ]}
      />
    </>
  );
}
