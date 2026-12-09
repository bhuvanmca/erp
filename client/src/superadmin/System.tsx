import { useEffect } from 'react';
import { Alert, App, Button, Card, Col, Form, Input, Radio, Row, Spin, Switch } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import { PageHeader } from '../components/common';
import PiHealth from './PiHealth';

/** Maintenance mode, the announcement banner, and how the Pi is doing. */
export default function System() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm();
  const dash = useQuery({ queryKey: ['/admin/dashboard'], queryFn: async () => (await api.get('/admin/dashboard')).data });
  const maintenance = Form.useWatch('maintenanceMode', form);

  useEffect(() => {
    const sys = dash.data?.system;
    if (sys) form.setFieldsValue({ ...sys, announcementLevel: sys.announcementLevel ?? 'info' });
  }, [dash.data, form]);

  const save = useMutation({
    mutationFn: async (v: any) => (await api.put('/admin/system', v)).data,
    onSuccess: () => {
      message.success('Saved');
      qc.invalidateQueries({ queryKey: ['/admin/dashboard'] });
      qc.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  return (
    <>
      <PageHeader title="System" />
      <Row gutter={16}>
        <Col xs={24} lg={12}>
          <Card size="small" title="Maintenance and announcement">
            {!dash.data ? (
              <Spin />
            ) : (
              <Form form={form} layout="vertical" onFinish={(v) => save.mutate(v)}>
                <Form.Item name="maintenanceMode" label="Maintenance mode" valuePropName="checked" extra="While on, only super admins can use the ERP; everyone else sees the message below.">
                  <Switch checkedChildren="On" unCheckedChildren="Off" />
                </Form.Item>
                {maintenance && <Alert type="warning" showIcon style={{ marginBottom: 12 }} message="Staff are locked out until you switch this off." />}
                <Form.Item name="maintenanceMessage" label="Maintenance message">
                  <Input.TextArea rows={2} maxLength={500} placeholder="The ERP is down for maintenance. Please try again shortly." />
                </Form.Item>
                <Form.Item name="announcement" label="Announcement banner" extra="Shown at the top of every page for all users. Leave empty for none.">
                  <Input.TextArea rows={2} maxLength={500} placeholder="e.g. The ERP will be offline on Sunday 10–11 am for an update." />
                </Form.Item>
                <Form.Item name="announcementLevel" label="Banner style">
                  <Radio.Group options={[{ value: 'info', label: 'Information (blue)' }, { value: 'warning', label: 'Warning (amber)' }]} />
                </Form.Item>
                <Button type="primary" htmlType="submit" loading={save.isPending}>
                  Save
                </Button>
              </Form>
            )}
          </Card>
        </Col>
        <Col xs={24} lg={12}>
          <PiHealth />
        </Col>
      </Row>
    </>
  );
}
