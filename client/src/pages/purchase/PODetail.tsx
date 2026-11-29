import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { App, Button, Card, Col, DatePicker, Descriptions, Input, InputNumber, Modal, Popconfirm, Row, Space, Spin, Table, Tag } from 'antd';
import { EditOutlined, ImportOutlined, SendOutlined, StopOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs, { type Dayjs } from 'dayjs';
import { api, errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader, StatusTag, WarehouseSelect } from '../../components/common';
import { date, inr, qty } from '../../lib/format';

function ReceiveModal({ po, open, onClose }: { po: any; open: boolean; onClose: () => void }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [warehouseId, setWarehouseId] = useState<number>(po.warehouseId);
  const [billNo, setBillNo] = useState('');
  const [receivedAt, setReceivedAt] = useState<Dayjs>(dayjs());
  const [lines, setLines] = useState<Record<number, { qty?: number; serials?: string }>>({});
  const pending = po.items.filter((i: any) => Number(i.receivedQty) < Number(i.qty));
  const parseSerials = (s?: string) => (s ?? '').split(/[\s,]+/).map((x) => x.trim()).filter(Boolean);

  const receive = useMutation({
    mutationFn: async () => {
      const items = pending
        .map((i: any) => {
          const l = lines[i.id] ?? {};
          const serials = i.product.isSerialized ? parseSerials(l.serials) : undefined;
          const q = i.product.isSerialized ? serials!.length : (l.qty ?? 0);
          return q > 0 ? { poItemId: i.id, qty: q, serials } : null;
        })
        .filter(Boolean);
      if (!items.length) throw new Error('Enter received quantities');
      return api.post(`/purchase-orders/${po.id}/receive`, { warehouseId, supplierBillNo: billNo || null, receivedAt: receivedAt.toISOString(), items });
    },
    onSuccess: () => {
      message.success('Goods received and stock updated');
      qc.invalidateQueries({ queryKey: ['po', po.id] });
      qc.invalidateQueries({ queryKey: ['/purchase-orders'] });
      qc.invalidateQueries({ queryKey: ['/inventory'] });
      setLines({});
      onClose();
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  return (
    <Modal title="Receive goods (GRN)" open={open} onCancel={onClose} width={900} okText="Receive" onOk={() => receive.mutate()} confirmLoading={receive.isPending} destroyOnClose>
      <Space wrap style={{ marginBottom: 12 }}>
        Into <WarehouseSelect style={{ width: 200 }} value={warehouseId} onChange={setWarehouseId} />
        <Input placeholder="Supplier bill / invoice no." value={billNo} onChange={(e) => setBillNo(e.target.value)} style={{ width: 220 }} />
        <DatePicker value={receivedAt} onChange={(d) => d && setReceivedAt(d)} format="DD MMM YYYY" />
      </Space>
      <Table
        size="small"
        rowKey="id"
        pagination={false}
        dataSource={pending}
        columns={[
          { title: 'Product', render: (_, i: any) => i.product.name },
          { title: 'Ordered', render: (_, i: any) => `${qty(i.qty)} ${i.product.unit}` },
          { title: 'Received so far', render: (_, i: any) => qty(i.receivedQty) },
          {
            title: 'Receiving now',
            render: (_, i: any) => {
              const max = Number(i.qty) - Number(i.receivedQty);
              if (i.product.isSerialized) {
                const n = parseSerials(lines[i.id]?.serials).length;
                return (
                  <div>
                    <Input.TextArea
                      rows={2}
                      style={{ width: 300 }}
                      placeholder="Scan or type serial numbers, one per line"
                      value={lines[i.id]?.serials}
                      onChange={(e) => setLines((l) => ({ ...l, [i.id]: { serials: e.target.value } }))}
                    />
                    <div style={{ fontSize: 12, color: n > max ? '#cf1322' : '#888' }}>
                      {n} of max {max}
                    </div>
                  </div>
                );
              }
              return (
                <Space>
                  <InputNumber min={0} max={max} value={lines[i.id]?.qty} onChange={(v) => setLines((l) => ({ ...l, [i.id]: { qty: v ?? 0 } }))} />
                  <Button size="small" type="link" onClick={() => setLines((l) => ({ ...l, [i.id]: { qty: max } }))}>
                    All
                  </Button>
                </Space>
              );
            },
          },
        ]}
      />
    </Modal>
  );
}

export default function PODetail() {
  const id = Number(useParams().id);
  const { can } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [receiveOpen, setReceiveOpen] = useState(false);
  const { data: po, isLoading } = useQuery({ queryKey: ['po', id], queryFn: async () => (await api.get(`/purchase-orders/${id}`)).data });
  const setStatus = useMutation({
    mutationFn: async (status: string) => api.post(`/purchase-orders/${id}/status`, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['po', id] });
      qc.invalidateQueries({ queryKey: ['/purchase-orders'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  if (isLoading || !po) return <Spin />;
  const w = can('purchase:write');

  return (
    <>
      <PageHeader
        title={<Space>Purchase order {po.number} <StatusTag value={po.status} /></Space>}
        sub={`${po.supplier.name} · ${date(po.orderDate)}`}
        extra={
          <>
            {w && po.status === 'DRAFT' && (
              <>
                <Button icon={<EditOutlined />} onClick={() => navigate(`/purchase-orders/${id}/edit`)}>Edit</Button>
                <Button type="primary" icon={<SendOutlined />} onClick={() => setStatus.mutate('ORDERED')}>Mark ordered</Button>
              </>
            )}
            {can('purchase:receive') && ['ORDERED', 'PARTIAL'].includes(po.status) && (
              <Button type="primary" icon={<ImportOutlined />} onClick={() => setReceiveOpen(true)}>Receive goods</Button>
            )}
            {w && ['DRAFT', 'ORDERED'].includes(po.status) && po.receipts.length === 0 && (
              <Popconfirm title="Cancel this purchase order?" onConfirm={() => setStatus.mutate('CANCELLED')}>
                <Button danger icon={<StopOutlined />}>Cancel</Button>
              </Popconfirm>
            )}
          </>
        }
      />
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Card size="small" title="Supplier">
            <Descriptions size="small" column={1}>
              <Descriptions.Item label="Name">{po.supplier.name}</Descriptions.Item>
              <Descriptions.Item label="Contact">{[po.supplier.contactPerson, po.supplier.phone].filter(Boolean).join(' · ')}</Descriptions.Item>
              <Descriptions.Item label="State">{po.supplier.stateName}</Descriptions.Item>
              {po.supplier.gstin && <Descriptions.Item label="GSTIN">{po.supplier.gstin}</Descriptions.Item>}
            </Descriptions>
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card size="small" title="Order">
            <Descriptions size="small" column={1}>
              <Descriptions.Item label="Deliver to">{po.warehouse.name}</Descriptions.Item>
              <Descriptions.Item label="Expected">{date(po.expectedDate)}</Descriptions.Item>
              <Descriptions.Item label="Tax">{po.isInterState ? 'IGST' : 'CGST + SGST'}</Descriptions.Item>
              <Descriptions.Item label="Total">
                {inr(po.taxableTotal)} + tax {inr(po.taxTotal)} = <b>{inr(po.grandTotal)}</b>
              </Descriptions.Item>
              {po.notes && <Descriptions.Item label="Notes">{po.notes}</Descriptions.Item>}
            </Descriptions>
          </Card>
        </Col>
      </Row>
      <Card size="small" title="Items" style={{ marginTop: 16 }}>
        <Table
          size="small"
          rowKey="id"
          pagination={false}
          dataSource={po.items}
          scroll={{ x: 'max-content' }}
          columns={[
            { title: 'Product', render: (_, i: any) => `${i.product.sku} · ${i.product.name}` },
            { title: 'Qty', align: 'right', render: (_, i: any) => `${qty(i.qty)} ${i.product.unit}` },
            { title: 'Rate', dataIndex: 'rate', align: 'right', render: inr },
            { title: 'GST %', dataIndex: 'gstRate', align: 'right', render: qty },
            { title: 'Taxable', dataIndex: 'taxable', align: 'right', render: inr },
            { title: 'Tax', dataIndex: 'tax', align: 'right', render: inr },
            { title: 'Total', dataIndex: 'total', align: 'right', render: inr },
            {
              title: 'Received',
              align: 'right',
              render: (_, i: any) => (
                <Tag color={Number(i.receivedQty) >= Number(i.qty) ? 'green' : Number(i.receivedQty) > 0 ? 'gold' : 'default'}>
                  {qty(i.receivedQty)} / {qty(i.qty)}
                </Tag>
              ),
            },
          ]}
        />
      </Card>
      {po.receipts.length > 0 && (
        <Card size="small" title="Goods receipts" style={{ marginTop: 16 }}>
          <Table
            size="small"
            rowKey="id"
            pagination={false}
            dataSource={po.receipts}
            expandable={{
              expandedRowRender: (g: any) => (
                <Space direction="vertical">
                  {g.items.map((it: any) => (
                    <div key={it.id}>
                      {it.product.name}: <b>{qty(it.qty)}</b>
                      {it.serials.length > 0 && <span style={{ color: '#888' }}> — {it.serials.map((s: any) => s.serial).join(', ')}</span>}
                    </div>
                  ))}
                </Space>
              ),
            }}
            columns={[
              { title: 'GRN', dataIndex: 'number' },
              { title: 'Date', dataIndex: 'receivedAt', render: date },
              { title: 'Warehouse', render: (_, g: any) => g.warehouse.name },
              { title: 'Supplier bill', dataIndex: 'supplierBillNo' },
            ]}
          />
        </Card>
      )}
      <ReceiveModal po={po} open={receiveOpen} onClose={() => setReceiveOpen(false)} />
    </>
  );
}
