import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button, Input, Select, Table } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { api, type Paged } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader, StatusTag } from '../../components/common';
import { date, inr } from '../../lib/format';
import { PO_STATUSES, options } from '../../lib/labels';

export default function POList() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string[]>([]);
  const list = useQuery({
    queryKey: ['/purchase-orders', { page, q, status }],
    queryFn: async () => (await api.get<Paged<any>>('/purchase-orders', { params: { page, q, status: status.join(',') || undefined } })).data,
    placeholderData: (p) => p,
  });
  return (
    <>
      <PageHeader
        title="Purchase orders"
        extra={
          <>
            <Select mode="multiple" allowClear placeholder="Status" style={{ minWidth: 180 }} value={status} onChange={(v) => { setPage(1); setStatus(v); }} options={options(PO_STATUSES)} />
            <Input.Search allowClear placeholder="PO number, supplier" onSearch={(v) => { setPage(1); setQ(v); }} style={{ width: 220 }} />
            {can('purchase:write') && (
              <Button type="primary" icon={<PlusOutlined />} onClick={() => navigate('/purchase-orders/new')}>
                New PO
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
        onRow={(r) => ({ onClick: () => navigate(`/purchase-orders/${r.id}`), style: { cursor: 'pointer' } })}
        pagination={{ current: page, total: list.data?.total, pageSize: 20, onChange: setPage, showSizeChanger: false }}
        columns={[
          { title: 'No.', dataIndex: 'number', render: (v, r) => <Link to={`/purchase-orders/${r.id}`}>{v}</Link> },
          { title: 'Date', dataIndex: 'orderDate', render: date },
          { title: 'Supplier', render: (_, r) => r.supplier?.name },
          { title: 'Deliver to', render: (_, r) => r.warehouse?.name },
          { title: 'Expected', dataIndex: 'expectedDate', render: date },
          { title: 'Amount', dataIndex: 'grandTotal', align: 'right', render: inr },
          { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> },
        ]}
      />
    </>
  );
}
