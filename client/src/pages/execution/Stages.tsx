import { Col, DatePicker, Form, Input, InputNumber, Rate, Row, Select, Switch, Tag } from 'antd';
import dayjs from 'dayjs';
import { ProductSelect, SupplierSelect } from '../../components/common';
import { inr } from '../../lib/format';
import { DATA_DOCUMENTS, EXEC_STATUSES, MATERIAL_ORDER_STATUSES } from '../../lib/labels';
import StagePage, { statusField } from './StagePage';

const dateField = (name: string, label: string, required = false) => (
  <Form.Item name={name} label={label} rules={required ? [{ required: true }] : undefined}>
    <DatePicker format="DD MMM YYYY" style={{ width: '100%' }} />
  </Form.Item>
);

export function SiteVisits() {
  return (
    <StagePage
      title="Site visits"
      stage="site-visits"
      dateFields={[{ name: 'visitDate', title: 'Visit date' }]}
      statuses={EXEC_STATUSES}
      defaults={{ status: 'PLANNED' }}
      columns={[
        { title: 'Contact person', dataIndex: 'contactPerson' },
        { title: 'Findings', dataIndex: 'findings', ellipsis: true, width: 260 },
      ]}
      fields={() => (
        <>
          <Row gutter={12}>
            <Col span={8}>{dateField('visitDate', 'Visit date', true)}</Col>
            <Col span={8}>{statusField(EXEC_STATUSES)}</Col>
            <Col span={8}>
              <Form.Item name="contactPerson" label="Contact person at site">
                <Input />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="findings" label="Findings">
            <Input.TextArea rows={3} placeholder="Roof condition, shading, cable route, access, anything that affects the work" />
          </Form.Item>
        </>
      )}
    />
  );
}

export function DataCollections() {
  return (
    <StagePage
      title="Data collection"
      stage="data-collections"
      dateFields={[{ name: 'collectedDate', title: 'Collected on' }]}
      statuses={EXEC_STATUSES}
      defaults={{ status: 'PLANNED', documents: [] }}
      columns={[
        {
          title: 'Documents received',
          dataIndex: 'documents',
          render: (v: string[]) => v?.map((d) => <Tag key={d}>{d}</Tag>),
        },
      ]}
      fields={() => (
        <>
          <Row gutter={12}>
            <Col span={12}>{dateField('collectedDate', 'Collected on', true)}</Col>
            <Col span={12}>{statusField(EXEC_STATUSES)}</Col>
          </Row>
          <Form.Item name="documents" label="Documents received" extra="Pick from the list or type a new one and press Enter">
            <Select mode="tags" options={DATA_DOCUMENTS.map((d) => ({ value: d, label: d }))} />
          </Form.Item>
          <Form.Item name="details" label="Details collected">
            <Input.TextArea rows={3} placeholder="EB consumer number, sanctioned load, meter type, bank details…" />
          </Form.Item>
        </>
      )}
    />
  );
}

export function MaterialOrders() {
  return (
    <StagePage
      title="Material orders"
      stage="material-orders"
      dateFields={[
        { name: 'orderDate', title: 'Ordered on' },
        { name: 'expectedDate', title: 'Expected' },
        { name: 'deliveredDate', title: 'Delivered' },
      ]}
      statuses={MATERIAL_ORDER_STATUSES}
      numberFields={['amount']}
      defaults={{ status: 'REQUESTED' }}
      columns={[
        { title: 'Supplier', key: 'supplier', render: (_, r) => r.supplier?.name },
        { title: 'Materials', dataIndex: 'materials', ellipsis: true, width: 240 },
        { title: 'Amount', dataIndex: 'amount', align: 'right', render: (v) => (v == null ? '' : inr(v)) },
      ]}
      fields={({ editing }) => (
        <>
          <Row gutter={12}>
            <Col span={8}>{dateField('orderDate', 'Ordered on', true)}</Col>
            <Col span={8}>{dateField('expectedDate', 'Expected delivery')}</Col>
            <Col span={8}>{dateField('deliveredDate', 'Delivered on')}</Col>
          </Row>
          <Row gutter={12}>
            <Col span={10}>
              <Form.Item name="supplierId" label="Supplier">
                <SupplierSelect initial={editing?.supplier ?? undefined} />
              </Form.Item>
            </Col>
            <Col span={7}>
              <Form.Item name="amount" label="Amount (₹)">
                <InputNumber min={0} style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={7}>{statusField(MATERIAL_ORDER_STATUSES)}</Col>
          </Row>
          <Form.Item name="materials" label="Materials" rules={[{ required: true, message: 'List the materials' }]}>
            <Input.TextArea rows={3} placeholder="e.g. 6 × 550 W panels, 1 × 3 kW inverter, 40 m DC cable, mounting structure" />
          </Form.Item>
        </>
      )}
    />
  );
}

