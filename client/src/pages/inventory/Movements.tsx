import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { DatePicker, Select, Table, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import type { Dayjs } from 'dayjs';
import { api, type Paged } from '../../api/client';
import { PageHeader, ProductSelect, StatusTag, WarehouseSelect } from '../../components/common';
import { dateTime, qty } from '../../lib/format';
import { options } from '../../lib/labels';

const TYPES = ['RECEIPT', 'ISSUE', 'ADJUSTMENT', 'TRANSFER_IN', 'TRANSFER_OUT', 'RETURN'];

export default function Movements() {
  const [params] = useSearchParams();
  const [page, setPage] = useState(1);
  const [productId, setProductId] = useState<number | undefined>(params.get('productId') ? Number(params.get('productId')) : undefined);
  const [warehouseId, setWarehouseId] = useState<number | undefined>();
  const [type, setType] = useState<string | undefined>();
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);

  const list = useQuery({
    queryKey: ['/inventory', 'movements', { page, productId, warehouseId, type, range: range?.map((d) => d?.format('YYYY-MM-DD')) }],
    queryFn: async () =>
      (
        await api.get<Paged<any>>('/inventory/movements', {
          params: { page, pageSize: 50, productId, warehouseId, type, from: range?.[0]?.format('YYYY-MM-DD'), to: range?.[1]?.format('YYYY-MM-DD') },
        })
      ).data,
    placeholderData: (p) => p,
  });

  return (
    <>
      <PageHeader
        title="Stock ledger"
        extra={
          <>
            <ProductSelect style={{ width: 260 }} placeholder="All products" value={productId} onChange={(v) => { setPage(1); setProductId(v as number); }} params={{ type: 'GOODS' }} />
            <WarehouseSelect allowClear placeholder="All warehouses" style={{ width: 170 }} value={warehouseId} onChange={(v) => { setPage(1); setWarehouseId(v); }} />
            <Select allowClear placeholder="Type" style={{ width: 150 }} value={type} onChange={(v) => { setPage(1); setType(v); }} options={options(TYPES)} />
            <DatePicker.RangePicker format="DD MMM YY" value={range} onChange={(v) => { setPage(1); setRange(v); }} />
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
          { title: 'When', dataIndex: 'createdAt', render: dateTime },
          { title: 'Product', render: (_, r) => `${r.product.sku} · ${r.product.name}` },
          { title: 'Warehouse', render: (_, r) => r.warehouse.name },
          { title: 'Type', dataIndex: 'type', render: (v) => <StatusTag value={v} /> },
          {
            title: 'Qty',
            align: 'right',
            render: (_, r) => (
              <Typography.Text type={Number(r.qty) < 0 ? 'danger' : 'success'}>
                {Number(r.qty) > 0 ? '+' : ''}
                {qty(r.qty)} {r.product.unit}
              </Typography.Text>
            ),
          },
          { title: 'Balance', dataIndex: 'balanceAfter', align: 'right', render: qty },
          { title: 'Reference / note', render: (_, r) => r.note },
        ]}
      />
    </>
  );
}
