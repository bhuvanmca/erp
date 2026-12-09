import { Link, useNavigate, useParams } from 'react-router-dom';
import { Alert, App, Button, Card, Col, Descriptions, Dropdown, Popconfirm, Row, Space, Spin, Table } from 'antd';
import { useState } from 'react';
import { CheckOutlined, CopyOutlined, DeleteOutlined, DownOutlined, EditOutlined, FilePdfOutlined, MailOutlined, SendOutlined, ShoppingCartOutlined, WhatsAppOutlined } from '@ant-design/icons';
import { SendQuotationModal, type SendChannel } from './SendQuotation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage, openPdf } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader, StatusTag } from '../../components/common';
import { date, dateTime, inr, phone, qty } from '../../lib/format';
import { label } from '../../lib/labels';

/** Totals block shared by quotation and order views. */
export function DocTotals({ doc, gstInclusive }: { doc: any; gstInclusive?: boolean }) {
  if (gstInclusive)
    return (
      <Descriptions size="small" column={1} bordered style={{ maxWidth: 340, marginLeft: 'auto', marginTop: 12 }}>
        <Descriptions.Item label={<b>Total price (incl. GST)</b>}>
          <b>{inr(doc.grandTotal)}</b>
        </Descriptions.Item>
      </Descriptions>
    );
  return (
    <Descriptions size="small" column={1} bordered style={{ maxWidth: 340, marginLeft: 'auto', marginTop: 12 }}>
      <Descriptions.Item label="Taxable value">{inr(doc.taxableTotal)}</Descriptions.Item>
      {doc.isInterState ? (
        <Descriptions.Item label="IGST">{inr(doc.igstTotal)}</Descriptions.Item>
      ) : (
        <>
          <Descriptions.Item label="CGST">{inr(doc.cgstTotal)}</Descriptions.Item>
          <Descriptions.Item label="SGST">{inr(doc.sgstTotal)}</Descriptions.Item>
        </>
      )}
      {Number(doc.roundOff) !== 0 && <Descriptions.Item label="Round off">{inr(doc.roundOff)}</Descriptions.Item>}
      <Descriptions.Item label={<b>Grand total</b>}>
        <b>{inr(doc.grandTotal)}</b>
      </Descriptions.Item>
    </Descriptions>
  );
}

/** Item columns with only the GST-inclusive price, no tax breakdown. */
export const itemColumnsInclGst = () => [
  { title: '#', render: (_: unknown, __: unknown, i: number) => i + 1, width: 40 },
  { title: 'Description', dataIndex: 'description' },
  { title: 'HSN/SAC', dataIndex: 'hsn' },
  { title: 'Qty', render: (_: unknown, r: any) => `${qty(r.qty)} ${r.unit}`, align: 'right' as const },
  { title: 'Price with GST', dataIndex: 'total', render: inr, align: 'right' as const },
];

export const itemColumns = (interState: boolean) => [
  { title: '#', render: (_: unknown, __: unknown, i: number) => i + 1, width: 40 },
  { title: 'Description', dataIndex: 'description' },
  { title: 'HSN/SAC', dataIndex: 'hsn' },
  { title: 'Qty', render: (_: unknown, r: any) => `${qty(r.qty)} ${r.unit}`, align: 'right' as const },
  { title: 'Rate', dataIndex: 'rate', render: inr, align: 'right' as const },
  { title: 'Disc %', dataIndex: 'discountPct', render: (v: any) => (Number(v) ? qty(v) : ''), align: 'right' as const },
  { title: 'Taxable', dataIndex: 'taxable', render: inr, align: 'right' as const },
  { title: 'GST %', dataIndex: 'gstRate', render: (v: any) => qty(v), align: 'right' as const },
  ...(interState
    ? [{ title: 'IGST', dataIndex: 'igst', render: inr, align: 'right' as const }]
    : [
        { title: 'CGST', dataIndex: 'cgst', render: inr, align: 'right' as const },
        { title: 'SGST', dataIndex: 'sgst', render: inr, align: 'right' as const },
      ]),
  { title: 'Amount', dataIndex: 'total', render: inr, align: 'right' as const },
];

