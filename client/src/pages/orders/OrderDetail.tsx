import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, App, Button, Card, Col, Descriptions, Input, InputNumber, Modal, Popconfirm, Row, Select, Space, Spin, Table, Tag } from 'antd';
import { CheckOutlined, EditOutlined, ExportOutlined, FilePdfOutlined, PlayCircleOutlined, StopOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage, openPdf, type Paged } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader, StatusTag, WarehouseSelect } from '../../components/common';
import { date, phone, qty } from '../../lib/format';
import { DocTotals, SolarSummary, itemColumns } from '../quotations/QuotationView';
import ExecutionCard from '../execution/ExecutionCard';

/** Multi-select of in-stock serial numbers for one product at one warehouse. */
export function SerialPicker({ productId, warehouseId, value, onChange }: { productId: number; warehouseId?: number; value?: string[]; onChange?: (v: string[]) => void }) {
  const { data, isFetching } = useQuery({
    queryKey: ['/inventory/serials', productId, warehouseId, 'IN_STOCK'],
    queryFn: async () =>
      (await api.get<Paged<any>>('/inventory/serials', { params: { productId, warehouseId, status: 'IN_STOCK', pageSize: 200 } })).data.data,
    enabled: !!warehouseId,
  });
  return (
    <Select
      mode="multiple"
      allowClear
      placeholder={warehouseId ? 'Pick serial numbers' : 'Choose a warehouse first'}
      loading={isFetching}
      value={value}
      onChange={onChange}
      style={{ minWidth: 260 }}
      options={(data ?? []).map((s) => ({ value: s.serial, label: s.serial }))}
      maxTagCount="responsive"
    />
  );
}

