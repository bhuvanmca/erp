import { Col, Form, Input, Row, Switch, Tag } from 'antd';
import CrudPage from '../../components/CrudPage';
import { StateSelect } from '../../components/common';
import { stateName } from '../../lib/states';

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
