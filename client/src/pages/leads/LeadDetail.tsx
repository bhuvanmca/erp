import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { App, Button, Card, Col, DatePicker, Descriptions, Form, Input, Modal, Row, Select, Space, Spin, Table, Timeline, Typography } from 'antd';
import { EditOutlined, FileAddOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader, StatusTag } from '../../components/common';
import { date, dateTime, inr } from '../../lib/format';
import { LEAD_STATUSES, label, options } from '../../lib/labels';
import { LeadFields, leadPayload } from './LeadList';
import SolarSurveys from '../../modules/solar/SolarSurveys';

export default function LeadDetail() {
  const id = Number(useParams().id);
  const { can, hasFeature } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [editForm] = Form.useForm();
  const [fuForm] = Form.useForm();
  const [editOpen, setEditOpen] = useState(false);
  const [lostOpen, setLostOpen] = useState(false);
  const [lostReason, setLostReason] = useState('');
  const canWrite = can('leads:write');
  const solar = hasFeature('solar');

  const { data: lead, isLoading } = useQuery({ queryKey: ['lead', id], queryFn: async () => (await api.get(`/leads/${id}`)).data });
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['lead', id] });
    qc.invalidateQueries({ queryKey: ['/leads'] });
  };

  const update = useMutation({
    mutationFn: async (body: any) => api.put(`/leads/${id}`, body),
    onSuccess: () => {
      message.success('Lead updated');
      setEditOpen(false);
      setLostOpen(false);
      refresh();
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const followUp = useMutation({
    mutationFn: async (v: any) => api.post(`/leads/${id}/follow-ups`, { ...v, nextAt: v.nextAt ? v.nextAt.toISOString() : null }),
    onSuccess: () => {
      fuForm.resetFields();
      refresh();
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const quote = useMutation({
    mutationFn: async () => (await api.post(`/leads/${id}/customer`)).data,
    onSuccess: (customer) => navigate(`/quotations/new?leadId=${id}&customerId=${customer.id}`),
    onError: (e) => message.error(errorMessage(e)),
  });

  if (isLoading || !lead) return <Spin />;
  const closed = ['WON', 'LOST'].includes(lead.status);

  return (
    <>
      <PageHeader
        title={
          <Space>
            {lead.name} <StatusTag value={lead.status} />
          </Space>
        }
        sub={`${lead.number} · created ${date(lead.createdAt)}`}
        extra={
          canWrite && (
            <>
              <Select
                value={lead.status}
                style={{ width: 150 }}
                options={options(LEAD_STATUSES)}
                onChange={(status) => (status === 'LOST' ? setLostOpen(true) : update.mutate({ status }))}
              />
              <Button
                icon={<EditOutlined />}
                onClick={() => {
                  editForm.setFieldsValue({
                    ...lead,
                    expectedValue: lead.expectedValue != null ? Number(lead.expectedValue) : null,
                    nextFollowUpAt: lead.nextFollowUpAt ? dayjs(lead.nextFollowUpAt) : null,
                  });
                  setEditOpen(true);
                }}
              >
                Edit
              </Button>
              {can('quotations:write') && !closed && (
                <Button type="primary" icon={<FileAddOutlined />} loading={quote.isPending} onClick={() => quote.mutate()}>
                  Create quotation
                </Button>
              )}
            </>
          )
        }
      />
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={14}>
          <Card size="small" title="Details">
            <Descriptions column={{ xs: 1, sm: 2 }} size="small">
              <Descriptions.Item label="Phone">
                <a href={`tel:${lead.phone}`}>{lead.phone}</a>
              </Descriptions.Item>
              <Descriptions.Item label="Email">{lead.email}</Descriptions.Item>
              <Descriptions.Item label="Source">{label(lead.source)}</Descriptions.Item>
              <Descriptions.Item label="Type">{label(lead.customerType)}</Descriptions.Item>
              <Descriptions.Item label="City">{[lead.city, lead.stateName].filter(Boolean).join(', ')}</Descriptions.Item>
              <Descriptions.Item label="Assigned to">{lead.assignedTo?.name}</Descriptions.Item>
              <Descriptions.Item label="Expected value">{lead.expectedValue ? inr(lead.expectedValue) : ''}</Descriptions.Item>
              <Descriptions.Item label="Next follow-up">{dateTime(lead.nextFollowUpAt)}</Descriptions.Item>
              {solar && <Descriptions.Item label="Monthly units">{lead.meta?.solar?.monthlyUnits}</Descriptions.Item>}
              {solar && <Descriptions.Item label="Required kW">{lead.meta?.solar?.requiredKw}</Descriptions.Item>}
              <Descriptions.Item label="Address" span={2}>{lead.address}</Descriptions.Item>
              <Descriptions.Item label="Requirement" span={2}>{lead.requirement}</Descriptions.Item>
              {lead.notes && <Descriptions.Item label="Notes" span={2}>{lead.notes}</Descriptions.Item>}
              {lead.status === 'LOST' && <Descriptions.Item label="Lost reason" span={2}>{lead.lostReason}</Descriptions.Item>}
              {lead.customer && (
                <Descriptions.Item label="Customer" span={2}>
                  {lead.customer.name} ({lead.customer.phone})
                </Descriptions.Item>
              )}
            </Descriptions>
          </Card>
          {solar && (
            <div style={{ marginTop: 16 }}>
              <SolarSurveys leadId={id} canWrite={canWrite} />
            </div>
          )}
          <Card size="small" title="Quotations" style={{ marginTop: 16 }}>
            <Table
              size="small"
              rowKey="id"
              pagination={false}
              dataSource={lead.quotations}
              locale={{ emptyText: 'No quotations yet' }}
              columns={[
                { title: 'No.', dataIndex: 'number', render: (v, r: any) => <Link to={`/quotations/${r.id}`}>{v}</Link> },
                { title: 'Date', dataIndex: 'quoteDate', render: date },
                { title: 'Amount', dataIndex: 'grandTotal', align: 'right', render: inr },
                { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> },
              ]}
            />
          </Card>
        </Col>
        <Col xs={24} lg={10}>
          <Card size="small" title="Follow-ups">
            {canWrite && !closed && (
              <Form form={fuForm} layout="vertical" onFinish={(v) => followUp.mutate(v)}>
                <Form.Item name="note" rules={[{ required: true, min: 2, message: 'What happened?' }]} style={{ marginBottom: 8 }}>
                  <Input.TextArea rows={2} placeholder="Call notes, customer response…" />
                </Form.Item>
                <Space wrap>
                  <Form.Item name="nextAt" noStyle>
                    <DatePicker showTime={{ format: 'h:mm A' }} format="DD MMM h:mm A" placeholder="Next follow-up" />
                  </Form.Item>
                  <Button type="primary" htmlType="submit" loading={followUp.isPending}>
                    Add
                  </Button>
                </Space>
              </Form>
            )}
            <Timeline
              style={{ marginTop: 16 }}
              items={lead.followUps.map((f: any) => ({
                children: (
                  <>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                      {dateTime(f.createdAt)}
                    </Typography.Text>
                    <div>{f.note}</div>
                    {f.nextAt && (
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        Next: {dateTime(f.nextAt)}
                      </Typography.Text>
                    )}
                  </>
                ),
              }))}
            />
          </Card>
        </Col>
      </Row>

      <Modal title="Edit lead" open={editOpen} onCancel={() => setEditOpen(false)} onOk={() => editForm.submit()} confirmLoading={update.isPending} width={720} destroyOnClose>
        <Form form={editForm} layout="vertical" onFinish={(v) => update.mutate(leadPayload(v))}>
          <LeadFields solar={solar} />
        </Form>
      </Modal>
      <Modal
        title="Mark lead as lost"
        open={lostOpen}
        onCancel={() => setLostOpen(false)}
        okButtonProps={{ disabled: lostReason.trim().length < 3, danger: true }}
        okText="Mark lost"
        onOk={() => update.mutate({ status: 'LOST', lostReason })}
      >
        <Input.TextArea rows={3} placeholder="Reason (price, competitor, not interested…)" value={lostReason} onChange={(e) => setLostReason(e.target.value)} />
      </Modal>
    </>
  );
}