function IssueModal({ order, open, onClose }: { order: any; open: boolean; onClose: () => void }) {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [warehouseId, setWarehouseId] = useState<number | undefined>();
  const [lines, setLines] = useState<Record<number, { qty?: number; serials?: string[] }>>({});
  const [note, setNote] = useState('');
  const pending = order.items.filter((i: any) => i.product && i.product.type === 'GOODS' && Number(i.qty) > Number(i.issuedQty));

  const issue = useMutation({
    mutationFn: async () => {
      const items = pending
        .map((i: any) => {
          const l = lines[i.id] ?? {};
          const q = i.product.isSerialized ? (l.serials?.length ?? 0) : (l.qty ?? 0);
          return q > 0 ? { orderItemId: i.id, qty: q, serials: i.product.isSerialized ? l.serials : undefined } : null;
        })
        .filter(Boolean);
      if (!items.length) throw new Error('Enter a quantity for at least one item');
      return api.post(`/orders/${order.id}/issue`, { warehouseId, note, items });
    },
    onSuccess: () => {
      message.success('Material issued and stock updated');
      qc.invalidateQueries({ queryKey: ['order', order.id] });
      setLines({});
      onClose();
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  return (
    <Modal title="Issue material from stock" open={open} onCancel={onClose} width={900} okText="Issue" onOk={() => issue.mutate()} okButtonProps={{ disabled: !warehouseId }} confirmLoading={issue.isPending} destroyOnClose>
      <Space style={{ marginBottom: 12 }} wrap>
        From warehouse <WarehouseSelect style={{ width: 220 }} value={warehouseId} onChange={setWarehouseId} />
        <Input placeholder="Note (vehicle no., site…)" value={note} onChange={(e) => setNote(e.target.value)} style={{ width: 280 }} />
      </Space>
      {pending.length === 0 ? (
        <Alert type="info" message="Everything on this order has been issued." />
      ) : (
        <Table
          size="small"
          rowKey="id"
          pagination={false}
          dataSource={pending}
          columns={[
            { title: 'Item', render: (_, i: any) => i.product.name },
            { title: 'Ordered', render: (_, i: any) => `${qty(i.qty)} ${i.unit}` },
            { title: 'Issued', render: (_, i: any) => qty(i.issuedQty) },
            {
              title: 'Issue now',
              render: (_, i: any) =>
                i.product.isSerialized ? (
                  <SerialPicker productId={i.product.id} warehouseId={warehouseId} value={lines[i.id]?.serials} onChange={(serials) => setLines((l) => ({ ...l, [i.id]: { serials } }))} />
                ) : (
                  <InputNumber
                    min={0}
                    max={Number(i.qty) - Number(i.issuedQty)}
                    value={lines[i.id]?.qty}
                    onChange={(v) => setLines((l) => ({ ...l, [i.id]: { qty: v ?? 0 } }))}
                    addonAfter={i.unit}
                  />
                ),
            },
            {
              title: '',
              render: (_, i: any) =>
                !i.product.isSerialized && (
                  <Button size="small" type="link" onClick={() => setLines((l) => ({ ...l, [i.id]: { qty: Number(i.qty) - Number(i.issuedQty) } }))}>
                    All pending
                  </Button>
                ),
            },
          ]}
        />
      )}
    </Modal>
  );
}

export default function OrderDetail() {
  const id = Number(useParams().id);
  const { can } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [issueOpen, setIssueOpen] = useState(false);
  const navigate = useNavigate();
  const { data: o, isLoading } = useQuery({ queryKey: ['order', id], queryFn: async () => (await api.get(`/orders/${id}`)).data });
  const setStatus = useMutation({
    mutationFn: async (status: string) => api.post(`/orders/${id}/status`, { status }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['order', id] });
      qc.invalidateQueries({ queryKey: ['/orders'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });
  if (isLoading || !o) return <Spin />;
  const open = ['CONFIRMED', 'IN_PROGRESS'].includes(o.status);
  const w = can('orders:write');

  return (
    <>
      <PageHeader
        title={<Space>Sales order {o.number} <StatusTag value={o.status} /></Space>}
        sub={`${o.customer.name} · ${date(o.orderDate)}`}
        extra={
          <>
            <Button icon={<FilePdfOutlined />} onClick={() => openPdf(`/orders/${id}/pdf`).catch((e) => message.error(errorMessage(e)))}>
              PDF
            </Button>
            {w && open && (
              <Button icon={<EditOutlined />} onClick={() => navigate(`/orders/${id}/items`)}>
                Edit items
              </Button>
            )}
            {can('inventory:write') && open && (
              <Button type="primary" icon={<ExportOutlined />} onClick={() => setIssueOpen(true)}>
                Issue material
              </Button>
            )}
            {w && o.status === 'CONFIRMED' && (
              <Button icon={<PlayCircleOutlined />} onClick={() => setStatus.mutate('IN_PROGRESS')}>
                Start work
              </Button>
            )}
            {w && open && (
              <Popconfirm title="Mark this order completed?" onConfirm={() => setStatus.mutate('COMPLETED')}>
                <Button icon={<CheckOutlined />}>Complete</Button>
              </Popconfirm>
            )}
            {w && open && (
              <Popconfirm title="Cancel this order?" onConfirm={() => setStatus.mutate('CANCELLED')}>
                <Button danger icon={<StopOutlined />}>Cancel order</Button>
              </Popconfirm>
            )}
          </>
        }
      />
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Card size="small" title="Customer">
            <Descriptions size="small" column={1}>
              <Descriptions.Item label="Name">{o.customer.name}</Descriptions.Item>
              <Descriptions.Item label="Phone">{phone(o.customer.phone)}</Descriptions.Item>
              <Descriptions.Item label="Address">{[o.customer.address, o.customer.city, o.customer.stateName].filter(Boolean).join(', ')}</Descriptions.Item>
            </Descriptions>
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card size="small" title="Order">
            <Descriptions size="small" column={1}>
              <Descriptions.Item label="Subject">{o.subject}</Descriptions.Item>
              {o.quotation && (
                <Descriptions.Item label="From quotation">
                  <Link to={`/quotations/${o.quotation.id}`}>{o.quotation.number}</Link>
                </Descriptions.Item>
              )}
              {o.notes && <Descriptions.Item label="Notes">{o.notes}</Descriptions.Item>}
            </Descriptions>
          </Card>
        </Col>
      </Row>
      <SolarSummary s={o.solarSystem} grandTotal={o.grandTotal} />
      <Card size="small" title="Items" style={{ marginTop: 16 }}>
        <Table
          size="small"
          rowKey="id"
          pagination={false}
          dataSource={o.items}
          scroll={{ x: 'max-content' }}
          columns={[
            ...itemColumns(),
            {
              title: 'Issued',
              align: 'right' as const,
              render: (_: unknown, i: any) =>
                i.product?.type === 'GOODS' ? (
                  <Tag color={Number(i.issuedQty) >= Number(i.qty) ? 'green' : Number(i.issuedQty) > 0 ? 'gold' : 'default'}>
                    {qty(i.issuedQty)} / {qty(i.qty)}
                  </Tag>
                ) : (
                  ''
                ),
            },
          ]}
        />
        <DocTotals doc={o} />
      </Card>
      <ExecutionCard orderId={o.id} />
      {o.serials?.length > 0 && (
        <Card size="small" title={`Serial numbers issued (${o.serials.length})`} style={{ marginTop: 16 }}>
          <Space wrap>
            {o.serials.map((s: any) => (
              <Tag key={s.id}>
                {s.product.name}: {s.serial}
              </Tag>
            ))}
          </Space>
        </Card>
      )}
      <IssueModal order={o} open={issueOpen} onClose={() => setIssueOpen(false)} />
    </>
  );
}
