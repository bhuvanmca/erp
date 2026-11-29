import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { App, Button, Form, Input, InputNumber, Modal, Radio, Space, Switch, Table, Tag, Typography } from 'antd';
import { SwapOutlined, ToolOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { CategorySelect, PageHeader, ProductSelect, WarehouseSelect } from '../../components/common';
import { inr, qty } from '../../lib/format';
import { SerialPicker } from '../orders/OrderDetail';

type Mode = 'adjust' | 'transfer';

function StockActionModal({ mode, onClose }: { mode: Mode | null; onClose: () => void }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm();
  const [product, setProduct] = useState<any | null>(null);
  const direction = Form.useWatch('direction', form) ?? 'in';
  const fromWh = Form.useWatch(mode === 'transfer' ? 'fromWarehouseId' : 'warehouseId', form);

  const save = useMutation({
    mutationFn: async (v: any) => {
      const serialized = product?.isSerialized;
      if (mode === 'adjust') {
        const serials: string[] = serialized
          ? direction === 'in'
            ? String(v.newSerials ?? '').split(/[\s,]+/).filter(Boolean)
            : (v.serials ?? [])
          : [];
        const amount = serialized ? serials.length : v.qty;
        return api.post('/inventory/adjust', {
          productId: v.productId,
          warehouseId: v.warehouseId,
          qty: direction === 'in' ? amount : -amount,
          note: v.note,
          serials: serialized ? serials : undefined,
        });
      }
      const serials: string[] = serialized ? (v.serials ?? []) : [];
      return api.post('/inventory/transfer', {
        productId: v.productId,
        fromWarehouseId: v.fromWarehouseId,
        toWarehouseId: v.toWarehouseId,
        qty: serialized ? serials.length : v.qty,
        note: v.note,
        serials: serialized ? serials : undefined,
      });
    },
    onSuccess: () => {
      message.success('Stock updated');
      qc.invalidateQueries({ queryKey: ['/inventory'] });
      form.resetFields();
      setProduct(null);
      onClose();
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const serialized = product?.isSerialized;
  return (
    <Modal
      title={mode === 'adjust' ? 'Stock adjustment' : 'Transfer between warehouses'}
      open={!!mode}
      onCancel={onClose}
      onOk={() => form.submit()}
      confirmLoading={save.isPending}
      destroyOnClose
      width={620}
    >
      <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)} initialValues={{ direction: 'in' }} preserve={false}>
        <Form.Item name="productId" label="Product" rules={[{ required: true }]}>
          <ProductSelect params={{ type: 'GOODS' }} onPick={setProduct} />
        </Form.Item>
        {mode === 'adjust' ? (
          <>
            <Form.Item name="warehouseId" label="Warehouse" rules={[{ required: true }]}>
              <WarehouseSelect />
            </Form.Item>
            <Form.Item name="direction" label="Adjustment">
              <Radio.Group
                options={[
                  { value: 'in', label: 'Add (found, opening stock)' },
                  { value: 'out', label: 'Remove (damaged, lost)' },
                ]}
              />
            </Form.Item>
          </>
        ) : (
          <Space.Compact block>
            <Form.Item name="fromWarehouseId" label="From" rules={[{ required: true }]} style={{ flex: 1 }}>
              <WarehouseSelect />
            </Form.Item>
            <Form.Item name="toWarehouseId" label="To" rules={[{ required: true }]} style={{ flex: 1 }}>
              <WarehouseSelect />
            </Form.Item>
          </Space.Compact>
        )}
        {serialized ? (
          mode === 'adjust' && direction === 'in' ? (
            <Form.Item name="newSerials" label="Serial numbers (one per line or comma-separated)" rules={[{ required: true }]}>
              <Input.TextArea rows={4} />
            </Form.Item>
          ) : (
            <Form.Item name="serials" label="Serial numbers" rules={[{ required: true }]}>
              <SerialPicker productId={product.id} warehouseId={fromWh} />
            </Form.Item>
          )
        ) : (
          <Form.Item name="qty" label={`Quantity${product ? ` (${product.unit})` : ''}`} rules={[{ required: true }]}>
            <InputNumber min={0.001} style={{ width: 200 }} />
          </Form.Item>
        )}
        <Form.Item name="note" label="Reason / note" rules={mode === 'adjust' ? [{ required: true, min: 3 }] : []}>
          <Input />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export default function Stock() {
  const { can } = useAuth();
  const [params] = useSearchParams();
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [warehouseId, setWarehouseId] = useState<number | undefined>();
  const [categoryId, setCategoryId] = useState<number | undefined>();
  const [lowOnly, setLowOnly] = useState(params.get('low') === '1');
  const [mode, setMode] = useState<Mode | null>(null);

  const list = useQuery({
    queryKey: ['/inventory', 'stock', { page, q, warehouseId, categoryId, lowOnly }],
    queryFn: async () => (await api.get('/inventory/stock', { params: { page, q, warehouseId, categoryId, lowOnly: lowOnly || undefined } })).data,
    placeholderData: (p) => p,
  });

  return (
    <>
      <PageHeader
        title="Stock"
        sub={list.data ? `Value at purchase price: ${inr(list.data.totalValue)}` : undefined}
        extra={
          <>
            <span>
              Low stock only <Switch size="small" checked={lowOnly} onChange={(v) => { setPage(1); setLowOnly(v); }} />
            </span>
            <WarehouseSelect allowClear placeholder="All warehouses" style={{ width: 180 }} value={warehouseId} onChange={(v) => { setPage(1); setWarehouseId(v); }} />
            <CategorySelect placeholder="All categories" style={{ width: 180 }} value={categoryId} onChange={(v) => { setPage(1); setCategoryId(v as number); }} />
            <Input.Search allowClear placeholder="Product, SKU, brand" onSearch={(v) => { setPage(1); setQ(v); }} style={{ width: 200 }} />
            {can('inventory:write') && (
              <>
                <Button icon={<ToolOutlined />} onClick={() => setMode('adjust')}>Adjust</Button>
                <Button icon={<SwapOutlined />} onClick={() => setMode('transfer')}>Transfer</Button>
              </>
            )}
          </>
        }
      />
      <Table
        rowKey="productId"
        loading={list.isFetching}
        dataSource={list.data?.data}
        scroll={{ x: 'max-content' }}
        pagination={{ current: page, total: list.data?.total, pageSize: 20, onChange: setPage, showSizeChanger: false }}
        columns={[
          { title: 'SKU', dataIndex: 'sku' },
          { title: 'Product', dataIndex: 'name' },
          { title: 'Category', dataIndex: 'category' },
          {
            title: 'By warehouse',
            render: (_, r: any) => (
              <Space size={4} wrap>
                {r.warehouses.map((w: any) => (
                  <Tag key={w.warehouseId}>
                    {w.name}: {qty(w.qty)}
                  </Tag>
                ))}
              </Space>
            ),
          },
          {
            title: 'On hand',
            align: 'right',
            render: (_, r: any) => (
              <Typography.Text strong type={r.low ? 'danger' : undefined}>
                {qty(r.total)} {r.unit}
              </Typography.Text>
            ),
          },
          { title: 'Reorder at', dataIndex: 'reorderLevel', align: 'right', render: (v) => (v ? qty(v) : '') },
          { title: 'Value', dataIndex: 'value', align: 'right', render: inr },
          {
            title: '',
            render: (_, r: any) => (
              <Space size={0}>
                <Link to={`/inventory/movements?productId=${r.productId}`}>Ledger</Link>
                {r.isSerialized && (
                  <>
                    <span style={{ margin: '0 6px', color: '#ccc' }}>|</span>
                    <Link to={`/inventory/serials?productId=${r.productId}`}>Serials</Link>
                  </>
                )}
              </Space>
            ),
          },
        ]}
      />
      <StockActionModal mode={mode} onClose={() => setMode(null)} />
    </>
  );
}

