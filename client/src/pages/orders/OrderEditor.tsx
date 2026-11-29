import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { App, Button, Card, Col, DatePicker, Form, Input, Row, Space, Tag } from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { api, errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { CustomerSelect, PageHeader, StateSelect } from '../../components/common';
import ItemsEditor, { cleanItems, emptyLine } from '../../components/ItemsEditor';

/** Direct sales order without a quotation (e.g. counter sale or repeat order). */
export default function OrderEditor() {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const { settings } = useAuth();
  const [form] = Form.useForm();
  const [customer, setCustomer] = useState<any | null>(null);
  const placeOfSupply = Form.useWatch('placeOfSupply', form);
  const interState = !!placeOfSupply && !!settings && placeOfSupply !== settings.stateCode;

  useEffect(() => {
    if (settings) form.setFieldsValue({ orderDate: dayjs(), placeOfSupply: settings.stateCode, items: [{ ...emptyLine }] });
  }, [settings, form]);

  const save = useMutation({
    mutationFn: async (v: any) =>
      (
        await api.post('/orders', {
          customerId: v.customerId,
          subject: v.subject,
          orderDate: v.orderDate?.toISOString(),
          placeOfSupply: v.placeOfSupply,
          notes: v.notes,
          items: cleanItems(v.items),
        })
      ).data,
    onSuccess: (o) => {
      message.success(`Order ${o.number} created`);
      qc.invalidateQueries({ queryKey: ['/orders'] });
      navigate(`/orders/${o.id}`);
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  return (
    <>
      <PageHeader
        title="New sales order"
        extra={
          <>
            <Button onClick={() => navigate(-1)}>Cancel</Button>
            <Button type="primary" loading={save.isPending} onClick={() => form.submit()}>
              Create order
            </Button>
          </>
        }
      />
      <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)} requiredMark="optional">
        <Card size="small" style={{ marginBottom: 16 }}>
          <Row gutter={12}>
            <Col xs={24} md={10}>
              <Form.Item name="customerId" label="Customer" rules={[{ required: true }]}>
                <CustomerSelect
                  initial={customer}
                  onPick={(c) => {
                    setCustomer(c ?? null);
                    if (c) form.setFieldsValue({ placeOfSupply: c.stateCode });
                  }}
                />
              </Form.Item>
            </Col>
            <Col xs={12} md={6}>
              <Form.Item name="orderDate" label="Order date">
                <DatePicker format="DD MMM YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
            <Col xs={12} md={8}>
              <Form.Item
                name="placeOfSupply"
                label={<Space>Place of supply {placeOfSupply && <Tag color={interState ? 'orange' : 'green'}>{interState ? 'IGST' : 'CGST + SGST'}</Tag>}</Space>}
                rules={[{ required: true }]}
              >
                <StateSelect />
              </Form.Item>
            </Col>
            <Col span={24}>
              <Form.Item name="subject" label="Subject">
                <Input />
              </Form.Item>
            </Col>
          </Row>
        </Card>
        <Card size="small" title="Items" style={{ marginBottom: 16 }}>
          <ItemsEditor form={form} interState={interState} />
        </Card>
        <Card size="small">
          <Form.Item name="notes" label="Notes">
            <Input.TextArea rows={3} />
          </Form.Item>
        </Card>
      </Form>
    </>
  );
}
