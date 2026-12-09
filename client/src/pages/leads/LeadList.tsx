import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Alert, App, AutoComplete, Button, Col, DatePicker, Form, Input, InputNumber, Modal, Row, Select, Switch, Table, Typography } from 'antd';
import { AimOutlined, PlusOutlined, UploadOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, errorMessage, type Paged } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader, StateSelect, StatusTag, UserSelect } from '../../components/common';
import { CUSTOMER_TYPES, LEAD_SOURCES, LEAD_STATUSES, label, options } from '../../lib/labels';
import { date, inr, normalizePhone, phone } from '../../lib/format';
import { stateName } from '../../lib/states';
import LeadImport from './LeadImport';
import { useFilterPageReset, useViewFilter } from '../../lib/viewFilter';

/** Solar fields kept in lead.meta.solar. Every key is always sent, so clearing a box clears the value. */
const SOLAR_KEYS = ['monthlyUnits', 'avgBill', 'requiredKw', 'ebConsumerNo', 'ebOffice', 'lat', 'lng'] as const;

/** "11.3410, 77.7172" as copied from Google Maps → { lat, lng }; null if it is not a coordinate pair. */
export function parseLatLng(s: unknown): { lat: number; lng: number } | null {
  const m = /(-?\d{1,2}\.\d+)\s*[,;/\s]\s*(-?\d{1,3}\.\d+)/.exec(String(s ?? ''));
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null;
}

