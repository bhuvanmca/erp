import { useEffect } from 'react';
import { Alert, App, Button, Card, Col, Descriptions, Form, Input, Radio, Row, Spin, Switch, Typography } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, errorMessage } from '../api/client';
import { PageHeader } from '../components/common';
import { dateTime } from '../lib/format';
import { ago, bytes, duration } from './format';

/** Maintenance mode, the announcement banner, and how the Pi is doing. */
export default function System() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const [form] = Form.useForm();
  const dash = useQuery({ queryKey: ['/admin/dashboard'], queryFn: async () => (await api.get('/admin/dashboard')).data });
  const health = useQuery({ queryKey: ['/admin/health'], queryFn: async () => (await api.get('/admin/health')).data, refetchInterval: 15_000 });
  const maintenance = Form.useWatch('maintenanceMode', form);

  useEffect(() => {
    if (dash.data?.system) form.setFieldsValue({ announcementLevel: 'info', ...dash.data.system });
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

  const h = health.data;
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
          <Card size="small" title="Raspberry Pi health" extra={<Typography.Text type="secondary">refreshes every 15 s</Typography.Text>}>
            {!h ? (
              <Spin />
            ) : (
              <Descriptions size="small" column={1} bordered>
                <Descriptions.Item label="Database">{h.database.ok ? `Online, answered in ${h.database.ms} ms (${bytes(h.database.bytes)})` : 'Not reachable'}</Descriptions.Item>
                <Descriptions.Item label="CPU temperature">{h.cpuTempC != null ? `${h.cpuTempC} °C` : 'Not available'}{h.cpuTempC > 75 ? ' (hot: check the case fan and airflow)' : ''}</Descriptions.Item>
                <Descriptions.Item label="Load (1 / 5 / 15 min)">{h.load.join(' / ')} on {h.cpus} cores</Descriptions.Item>
                <Descriptions.Item label="Memory">{bytes(h.memory.totalBytes - h.memory.freeBytes)} used of {bytes(h.memory.totalBytes)}</Descriptions.Item>
                <Descriptions.Item label="SD card">{h.disk ? `${bytes(h.disk.freeBytes)} free of ${bytes(h.disk.totalBytes)}` : 'Not available'}</Descriptions.Item>
                <Descriptions.Item label="Pi running for">{duration(h.hostUptimeSec)}</Descriptions.Item>
                <Descriptions.Item label="App started">{`${dateTime(h.apiStartedAt)} (${ago(h.apiStartedAt)})`}</Descriptions.Item>
                <Descriptions.Item label="Node.js">{h.node}</Descriptions.Item>
              </Descriptions>
            )}
          </Card>
        </Col>
      </Row>
    </>
  );
}
