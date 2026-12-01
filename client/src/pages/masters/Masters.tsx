import { Col, Form, Input, Row, Select, Switch, Tag } from 'antd';
import CrudPage from '../../components/CrudPage';
import { StateSelect } from '../../components/common';
import { useAuth } from '../../auth/AuthContext';
import { CUSTOMER_TYPES, label, options } from '../../lib/labels';
import { stateName } from '../../lib/states';
import { date, normalizePhone, phone } from '../../lib/format';

const activeTag = (v: boolean) => (v ? <Tag color="green">Active</Tag> : <Tag>Inactive</Tag>);
const withState = (v: any) => ({ ...v, stateName: stateName(v.stateCode) });

export function Categories() {
  return (
    <CrudPage
      title="Categories"
      endpoint="/categories"
      perm="products"
      defaults={{ active: true }}
      columns={[
        { title: 'Name', dataIndex: 'name' },
        { title: 'Status', dataIndex: 'active', render: activeTag },
      ]}
      fields={() => (
        <>
          <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
            <Input />
          </Form.Item>
          <Form.Item name="active" label="Active" valuePropName="checked">
            <Switch />
          </Form.Item>
        </>
      )}
    />
  );
}

export function Warehouses() {
  return (
    <CrudPage
      title="Warehouses"
      endpoint="/warehouses"
      perm="warehouses"
      defaults={{ active: true }}
      columns={[
        { title: 'Code', dataIndex: 'code' },
        { title: 'Name', dataIndex: 'name' },
        { title: 'Address', dataIndex: 'address' },
        { title: 'Status', dataIndex: 'active', render: activeTag },
      ]}
      fields={() => (
        <>
          <Row gutter={12}>
            <Col span={8}>
              <Form.Item name="code" label="Code" rules={[{ required: true }]}>
                <Input style={{ textTransform: 'uppercase' }} />
              </Form.Item>
            </Col>
            <Col span={16}>
              <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
                <Input />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="address" label="Address">
            <Input.TextArea rows={2} />
          </Form.Item>
          <Form.Item name="active" label="Active" valuePropName="checked">
            <Switch />
          </Form.Item>
        </>
      )}
    />
  );
}

export function Suppliers() {
  return (
    <CrudPage
      title="Suppliers"
      endpoint="/suppliers"
      perm="suppliers"
      defaults={{ active: true, stateCode: '33' }}
      toPayload={withState}
      columns={[
        { title: 'Name', dataIndex: 'name' },
        { title: 'Contact', dataIndex: 'contactPerson' },
        { title: 'Phone', dataIndex: 'phone' },
        { title: 'State', dataIndex: 'stateName' },
        { title: 'GSTIN', dataIndex: 'gstin' },
        { title: 'Status', dataIndex: 'active', render: activeTag },
      ]}
      fields={() => (
        <Row gutter={12}>
          <Col span={24}>
            <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="contactPerson" label="Contact person">
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="phone" label="Phone">
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="email" label="Email" rules={[{ type: 'email' }]}>
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="gstin" label="GSTIN">
              <Input style={{ textTransform: 'uppercase' }} maxLength={15} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="stateCode" label="State" rules={[{ required: true }]}>
              <StateSelect />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="active" label="Active" valuePropName="checked">
              <Switch />
            </Form.Item>
          </Col>
          <Col span={24}>
            <Form.Item name="address" label="Address">
              <Input.TextArea rows={2} />
            </Form.Item>
          </Col>
        </Row>
      )}
    />
  );
}

export function Customers() {
  const { hasFeature } = useAuth();
  const solar = hasFeature('solar');
  return (
    <CrudPage
      title="Customers"
      endpoint="/customers"
      perm="customers"
      defaults={{ customerType: 'RESIDENTIAL', stateCode: '33' }}
      toPayload={withState}
      filters={(p, set) => (
        <Select
          allowClear
          placeholder="Type"
          style={{ width: 150 }}
          value={p.customerType}
          onChange={(v) => set({ customerType: v })}
          options={options(CUSTOMER_TYPES)}
        />
      )}
      columns={[
        { title: 'Name', dataIndex: 'name' },
        { title: 'Phone', dataIndex: 'phone', render: phone },
        { title: 'City', dataIndex: 'city' },
        { title: 'State', dataIndex: 'stateName' },
        { title: 'Type', dataIndex: 'customerType', render: label },
        { title: 'GSTIN', dataIndex: 'gstin' },
        { title: 'Added', dataIndex: 'createdAt', render: date },
      ]}
      fields={() => (
        <Row gutter={12}>
          <Col xs={24} md={16}>
            <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="customerType" label="Type">
              <Select options={options(CUSTOMER_TYPES)} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="phone" label="Mobile" rules={[{ required: true, validator: async (_, v) => { if (!normalizePhone(v)) throw new Error('10-digit mobile number'); } }]}>
              <Input />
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
          <Col xs={24} md={8}>
            <Form.Item name="city" label="City / town">
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="district" label="District">
              <Input />
            </Form.Item>
          </Col>
          <Col xs={24} md={8}>
            <Form.Item name="pincode" label="PIN code" rules={[{ pattern: /^\d{6}$/, message: '6 digits' }]}>
              <Input maxLength={6} />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="stateCode" label="State" rules={[{ required: true }]}>
              <StateSelect />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name="gstin" label="GSTIN (business customers)">
              <Input style={{ textTransform: 'uppercase' }} maxLength={15} />
            </Form.Item>
          </Col>
          {solar && (
            <Col xs={24} md={12}>
              <Form.Item name={['meta', 'solar', 'ebConsumerNo']} label="EB service connection no.">
                <Input />
              </Form.Item>
            </Col>
          )}
          <Col span={24}>
            <Form.Item name="notes" label="Notes">
              <Input.TextArea rows={2} />
            </Form.Item>
          </Col>
        </Row>
      )}
    />
  );
}
