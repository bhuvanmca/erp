import { useEffect } from 'react';
import { App, Button, Card, Checkbox, Col, Form, Input, InputNumber, Row, Space, Tabs, Typography } from 'antd';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader, StateSelect } from '../../components/common';
import { stateName } from '../../lib/states';
import SolarSettings from '../../modules/solar/SolarSettings';

export default function Settings({ embedded = false }: { embedded?: boolean }) {
  const { settings, hasFeature } = useAuth();
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm();

  useEffect(() => {
    if (settings) form.setFieldsValue(settings);
  }, [settings, form]);

  const save = useMutation({
    mutationFn: async (v: any) => api.put('/settings', { ...v, stateName: stateName(v.stateCode) }),
    onSuccess: () => {
      message.success('Settings saved');
      qc.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  const company = (
    <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)}>
      <Row gutter={16}>
        <Col xs={24} md={12}>
          <Card size="small" title="Company">
            <Form.Item name="name" label="Company name" rules={[{ required: true }]}>
              <Input />
            </Form.Item>
            <Form.Item name="gstin" label="GSTIN">
              <Input style={{ textTransform: 'uppercase' }} maxLength={15} />
            </Form.Item>
            <Form.Item name="stateCode" label="State (decides CGST+SGST vs IGST)" rules={[{ required: true }]}>
              <StateSelect />
            </Form.Item>
            <Form.Item name="address" label="Address">
              <Input.TextArea rows={3} />
            </Form.Item>
            <Space.Compact block>
              <Form.Item name="phone" label="Phone" style={{ flex: 1 }}>
                <Input />
              </Form.Item>
              <Form.Item name="email" label="Email" style={{ flex: 1 }}>
                <Input />
              </Form.Item>
            </Space.Compact>
            <Form.Item name="website" label="Website">
              <Input />
            </Form.Item>
          </Card>
        </Col>
        <Col xs={24} md={12}>
          <Card size="small" title="Bank details (printed on quotations)">
            <Form.Item name="bankName" label="Bank & branch">
              <Input />
            </Form.Item>
            <Form.Item name="bankAccount" label="Account number">
              <Input />
            </Form.Item>
            <Form.Item name="bankIfsc" label="IFSC">
              <Input style={{ textTransform: 'uppercase' }} />
            </Form.Item>
          </Card>
          <Card size="small" title="Quotations" style={{ marginTop: 16 }}>
            <Form.Item name="quoteValidityDays" label="Default validity (days)" rules={[{ required: true }]}>
              <InputNumber min={1} max={365} />
            </Form.Item>
            <Form.Item name="quoteTerms" label="Default terms & conditions">
              <Input.TextArea rows={5} />
            </Form.Item>
          </Card>
          <Card size="small" title="Add-on modules" style={{ marginTop: 16 }}>
            <Form.Item name="features" noStyle>
              <Checkbox.Group style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {settings?.availableFeatures?.map((f) => (
                  <Checkbox key={f.key} value={f.key}>
                    <b>{f.label}</b> <Typography.Text type="secondary">— {f.description}</Typography.Text>
                  </Checkbox>
                ))}
              </Checkbox.Group>
            </Form.Item>
          </Card>
        </Col>
      </Row>
      <Button type="primary" htmlType="submit" loading={save.isPending} style={{ marginTop: 16 }}>
        Save settings
      </Button>
    </Form>
  );

  return (
    <>
      {!embedded && <PageHeader title="Company settings" />}
      <Tabs
        items={[
          { key: 'company', label: 'Company', children: company },
          ...(hasFeature('solar') ? [{ key: 'solar', label: 'Solar', children: <SolarSettings /> }] : []),
        ]}
      />
    </>
  );
}
