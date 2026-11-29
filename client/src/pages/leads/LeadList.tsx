import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { App, Button, Col, DatePicker, Form, Input, InputNumber, Modal, Row, Select, Switch, Table, type FormInstance } from 'antd';
import { PlusOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, errorMessage, type Paged } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader, StateSelect, StatusTag, UserSelect } from '../../components/common';
import { CUSTOMER_TYPES, LEAD_SOURCES, LEAD_STATUSES, label, options } from '../../lib/labels';
import { date, inr } from '../../lib/format';
import { stateName } from '../../lib/states';

/** Lead form fields, shared by the create and edit dialogs. */
export function LeadFields({ solar }: { solar: boolean; form?: FormInstance }) {
  return (
    <Row gutter={12}>
      <Col xs={24} md={12}>
        <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
          <Input />
        </Form.Item>
      </Col>
      <Col xs={24} md={12}>
        <Form.Item name="phone" label="Mobile" rules={[{ required: true, pattern: /^(\+91[- ]?)?[0-9]{10}$/, message: '10-digit mobile number' }]}>
          <Input />
        </Form.Item>
      </Col>
      <Col xs={24} md={12}>
        <Form.Item name="email" label="Email" rules={[{ type: 'email' }]}>
          <Input />
        </Form.Item>
      </Col>
      <Col xs={12} md={6}>
        <Form.Item name="source" label="Source">
          <Select options={options(LEAD_SOURCES)} />
        </Form.Item>
      </Col>
      <Col xs={12} md={6}>
        <Form.Item name="customerType" label="Type">
          <Select options={options(CUSTOMER_TYPES)} />
        </Form.Item>
      </Col>
      <Col xs={24} md={12}>
        <Form.Item name="city" label="City / town">
          <Input />
        </Form.Item>
      </Col>
      <Col xs={24} md={12}>
        <Form.Item name="stateCode" label="State">
          <StateSelect allowClear />
        </Form.Item>
      </Col>
      <Col span={24}>
        <Form.Item name="address" label="Address">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Col>
      <Col span={24}>
        <Form.Item name="requirement" label="Requirement">
          <Input.TextArea rows={2} placeholder="What does the customer need?" />
        </Form.Item>
      </Col>
      {solar && (
        <>
          <Col xs={12} md={8}>
            <Form.Item name={['meta', 'solar', 'monthlyUnits']} label="Monthly units (EB bill)">
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
          <Col xs={12} md={8}>
            <Form.Item name={['meta', 'solar', 'requiredKw']} label="Required size (kW)">
              <InputNumber min={0} step={0.5} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
        </>
      )}
      <Col xs={12} md={8}>
        <Form.Item name="expectedValue" label="Expected value (₹)">
          <InputNumber min={0} style={{ width: '100%' }} />
        </Form.Item>
      </Col>
      <Col xs={24} md={12}>
        <Form.Item name="assignedToId" label="Assigned to">
          <UserSelect />
        </Form.Item>
      </Col>
      <Col xs={24} md={12}>
        <Form.Item name="nextFollowUpAt" label="Next follow-up">
          <DatePicker showTime={{ format: 'h:mm A' }} format="DD MMM YYYY h:mm A" style={{ width: '100%' }} />
        </Form.Item>
      </Col>
      <Col span={24}>
        <Form.Item name="notes" label="Notes">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Col>
    </Row>
  );
}

export const leadPayload = (v: any) => ({
  ...v,
  stateName: v.stateCode ? stateName(v.stateCode) : null,
  nextFollowUpAt: v.nextFollowUpAt ? dayjs(v.nextFollowUpAt).toISOString() : null,
  expectedValue: v.expectedValue ?? null,
});

export default function LeadList() {
  const { can, hasFeature, user } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const [form] = Form.useForm();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string[]>(params.get('status')?.split(',') ?? []);
  const [dueToday, setDueToday] = useState(params.get('due') === 'today');
  const solar = hasFeature('solar');

  const list = useQuery({
    queryKey: ['/leads', { page, q, status, dueToday }],
    queryFn: async () =>
      (await api.get<Paged<any>>('/leads', { params: { page, q, status: status.join(',') || undefined, dueToday: dueToday || undefined } })).data,
    placeholderData: (p) => p,
  });

  const create = useMutation({
    mutationFn: async (v: any) => (await api.post('/leads', leadPayload(v))).data,
    onSuccess: (lead) => {
      message.success(`Lead ${lead.number} created`);
      setOpen(false);
      qc.invalidateQueries({ queryKey: ['/leads'] });
      navigate(`/leads/${lead.id}`);
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  return (
    <>
      <PageHeader
        title="Leads"
        extra={
          <>
            <span>
              Follow-ups due <Switch size="small" checked={dueToday} onChange={(v) => { setPage(1); setDueToday(v); }} />
            </span>
            <Select
              mode="multiple"
              allowClear
              placeholder="Status"
              style={{ minWidth: 180 }}
              value={status}
              onChange={(v) => { setPage(1); setStatus(v); }}
              options={options(LEAD_STATUSES)}
            />
            <Input.Search allowClear placeholder="Name, phone, number" onSearch={(v) => { setPage(1); setQ(v); }} style={{ width: 220 }} />
            {can('leads:write') && (
              <Button
                type="primary"
                icon={<PlusOutlined />}
                onClick={() => {
                  form.resetFields();
                  form.setFieldsValue({ source: 'PHONE_CALL', customerType: 'RESIDENTIAL', assignedToId: user?.id, stateCode: '33' });
                  setOpen(true);
                }}
              >
                New lead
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
        onRow={(r) => ({ onClick: () => navigate(`/leads/${r.id}`), style: { cursor: 'pointer' } })}
        pagination={{ current: page, total: list.data?.total, pageSize: 20, onChange: setPage, showSizeChanger: false }}
        columns={[
          { title: 'No.', dataIndex: 'number', render: (v, r) => <Link to={`/leads/${r.id}`}>{v}</Link> },
          { title: 'Name', dataIndex: 'name' },
          { title: 'Phone', dataIndex: 'phone' },
          { title: 'City', dataIndex: 'city' },
          { title: 'Source', dataIndex: 'source', render: label },
          ...(solar ? [{ title: 'kW', render: (_: unknown, r: any) => r.meta?.solar?.requiredKw ?? '' }] : []),
          { title: 'Value', dataIndex: 'expectedValue', align: 'right' as const, render: (v: any) => (v ? inr(v) : '') },
          { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> },
          {
            title: 'Next follow-up',
            dataIndex: 'nextFollowUpAt',
            render: (v) => (v ? <span style={{ color: dayjs(v).isBefore(dayjs().endOf('day')) ? '#cf1322' : undefined }}>{date(v)}</span> : ''),
          },
          { title: 'Assigned', render: (_, r) => r.assignedTo?.name },
          { title: 'Created', dataIndex: 'createdAt', render: date },
        ]}
      />
      <Modal title="New lead" open={open} onCancel={() => setOpen(false)} onOk={() => form.submit()} confirmLoading={create.isPending} width={720} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={(v) => create.mutate(v)}>
          <LeadFields solar={solar} />
        </Form>
      </Modal>
    </>
  );
}
