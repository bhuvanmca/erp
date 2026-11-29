import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Input, Select, Table, Tag } from 'antd';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, type Paged } from '../../api/client';
import { PageHeader, ProductSelect, StatusTag, WarehouseSelect } from '../../components/common';
import { date } from '../../lib/format';
import { options } from '../../lib/labels';

const STATUSES = ['IN_STOCK', 'ISSUED', 'INSTALLED', 'RETURNED', 'DEFECTIVE'];

export default function Serials() {
  const [params] = useSearchParams();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string | undefined>();
  const [productId, setProductId] = useState<number | undefined>(params.get('productId') ? Number(params.get('productId')) : undefined);
  const [warehouseId, setWarehouseId] = useState<number | undefined>();

  const list = useQuery({
    queryKey: ['/inventory', 'serials', { page, q, status, productId, warehouseId }],
    queryFn: async () => (await api.get<Paged<any>>('/inventory/serials', { params: { page, pageSize: 50, q, status, productId, warehouseId } })).data,
    placeholderData: (p) => p,
  });

  return (
    <>
      <PageHeader
        title="Serial numbers"
        sub="Look up any panel, inverter or battery by serial for warranty and service"
        extra={
          <>
            <ProductSelect style={{ width: 240 }} placeholder="All products" value={productId} onChange={(v) => { setPage(1); setProductId(v as number); }} />
            <WarehouseSelect allowClear placeholder="Any warehouse" style={{ width: 160 }} value={warehouseId} onChange={(v) => { setPage(1); setWarehouseId(v); }} />
            <Select allowClear placeholder="Status" style={{ width: 140 }} value={status} onChange={(v) => { setPage(1); setStatus(v); }} options={options(STATUSES)} />
            <Input.Search allowClear placeholder="Serial number" onSearch={(v) => { setPage(1); setQ(v); }} style={{ width: 200 }} />
          </>
        }
      />
      <Table
        rowKey="id"
        size="small"
        loading={list.isFetching}
        dataSource={list.data?.data}
        scroll={{ x: 'max-content' }}
        pagination={{ current: page, total: list.data?.total, pageSize: 50, onChange: setPage, showSizeChanger: false }}
        columns={[
          { title: 'Serial', dataIndex: 'serial', render: (v) => <b>{v}</b> },
          { title: 'Product', render: (_, r) => `${r.product.sku} · ${r.product.name}` },
          { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> },
          { title: 'Warehouse', render: (_, r) => r.warehouse?.name },
          {
            title: 'Customer / order',
            render: (_, r) => (r.salesOrder ? <Link to={`/orders/${r.salesOrder.id}`}>{`${r.salesOrder.customer.name} (${r.salesOrder.number})`}</Link> : ''),
          },
          { title: 'Received', render: (_, r) => (r.grnItem ? `${r.grnItem.grn.number}, ${date(r.grnItem.grn.receivedAt)}` : date(r.createdAt)) },
          {
            title: 'Warranty till (approx.)',
            render: (_, r) => {
              if (!r.product.warrantyMonths || !r.salesOrder) return '';
              // Approximation: warranty counted from when the item was issued against the order.
              const until = dayjs(r.updatedAt).add(r.product.warrantyMonths, 'month');
              return <Tag color={until.isAfter(dayjs()) ? 'green' : 'red'}>{until.format('MMM YYYY')}</Tag>;
            },
          },
        ]}
      />
    </>
  );
}