export function SolarSummary({ s, grandTotal }: { s: any; grandTotal: unknown }) {
  if (!s) return null;
  const subsidy = Number(s.subsidyAmount);
  return (
    <Card size="small" title="Solar system" style={{ marginTop: 16, borderColor: '#f5d58a' }}>
      <Descriptions size="small" column={{ xs: 1, sm: 2, md: 4 }}>
        <Descriptions.Item label="System">{`${Number(s.systemKw)} kWp ${label(s.systemType)}`}</Descriptions.Item>
        <Descriptions.Item label="Panels">{s.panelCount ?? '—'}</Descriptions.Item>
        <Descriptions.Item label="Monthly units">{s.monthlyUnits ?? '—'}</Descriptions.Item>
        <Descriptions.Item label="Expected subsidy">{subsidy ? inr(subsidy) : '—'}</Descriptions.Item>
        {subsidy > 0 && <Descriptions.Item label="Effective cost after subsidy">{inr(Number(grandTotal) - subsidy)}</Descriptions.Item>}
      </Descriptions>
    </Card>
  );
}

export default function QuotationView() {
  const id = Number(useParams().id);
  const { can } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [sendVia, setSendVia] = useState<SendChannel | null>(null);
  const { data: q, isLoading } = useQuery({ queryKey: ['quotation', id], queryFn: async () => (await api.get(`/quotations/${id}`)).data });

  const onErr = (e: unknown) => message.error(errorMessage(e));
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['quotation', id] });
    qc.invalidateQueries({ queryKey: ['/quotations'] });
  };
  const setStatus = useMutation({
    mutationFn: async (status: string) => api.post(`/quotations/${id}/status`, { status }),
    onSuccess: () => {
      message.success('Status updated');
      refresh();
    },
    onError: onErr,
  });
  const revise = useMutation({
    mutationFn: async () => (await api.post(`/quotations/${id}/revise`)).data,
    onSuccess: (n) => {
      refresh();
      navigate(`/quotations/${n.id}/edit`);
    },
    onError: onErr,
  });
  const convert = useMutation({
    mutationFn: async () => (await api.post(`/quotations/${id}/convert`)).data,
    onSuccess: (o) => {
      message.success(`Sales order ${o.number} created`);
      refresh();
      navigate(`/orders/${o.id}`);
    },
    onError: onErr,
  });
  const remove = useMutation({
    mutationFn: async () => api.delete(`/quotations/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['/quotations'] });
      navigate('/quotations');
    },
    onError: onErr,
  });

  if (isLoading || !q) return <Spin />;
  const w = can('quotations:write');
  const editable = w && ['DRAFT', 'SENT'].includes(q.status);
  const expired = !['CONVERTED', 'REJECTED', 'EXPIRED'].includes(q.status) && new Date(q.validUntil) < new Date();

  const more = [
    ...(w && q.status === 'SENT' ? [{ key: 'REJECTED', label: 'Mark rejected by customer', danger: true }] : []),
    ...(w && ['DRAFT', 'SENT', 'APPROVED'].includes(q.status) ? [{ key: 'EXPIRED', label: 'Mark expired' }] : []),
    ...(w && ['REJECTED', 'EXPIRED'].includes(q.status) ? [{ key: 'DRAFT', label: 'Reopen as draft' }] : []),
  ];

  return (
    <>
      <PageHeader
        title={
          <Space>
            Quotation {q.number} <StatusTag value={q.status} />
          </Space>
        }
        sub={`${q.customer.name} · ${date(q.quoteDate)}`}
        extra={
          <>
            <Button icon={<FilePdfOutlined />} onClick={() => openPdf(`/quotations/${id}/pdf`).catch(onErr)}>
              PDF
            </Button>
            {editable && (
              <Button icon={<EditOutlined />} onClick={() => navigate(`/quotations/${id}/edit`)}>
                Edit
              </Button>
            )}
            {w && ['DRAFT', 'SENT', 'APPROVED'].includes(q.status) && (
              <Dropdown
                menu={{
                  items: [
                    { key: 'email', icon: <MailOutlined />, label: 'Email (PDF link)' },
                    { key: 'whatsapp', icon: <WhatsAppOutlined />, label: 'WhatsApp (PDF link)' },
                    ...(q.status === 'DRAFT' ? [{ type: 'divider' as const }, { key: 'mark', label: 'Mark sent (sent some other way)' }] : []),
                  ],
                  onClick: ({ key }) => (key === 'mark' ? setStatus.mutate('SENT') : setSendVia(key as SendChannel)),
                }}
              >
                <Button type={q.status === 'DRAFT' ? 'primary' : 'default'} icon={<SendOutlined />}>
                  Send <DownOutlined />
                </Button>
              </Dropdown>
            )}
            {can('quotations:approve') && ['DRAFT', 'SENT'].includes(q.status) && (
              <Button icon={<CheckOutlined />} onClick={() => setStatus.mutate('APPROVED')}>
                Approve
              </Button>
            )}
            {can('orders:write') && q.status === 'APPROVED' && (
              <Popconfirm title="Create a sales order from this quotation?" onConfirm={() => convert.mutate()}>
                <Button type="primary" icon={<ShoppingCartOutlined />} loading={convert.isPending}>
                  Convert to order
                </Button>
              </Popconfirm>
            )}
            {w && q.status !== 'CONVERTED' && (
              <Button icon={<CopyOutlined />} loading={revise.isPending} onClick={() => revise.mutate()}>
                Revise
              </Button>
            )}
            {more.length > 0 && (
              <Dropdown menu={{ items: more, onClick: ({ key }) => setStatus.mutate(key) }}>
                <Button>
                  More <DownOutlined />
                </Button>
              </Dropdown>
            )}
            {w && q.status === 'DRAFT' && (
              <Popconfirm title="Delete this draft?" onConfirm={() => remove.mutate()}>
                <Button danger icon={<DeleteOutlined />} aria-label="Delete" />
              </Popconfirm>
            )}
          </>
        }
      />
      <SendQuotationModal quoteId={id} channel={sendVia} onClose={() => setSendVia(null)} onSent={refresh} />
      {expired && <Alert type="warning" showIcon message="This quotation is past its validity date. Revise it before sending again." style={{ marginBottom: 16 }} />}
      {q.salesOrder && (
        <Alert type="success" showIcon style={{ marginBottom: 16 }} message={<>Converted to sales order <Link to={`/orders/${q.salesOrder.id}`}>{q.salesOrder.number}</Link></>} />
      )}
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Card size="small" title="Customer">
            <Descriptions size="small" column={1}>
              <Descriptions.Item label="Name">{q.customer.name}</Descriptions.Item>
              <Descriptions.Item label="Phone">{phone(q.lead?.phone || q.customer.phone)}</Descriptions.Item>
              {(q.lead?.email || q.customer.email) && <Descriptions.Item label="Email">{q.lead?.email || q.customer.email}</Descriptions.Item>}
              <Descriptions.Item label="Address">{[q.customer.address, q.customer.city, q.customer.stateName].filter(Boolean).join(', ')}</Descriptions.Item>
              {q.customer.gstin && <Descriptions.Item label="GSTIN">{q.customer.gstin}</Descriptions.Item>}
            </Descriptions>
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card size="small" title="Quotation">
            <Descriptions size="small" column={1}>
              <Descriptions.Item label="Subject">{q.subject}</Descriptions.Item>
              <Descriptions.Item label="Valid until">{date(q.validUntil)}</Descriptions.Item>
              <Descriptions.Item label="Tax">{q.isInterState ? 'IGST (inter-state)' : 'CGST + SGST'} · place of supply {q.placeOfSupply}</Descriptions.Item>
              {q.lead && (
                <Descriptions.Item label="Lead">
                  <Link to={`/leads/${q.lead.id}`}>{q.lead.number}</Link>
                </Descriptions.Item>
              )}
              {q.approvedAt && <Descriptions.Item label="Approved">{dateTime(q.approvedAt)}</Descriptions.Item>}
            </Descriptions>
          </Card>
        </Col>
      </Row>
      <SolarSummary s={q.solarSystem} grandTotal={q.grandTotal} />
      <Card size="small" title="Items" style={{ marginTop: 16 }}>
        <Table size="small" rowKey="id" pagination={false} dataSource={q.items} columns={itemColumns(q.isInterState)} scroll={{ x: 'max-content' }} />
        <DocTotals doc={q} />
      </Card>
      {(q.notes || q.terms) && (
        <Card size="small" style={{ marginTop: 16 }}>
          {q.notes && <p style={{ whiteSpace: 'pre-wrap' }}><b>Notes:</b> {q.notes}</p>}
          {q.terms && <p style={{ whiteSpace: 'pre-wrap', marginBottom: 0 }}><b>Terms:</b>{'\n'}{q.terms}</p>}
        </Card>
      )}
    </>
  );
}
