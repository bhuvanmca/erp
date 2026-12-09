import { useState } from 'react';
import { Button, Col, Divider, Form, Input, InputNumber, Row, Select, Switch, Tag } from 'antd';
import { UploadOutlined } from '@ant-design/icons';
import CrudPage from '../../components/CrudPage';
import { CategorySelect } from '../../components/common';
import { useAuth } from '../../auth/AuthContext';
import { api } from '../../api/client';
import { inr } from '../../lib/format';
import { GST_RATES, UNITS } from '../../lib/labels';
import SolarSpecFields, { solarSpecToForm } from '../../modules/solar/SolarSpecFields';
import ProductImport from './ProductImport';

export default function Products() {
  const { hasFeature } = useAuth();
  const solar = hasFeature('solar');
  const [importOpen, setImportOpen] = useState(false);

  return (
    <>
      {importOpen && <ProductImport onClose={() => setImportOpen(false)} />}
      <CrudPage
        title="Products"
        actions={
          <Button icon={<UploadOutlined />} onClick={() => setImportOpen(true)}>
            Import from Excel
          </Button>
        }
        endpoint="/products"
        perm="products"
        modalWidth={760}
        numberFields={['gstRate', 'purchasePrice', 'salePrice', 'reorderLevel']}
        defaults={{ type: 'GOODS', unit: 'Nos', gstRate: 18, active: true, isSerialized: false, purchasePrice: 0, salePrice: 0 }}
        filters={(p, set) => (
          <Select
            allowClear
            placeholder="Type"
            style={{ width: 120 }}
            value={p.type}
            onChange={(v) => set({ type: v })}
            options={[
              { value: 'GOODS', label: 'Goods' },
              { value: 'SERVICE', label: 'Service' },
            ]}
          />
        )}
        toPayload={({ solarSpec, category, ...v }) => ({ ...v, categoryId: v.categoryId ?? null })}
        afterSave={async (saved, values) => {
          if (!solar) return;
          const spec = values.solarSpec;
          if (spec?.component) await api.put(`/solar/products/${saved.id}/spec`, spec);
          else if (saved.solarSpec) await api.delete(`/solar/products/${saved.id}/spec`);
        }}
        columns={[
          { title: 'SKU', dataIndex: 'sku' },
          { title: 'Name', dataIndex: 'name' },
          { title: 'Category', render: (_, r) => r.category?.name },
          { title: 'Type', dataIndex: 'type', render: (t) => (t === 'SERVICE' ? <Tag color="purple">Service</Tag> : <Tag>Goods</Tag>) },
          { title: 'Unit', dataIndex: 'unit' },
          { title: 'HSN/SAC', dataIndex: 'hsn' },
          { title: 'GST', dataIndex: 'gstRate', render: (v) => `${Number(v)}%` },
          { title: 'Sale price', dataIndex: 'salePrice', align: 'right', render: inr },
          ...(solar
            ? [
                {
                  title: 'Solar',
                  render: (_: unknown, r: any) =>
                    r.solarSpec ? (
                      <Tag color="gold">
                        {r.solarSpec.component}
                        {r.solarSpec.wattage ? ` ${r.solarSpec.wattage}Wp` : ''}
                        {r.solarSpec.capacityKw ? ` ${Number(r.solarSpec.capacityKw)}kW` : ''}
                      </Tag>
                    ) : null,
                },
              ]
            : []),
          { title: 'Status', dataIndex: 'active', render: (v) => (v ? <Tag color="green">Active</Tag> : <Tag>Inactive</Tag>) },
        ]}
        toForm={(row) => ({ ...row, solarSpec: solarSpecToForm(row.solarSpec) })}
        fields={({ editing }) => {
          return (
            <Row gutter={12}>
              <Col xs={24} md={8}>
                <Form.Item name="sku" label="SKU / code" rules={[{ required: true }]}>
                  <Input style={{ textTransform: 'uppercase' }} />
                </Form.Item>
              </Col>
              <Col xs={24} md={16}>
                <Form.Item name="name" label="Name" rules={[{ required: true, min: 2 }]}>
                  <Input />
                </Form.Item>
              </Col>
              <Col xs={12} md={8}>
                <Form.Item name="type" label="Type">
                  <Select
                    options={[
                      { value: 'GOODS', label: 'Goods (stocked)' },
                      { value: 'SERVICE', label: 'Service (not stocked)' },
                    ]}
                  />
                </Form.Item>
              </Col>
              <Col xs={12} md={8}>
                <Form.Item name="categoryId" label="Category">
                  <CategorySelect initial={editing?.category} />
                </Form.Item>
              </Col>
              <Col xs={12} md={8}>
                <Form.Item name="unit" label="Unit">
                  <Select options={UNITS.map((u) => ({ value: u, label: u }))} />
                </Form.Item>
              </Col>
              <Col xs={12} md={8}>
                <Form.Item name="brand" label="Brand">
                  <Input />
                </Form.Item>
              </Col>
              <Col xs={12} md={8}>
                <Form.Item name="model" label="Model">
                  <Input />
                </Form.Item>
              </Col>
              <Col xs={12} md={8}>
                <Form.Item name="hsn" label="HSN / SAC code">
                  <Input />
                </Form.Item>
              </Col>
              <Col xs={12} md={6}>
                <Form.Item name="gstRate" label="GST %" rules={[{ required: true }]}>
                  <Select options={GST_RATES.map((r) => ({ value: r, label: `${r}%` }))} />
                </Form.Item>
              </Col>
              <Col xs={12} md={6}>
                <Form.Item name="purchasePrice" label="Purchase price (₹)">
                  <InputNumber min={0} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col xs={12} md={6}>
                <Form.Item name="salePrice" label="Sale price (₹)">
                  <InputNumber min={0} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col xs={12} md={6}>
                <Form.Item name="warrantyMonths" label="Warranty (months)">
                  <InputNumber min={0} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col xs={12} md={8}>
                <Form.Item name="reorderLevel" label="Reorder level" tooltip="Shown as low stock at or below this quantity">
                  <InputNumber min={0} style={{ width: '100%' }} />
                </Form.Item>
              </Col>
              <Col xs={12} md={8}>
                <Form.Item name="isSerialized" label="Track serial numbers" valuePropName="checked">
                  <Switch />
                </Form.Item>
              </Col>
              <Col xs={12} md={8}>
                <Form.Item name="active" label="Active" valuePropName="checked">
                  <Switch />
                </Form.Item>
              </Col>
              {solar && (
                <Col span={24}>
                  <Divider orientation="left" plain>
                    Solar specs (optional)
                  </Divider>
                  <SolarSpecFields />
                </Col>
              )}
            </Row>
          );
        }}
      />
    </>
  );
}
