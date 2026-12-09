import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Button, Input, Select, Table } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { api, type Paged } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader, StatusTag } from '../../components/common';
import { date, inr } from '../../lib/format';
import { QUOTE_STATUSES, options } from '../../lib/labels';
import { useFilterPageReset, useViewFilter } from '../../lib/viewFilter';

export default function QuotationList() {
  const { can, hasFeature } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [page, setPage] = useState(1);
  const vf = useViewFilter();
  useFilterPageReset(setPage);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string[]>(params.get('status')?.split(',') ?? []);
  const solar = hasFeature('solar');

  const list = useQuery({
    queryKey: ['/quotations', { page, q, status, ...vf.params }],
    queryFn: async () => (await api.get<Paged<any>>('/quotations', { params: { page, q, status: status.join(',') || undefined, ...vf.params } })).data,
    placeholderData: (p) => p,
  });

  return (
    <>
      <PageHeader
        title="Quotations"
        extra={
          <>
            <Select mode="multiple" allowClear placeholder="Status" style={{ minWidth: 180 }} value={status} onChange={(v) => { setPage(1); setStatus(v); }} options={options(QUOTE_STATUSES)} />
            <Input.Search allowClear placeholder="Number, customer, phone" onSearch={(v) => { setPage(1); setQ(v); }} style={{ width: 230 }} />
            {can('quotations:write') && (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/quotations/new')}>
                New quotation
              </Button>
            )}
          </>
        }
      />
      <Table
        rowKey="id"
        loading={list.isFetching}
        dataSource={list.data?.data}
        scroll={{ x: 'max-content' }}
        onRow={(r) => ({ onClick: () => navigate(`/quotations/${r.id}`), style: { cursor: 'pointer' } })}
        pagination={{ current: page, total: list.data?.total, pageSize: 20, onChange: setPage, showSizeChanger: false }}
        columns={[
          { title: 'No.', dataIndex: 'number', render: (v, r) => <Link to={`/quotations/${r.id}`}>{v}</Link> },
          { title: 'Date', dataIndex: 'quoteDate', render: date },
          { title: 'Customer', render: (_, r) => r.customer?.name },
          { title: 'Subject', dataIndex: 'subject', ellipsis: true },
          ...(solar ? [{ title: 'kW', render: (_: unknown, r: any) => (r.solarSystem ? Number(r.solarSystem.systemKw) : '') }] : []),
          { title: 'Amount', dataIndex: 'grandTotal', align: 'right' as const, render: inr },
          { title: 'Valid until', dataIndex: 'validUntil', render: date },
          { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> },
        ]}
      />
    </>
  );
}
