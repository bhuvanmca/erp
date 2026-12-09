import { Button, Descriptions, Form, Input, InputNumber, Select, Table, Typography, type FormInstance } from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { ProductSelect } from './common';
import { documentTotals, lineAmounts } from '../lib/gst';
import { inr } from '../lib/format';
import { GST_RATES, UNITS } from '../lib/labels';

interface Props {
  form: FormInstance;
  interState: boolean;
  /** purchase: product + qty + rate + GST only, priced at purchase price */
  mode?: 'sales' | 'purchase';
}

export const emptyLine = { productId: null, description: '', hsn: '', qty: 1, unit: 'Nos', rate: 0, discountPct: 0, gstRate: 18 };

/** Editable line-item grid bound to the form field "items", with a live GST preview. */
export default function ItemsEditor({ form, interState, mode = 'sales' }: Props) {
  const items: any[] = Form.useWatch('items', form) ?? [];
  const totals = documentTotals(items.map((i) => ({ qty: i?.qty, rate: i?.rate, discountPct: i?.discountPct, gstRate: i?.gstRate })), interState);
  const sales = mode === 'sales';

  const pickProduct = (index: number, p: any) => {
    if (!p) return;
    const list = [...(form.getFieldValue('items') ?? [])];
    list[index] = {
      ...list[index],
      productId: p.id,
      description: p.name,
      hsn: p.hsn ?? '',
      unit: p.unit,
      rate: Number(sales ? p.salePrice : p.purchasePrice),
      gstRate: Number(p.gstRate),
      _product: p,
    };
    form.setFieldsValue({ items: list });
  };

  return (
    <Form.List name="items">
      {(fields, { add, remove }) => (
        <>
          <Table
            size="small"
            pagination={false}
            rowKey="key"
            dataSource={fields}
            scroll={{ x: 'max-content' }}
            columns={[
              { title: '#', width: 36, render: (_, __, i) => i + 1 },
              {
                title: 'Product',
                width: 260,
                render: (_, f) => (
                  <Form.Item name={[f.name, 'productId']} noStyle rules={sales ? [] : [{ required: true, message: 'Pick a product' }]}>
                    <ProductSelect
                      style={{ width: 250 }}
                      params={sales ? undefined : { type: 'GOODS' }}
                      initial={items[f.name]?._product}
                      onPick={(p) => pickProduct(f.name, p)}
                      placeholder={sales ? 'Product (optional)' : 'Product'}
                    />
                  </Form.Item>
                ),
              },
              ...(sales
                ? [
                    {
                      title: 'Description',
                      width: 260,
                      render: (_: unknown, f: any) => (
                        <Form.Item name={[f.name, 'description']} noStyle rules={[{ required: true, message: 'Description' }]}>
                          <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} style={{ width: 250 }} placeholder="Description" />
                        </Form.Item>
                      ),
                    },
                    {
                      title: 'HSN/SAC',
                      width: 100,
                      render: (_: unknown, f: any) => (
                        <Form.Item name={[f.name, 'hsn']} noStyle>
                          <Input style={{ width: 90 }} />
                        </Form.Item>
                      ),
                    },
                  ]
                : []),
              {
                title: 'Qty',
                width: 170,
                render: (_, f) => (
                  <div style={{ display: 'flex', gap: 4 }}>
                    <Form.Item name={[f.name, 'qty']} noStyle rules={[{ required: true }]}>
                      <InputNumber min={0.001} style={{ width: 90 }} />
                    </Form.Item>
                    {sales ? (
                      <Form.Item name={[f.name, 'unit']} noStyle>
                        <Select style={{ width: 75 }} options={UNITS.map((u) => ({ value: u, label: u }))} />
                      </Form.Item>
                    ) : (
                      <Typography.Text type="secondary" style={{ alignSelf: 'center' }}>
                        {items[f.name]?._product?.unit ?? ''}
                      </Typography.Text>
                    )}
                  </div>
                ),
              },
              {
                title: 'Rate (₹)',
                width: 120,
                render: (_, f) => (
                  <Form.Item name={[f.name, 'rate']} noStyle rules={[{ required: true }]}>
                    <InputNumber min={0} style={{ width: 110 }} />
                  </Form.Item>
                ),
              },
              ...(sales
                ? [
                    {
                      title: 'Disc %',
                      width: 80,
                      render: (_: unknown, f: any) => (
                        <Form.Item name={[f.name, 'discountPct']} noStyle>
                          <InputNumber min={0} max={100} style={{ width: 70 }} />
                        </Form.Item>
                      ),
                    },
                  ]
                : []),
              {
                title: 'GST %',
                width: 90,
                render: (_, f) => (
                  <Form.Item name={[f.name, 'gstRate']} noStyle rules={[{ required: true }]}>
                    <Select style={{ width: 80 }} options={GST_RATES.map((r) => ({ value: r, label: `${r}%` }))} />
                  </Form.Item>
                ),
              },
              {
                title: sales ? 'Price with GST' : 'Amount',
                align: 'right',
                width: 120,
                render: (_, f) => {
                  const i = items[f.name];
                  return i ? inr(lineAmounts({ qty: i.qty, rate: i.rate, discountPct: i.discountPct, gstRate: i.gstRate }, interState).total) : '';
                },
              },
              {
                title: '',
                width: 40,
                render: (_, f) => <Button type="text" danger icon={<DeleteOutlined />} onClick={() => remove(f.name)} aria-label="Remove line" />,
              },
            ]}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginTop: 8, gap: 16, flexWrap: 'wrap' }}>
            <Button icon={<PlusOutlined />} onClick={() => add({ ...emptyLine })}>
              Add line
            </Button>
            {sales ? (
              <Descriptions size="small" column={1} bordered style={{ minWidth: 280 }}>
                <Descriptions.Item label={<b>Total price (incl. GST)</b>}>
                  <b>{inr(totals.grandTotal)}</b>
                </Descriptions.Item>
              </Descriptions>
            ) : (
              <Descriptions size="small" column={1} bordered style={{ minWidth: 280 }}>
                <Descriptions.Item label="Taxable value">{inr(totals.taxableTotal)}</Descriptions.Item>
                {interState ? (
                  <Descriptions.Item label="IGST">{inr(totals.igstTotal)}</Descriptions.Item>
                ) : (
                  <>
                    <Descriptions.Item label="CGST">{inr(totals.cgstTotal)}</Descriptions.Item>
                    <Descriptions.Item label="SGST">{inr(totals.sgstTotal)}</Descriptions.Item>
                  </>
                )}
                {totals.roundOff !== 0 && <Descriptions.Item label="Round off">{inr(totals.roundOff)}</Descriptions.Item>}
                <Descriptions.Item label={<b>Grand total</b>}>
                  <b>{inr(totals.grandTotal)}</b>
                </Descriptions.Item>
              </Descriptions>
            )}
          </div>
        </>
      )}
    </Form.List>
  );
}

/** Strips UI-only fields before sending items to the API. */
export const cleanItems = (items: any[] = []) =>
  items.map(({ _product, ...i }) => ({
    ...i,
    productId: i.productId ?? null,
    qty: Number(i.qty),
    rate: Number(i.rate ?? 0),
    discountPct: Number(i.discountPct ?? 0),
    gstRate: Number(i.gstRate ?? 0),
  }));

/** Stored items (Decimal strings) → editable form rows. */
export const itemsToForm = (items: any[] = []) =>
  items.map((i) => ({
    id: i.id, // lets the API update a stored line in place; ignored where not needed
    productId: i.productId,
    description: i.description,
    hsn: i.hsn ?? '',
    qty: Number(i.qty),
    unit: i.unit,
    rate: Number(i.rate),
    discountPct: Number(i.discountPct ?? 0),
    gstRate: Number(i.gstRate),
    _product: i.product ?? undefined,
  }));
