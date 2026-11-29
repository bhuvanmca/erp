import { useEffect } from 'react';
import { App, Button, Card, Form, InputNumber, Switch, Typography } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../../api/client';

export default function SolarSettings() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm();
  const { data } = useQuery({ queryKey: ['solar', 'settings'], queryFn: async () => (await api.get('/solar/settings')).data });
  useEffect(() => {
    if (data) form.setFieldsValue({ genPerKwPerDay: Number(data.genPerKwPerDay), subsidyEnabled: data.subsidyEnabled });
  }, [data, form]);
  const save = useMutation({
    mutationFn: async (v: any) => api.put('/solar/settings', v),
    onSuccess: () => {
      message.success('Solar settings saved');
      qc.invalidateQueries({ queryKey: ['solar'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });
  return (
    <Card size="small" title="Solar sizing" style={{ maxWidth: 560 }}>
      <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)}>
        <Form.Item
          name="genPerKwPerDay"
          label="Average generation (units per kW per day)"
          extra="Used to size a system from the monthly electricity bill. About 4 to 4.5 is typical for South India."
          rules={[{ required: true }]}
        >
          <InputNumber min={1} max={8} step={0.1} />
        </Form.Item>
        <Form.Item name="subsidyEnabled" label="Suggest PM Surya Ghar subsidy on residential on-grid quotes" valuePropName="checked">
          <Switch />
        </Form.Item>
        <Typography.Paragraph type="secondary" style={{ fontSize: 12 }}>
          Default slabs: ₹30,000/kW up to 2 kW, ₹18,000 for the 3rd kW, capped at ₹78,000. The amount stays editable on each quotation.
          Check the scheme portal for current rules.
        </Typography.Paragraph>
        <Button type="primary" htmlType="submit" loading={save.isPending}>
          Save
        </Button>
      </Form>
    </Card>
  );
}