export const mapsUrl = (lat: unknown, lng: unknown) => `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;

/** Warns when another lead already has this mobile number. */
function DuplicateWarning({ leadId }: { leadId?: number }) {
  const value = Form.useWatch('phone');
  const normalized = normalizePhone(value);
  const { data } = useQuery({
    queryKey: ['/leads/duplicates', normalized, leadId],
    queryFn: async () => (await api.get<any[]>('/leads/duplicates', { params: { phone: normalized, exclude: leadId } })).data,
    enabled: !!normalized,
    staleTime: 30_000,
  });
  if (!normalized || !data?.length) return null;
  return (
    <Alert
      type="warning"
      showIcon
      style={{ marginBottom: 12 }}
      message="This mobile number is already a lead"
      description={data.map((d) => (
        <div key={d.id}>
          <Link to={`/leads/${d.id}`} target="_blank">{d.number}</Link> · {d.name || 'no name'} · {label(d.status)} · {date(d.enquiryDate)}
          {d.assignedTo && ` · ${d.assignedTo.name}`}
        </div>
      ))}
    />
  );
}

/** Town box that suggests the towns already used on leads, so "Erode" is not also typed as "erode". */
function CityInput(p: { value?: string; onChange?: (v: string) => void }) {
  const { data } = useQuery({ queryKey: ['/leads/cities'], queryFn: async () => (await api.get<string[]>('/leads/cities')).data, staleTime: 300_000 });
  const typed = (p.value ?? '').toLowerCase();
  const matches = (data ?? []).filter((c) => c.toLowerCase().includes(typed) && c !== p.value).slice(0, 10);
  return <AutoComplete value={p.value} onChange={p.onChange} options={matches.map((c) => ({ value: c }))} />;
}

/** Fills the location box from the device's GPS; browsers only allow this on https:// or localhost. */
function UseMyLocation() {
  const form = Form.useFormInstance();
  const { message } = App.useApp();
  const [busy, setBusy] = useState(false);
  if (!window.isSecureContext || !navigator.geolocation) return null;
  return (
    <Button
      icon={<AimOutlined />}
      loading={busy}
      onClick={() => {
        setBusy(true);
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setBusy(false);
            form.setFieldValue('latLng', `${pos.coords.latitude.toFixed(6)}, ${pos.coords.longitude.toFixed(6)}`);
          },
          (err) => {
            setBusy(false);
            message.error(`Could not get your location: ${err.message}`);
          },
          { enableHighAccuracy: true, timeout: 20_000 },
        );
      }}
    >
      Use my location
    </Button>
  );
}

/** Lead form fields, shared by the create and edit dialogs. */
export function LeadFields({ solar, leadId }: { solar: boolean; leadId?: number }) {
  const source = Form.useWatch('source');
  return (
    <Row gutter={12}>
      <Col xs={24} md={12}>
        <Form.Item name="phone" label="Mobile" rules={[{ required: true, validator: async (_, v) => { if (!normalizePhone(v)) throw new Error('Enter a 10-digit mobile number'); } }]}>
          <Input placeholder="+91 94422 75499" />
        </Form.Item>
      </Col>
      <Col xs={24} md={12}>
        <Form.Item name="name" label="Name" extra="Can be left blank until you know it">
          <Input />
        </Form.Item>
      </Col>
      <Col span={24}>
        <DuplicateWarning leadId={leadId} />
      </Col>
      <Col xs={12} md={6}>
        <Form.Item name="enquiryDate" label="Enquiry date" rules={[{ required: true }]}>
          <DatePicker format="DD MMM YYYY" style={{ width: '100%' }} disabledDate={(d) => d.isAfter(dayjs().endOf('day'))} allowClear={false} />
        </Form.Item>
      </Col>
      <Col xs={12} md={6}>
        <Form.Item name="customerType" label="Type">
          <Select options={options(CUSTOMER_TYPES)} />
        </Form.Item>
      </Col>
      <Col xs={12} md={6}>
        <Form.Item name="source" label="Source">
          <Select options={options(LEAD_SOURCES)} />
        </Form.Item>
      </Col>
      <Col xs={12} md={6}>
        <Form.Item name="referredBy" label="Referred by" rules={[{ required: source === 'REFERRAL', message: 'Who referred them?' }]}>
          <Input />
        </Form.Item>
      </Col>
      <Col xs={24} md={12}>
        <Form.Item name="city" label="City / town">
          <CityInput />
        </Form.Item>
      </Col>
      <Col xs={24} md={12}>
        <Form.Item name="stateCode" label="State">
          <StateSelect allowClear />
        </Form.Item>
      </Col>
      <Col xs={24} md={12}>
        <Form.Item name="email" label="Email" rules={[{ type: 'email' }]}>
          <Input />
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
            <Form.Item name={['meta', 'solar', 'avgBill']} label="Average EB bill (₹)">
              <InputNumber min={0} style={{ width: '100%' }} />
            </Form.Item>
          </Col>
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
          <Col xs={12} md={8}>
            <Form.Item name={['meta', 'solar', 'ebConsumerNo']} label="EB service connection no.">
              <Input />
            </Form.Item>
          </Col>
          <Col xs={12} md={8}>
            <Form.Item name={['meta', 'solar', 'ebOffice']} label="EB office">
              <Input placeholder="Section office" />
            </Form.Item>
          </Col>
          <Col xs={24} md={16}>
            <Form.Item
              name="latLng"
              label="Site location (lat, long)"
              extra="Paste from Google Maps: long-press the site, then copy the numbers"
              rules={[{ validator: async (_, v) => { if (v && !parseLatLng(v)) throw new Error('Enter as 11.3410, 77.7172'); } }]}
            >
              <Input placeholder="11.3410, 77.7172" />
            </Form.Item>
          </Col>
          <Col xs={24} md={8} style={{ display: 'flex', alignItems: 'center' }}>
            <UseMyLocation />
          </Col>
        </>
      )}
      <Col xs={12} md={8}>
        <Form.Item name="expectedValue" label="Quoted / expected price (₹)">
          <InputNumber min={0} style={{ width: '100%' }} />
        </Form.Item>
      </Col>
      <Col xs={24} md={8}>
        <Form.Item name="assignedToId" label="Assigned to">
          <UserSelect />
        </Form.Item>
      </Col>
      <Col xs={24} md={8}>
        <Form.Item name="nextFollowUpAt" label="Next follow-up">
          <DatePicker showTime={{ format: 'h:mm A' }} format="DD MMM YYYY h:mm A" style={{ width: '100%' }} />
        </Form.Item>
      </Col>
      <Col span={24}>
        <Form.Item name="notes" label="Notes / discussion points">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Col>
    </Row>
  );
}

/** Form values → API body. */
export const leadPayload = (v: any, solar: boolean) => {
  const { latLng, ...rest } = v;
  const body: any = {
    ...rest,
    stateName: v.stateCode ? stateName(v.stateCode) : null,
    enquiryDate: v.enquiryDate ? dayjs(v.enquiryDate).hour(10).minute(0).second(0).toISOString() : undefined,
    nextFollowUpAt: v.nextFollowUpAt ? dayjs(v.nextFollowUpAt).toISOString() : null,
    expectedValue: v.expectedValue ?? null,
  };
  if (solar) {
    const s = { ...v.meta?.solar, ...(parseLatLng(latLng) ?? { lat: null, lng: null }) };
    body.meta = { ...v.meta, solar: Object.fromEntries(SOLAR_KEYS.map((k) => [k, s[k] === '' || s[k] === undefined ? null : s[k]])) };
  }
  return body;
};

/** Lead from the API → form values. */
export const leadFormValues = (lead: any) => {
  const s = lead.meta?.solar ?? {};
  return {
    ...lead,
    expectedValue: lead.expectedValue != null ? Number(lead.expectedValue) : null,
    enquiryDate: lead.enquiryDate ? dayjs(lead.enquiryDate) : dayjs(),
    nextFollowUpAt: lead.nextFollowUpAt ? dayjs(lead.nextFollowUpAt) : null,
    phone: phone(lead.phone),
    latLng: s.lat != null && s.lng != null ? `${s.lat}, ${s.lng}` : undefined,
  };
};

export default function LeadList() {
  const { can, hasFeature, user } = useAuth();
  const { message } = App.useApp();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const [form] = Form.useForm();
  const [open, setOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [page, setPage] = useState(1);
  const vf = useViewFilter();
  useFilterPageReset(setPage);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState<string[]>(params.get('status')?.split(',') ?? []);
  const [dueToday, setDueToday] = useState(params.get('due') === 'today');
  const solar = hasFeature('solar');

  const list = useQuery({
    queryKey: ['/leads', { page, q, status, dueToday, ...vf.params }],
    queryFn: async () =>
      (await api.get<Paged<any>>('/leads', { params: { page, q, status: status.join(',') || undefined, dueToday: dueToday || undefined, ...vf.params } })).data,
    placeholderData: (p) => p,
  });

  const create = useMutation({
    mutationFn: async (v: any) => (await api.post('/leads', leadPayload(v, solar))).data,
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
              options={options(LEAD_STATUSES.filter((s) => s !== 'LOST'))}
            />
            <Input.Search allowClear placeholder="Name, phone, number, town" onSearch={(v) => { setPage(1); setQ(v); }} style={{ width: 240 }} />
            {can('leads:write') && (
              <>
                <Button icon={<UploadOutlined />} onClick={() => setImportOpen(true)}>
                  Import from Excel
                </Button>
                <Button
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => {
                    form.resetFields();
                    form.setFieldsValue({ source: 'PHONE_CALL', customerType: 'RESIDENTIAL', assignedToId: user?.id, stateCode: '33', enquiryDate: dayjs() });
                    setOpen(true);
                  }}
                >
                  New lead
                </Button>
              </>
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
          { title: 'Enquiry', dataIndex: 'enquiryDate', render: date },
          { title: 'Name', dataIndex: 'name', render: (v) => v || <Typography.Text type="secondary">no name</Typography.Text> },
          { title: 'Phone', dataIndex: 'phone', render: phone },
          { title: 'City', dataIndex: 'city' },
          { title: 'Source', dataIndex: 'source', render: label },
          ...(solar
            ? [
                { title: 'Bill', align: 'right' as const, render: (_: unknown, r: any) => (r.meta?.solar?.avgBill ? inr(r.meta.solar.avgBill).replace(/\.00$/, '') : '') },
                { title: 'kW', render: (_: unknown, r: any) => r.meta?.solar?.requiredKw ?? '' },
              ]
            : []),
          { title: 'Value', dataIndex: 'expectedValue', align: 'right' as const, render: (v: any) => (v ? inr(v) : '') },
          { title: 'Status', dataIndex: 'status', render: (v) => <StatusTag value={v} /> },
          {
            title: 'Next follow-up',
            dataIndex: 'nextFollowUpAt',
            render: (v) => (v ? <span style={{ color: dayjs(v).isBefore(dayjs().endOf('day')) ? '#cf1322' : undefined }}>{date(v)}</span> : ''),
          },
          { title: 'Assigned', render: (_, r) => r.assignedTo?.name },
        ]}
      />
      <Modal title="New lead" open={open} onCancel={() => setOpen(false)} onOk={() => form.submit()} confirmLoading={create.isPending} width={760} destroyOnClose>
        <Form form={form} layout="vertical" onFinish={(v) => create.mutate(v)}>
          <LeadFields solar={solar} />
        </Form>
      </Modal>
      {importOpen && <LeadImport onClose={() => setImportOpen(false)} />}
    </>
  );
}