export function Installations() {
  return (
    <StagePage
      title="Installations"
      stage="installations"
      dateFields={[
        { name: 'startDate', title: 'Start' },
        { name: 'completedDate', title: 'Completed' },
      ]}
      statuses={EXEC_STATUSES}
      defaults={{ status: 'PLANNED' }}
      columns={[{ title: 'Team', dataIndex: 'team', ellipsis: true, width: 200 }]}
      fields={() => (
        <>
          <Row gutter={12}>
            <Col span={8}>{dateField('startDate', 'Start date', true)}</Col>
            <Col span={8}>{dateField('completedDate', 'Completed on')}</Col>
            <Col span={8}>{statusField(EXEC_STATUSES)}</Col>
          </Row>
          <Form.Item name="team" label="Installation team">
            <Input placeholder="Crew members on site" />
          </Form.Item>
        </>
      )}
    />
  );
}

export function PostInstallations() {
  return (
    <StagePage
      title="Post installation"
      stage="post-installations"
      dateFields={[{ name: 'inspectionDate', title: 'Inspection date' }]}
      statuses={EXEC_STATUSES}
      defaults={{ status: 'PLANNED', handoverDone: false }}
      columns={[
        { title: 'Handover', dataIndex: 'handoverDone', render: (v: boolean) => (v ? <Tag color="green">Done</Tag> : <Tag>Pending</Tag>) },
        { title: 'Rating', dataIndex: 'rating', render: (v: number | null) => (v ? <Rate disabled value={v} style={{ fontSize: 14 }} /> : '') },
        { title: 'Feedback', dataIndex: 'customerFeedback', ellipsis: true, width: 220 },
      ]}
      fields={() => (
        <>
          <Row gutter={12}>
            <Col span={8}>{dateField('inspectionDate', 'Inspection date', true)}</Col>
            <Col span={8}>{statusField(EXEC_STATUSES)}</Col>
            <Col span={8}>
              <Form.Item name="handoverDone" label="Handed over to customer" valuePropName="checked">
                <Switch />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="rating" label="Customer rating">
            <Rate />
          </Form.Item>
          <Form.Item name="customerFeedback" label="Customer feedback">
            <Input.TextArea rows={2} />
          </Form.Item>
        </>
      )}
    />
  );
}

const warrantyTag = (end: string) =>
  dayjs(end).isBefore(dayjs(), 'day') ? <Tag color="red">Expired</Tag> : <Tag color="green">Active</Tag>;

export function Warranties() {
  return (
    <StagePage
      title="Warranty details"
      stage="warranties"
      dateFields={[
        { name: 'startDate', title: 'Starts' },
        { name: 'endDate', title: 'Ends' },
      ]}
      columns={[
        { title: 'Item', dataIndex: 'itemDescription', ellipsis: true, width: 220 },
        { title: 'Serial no.', dataIndex: 'serialNo' },
        { title: 'Provider', dataIndex: 'provider' },
        { title: 'Warranty', key: 'state', render: (_, r) => warrantyTag(r.endDate) },
      ]}
      fields={({ editing, form }) => (
        <>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item name="productId" label="Product">
                <ProductSelect
                  initial={editing?.product ?? undefined}
                  onPick={(p) => {
                    if (p && !form.getFieldValue('itemDescription')) form.setFieldValue('itemDescription', p.name);
                  }}
                />
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item name="serialNo" label="Serial number">
                <Input />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="itemDescription" label="Item" rules={[{ required: true, message: 'Describe the item under warranty' }]}>
            <Input />
          </Form.Item>
          <Row gutter={12}>
            <Col span={8}>{dateField('startDate', 'Starts on', true)}</Col>
            <Col span={8}>
              <Form.Item name="endDate" label="Ends on" extra="Leave empty to use the product's warranty period">
                <DatePicker format="DD MMM YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="provider" label="Provided by">
                <Select
                  allowClear
                  options={[
                    { value: 'Manufacturer', label: 'Manufacturer' },
                    { value: 'Company', label: 'Our company' },
                  ]}
                />
              </Form.Item>
            </Col>
          </Row>
        </>
      )}
    />
  );
}
