import { useState } from 'react';
import { Alert, App, Button, Card, Col, Form, Input, Modal, Result, Row, Space, Spin, Table, Tag, Typography } from 'antd';
import { SafetyCertificateOutlined } from '@ant-design/icons';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'qrcode';
import { api, errorMessage } from '../api/client';
import { PageHeader } from '../components/common';
import { dateTime } from '../lib/format';

/** Turn two-step verification on or off for the signed-in super admin. */
function MyTwoStep() {
  const { message } = App.useApp();
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ['/auth/2fa'], queryFn: async () => (await api.get('/auth/2fa')).data as { enabled: boolean; since: string | null } });
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [disableOpen, setDisableOpen] = useState(false);

  const start = useMutation({
    mutationFn: async () => (await api.post('/auth/2fa/setup')).data as { secret: string; uri: string },
    onSuccess: async (r) => setSetup({ secret: r.secret, qr: await QRCode.toDataURL(r.uri, { width: 220, margin: 1 }) }),
    onError: (e) => message.error(errorMessage(e)),
  });
  const enable = useMutation({
    mutationFn: async (code: string) => api.post('/auth/2fa/enable', { code }),
    onSuccess: () => {
      message.success('Two-step verification is on. You will be asked for a code each time you sign in.');
      setSetup(null);
      qc.invalidateQueries({ queryKey: ['/auth/2fa'] });
      qc.invalidateQueries({ queryKey: ['/admin/users-security'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });
  const disable = useMutation({
    mutationFn: async (v: { password: string; code: string }) => api.post('/auth/2fa/disable', v),
    onSuccess: () => {
      message.success('Two-step verification is off');
      setDisableOpen(false);
      qc.invalidateQueries({ queryKey: ['/auth/2fa'] });
      qc.invalidateQueries({ queryKey: ['/admin/users-security'] });
    },
    onError: (e) => message.error(errorMessage(e)),
  });

  if (status.isLoading) return <Spin />;
  const on = status.data?.enabled;

  return (
    <Card size="small" title={<Space><SafetyCertificateOutlined />Your two-step verification</Space>}>
      {on ? (
        <Space direction="vertical">
          <Alert type="success" showIcon message={`On since ${dateTime(status.data?.since)}`} description="Signing in asks for a 6-digit code from your authenticator app." />
          <Button danger onClick={() => setDisableOpen(true)}>Turn off</Button>
        </Space>
      ) : setup ? (
        <Row gutter={24}>
          <Col flex="none">
            <img src={setup.qr} alt="QR code for the authenticator app" width={220} height={220} />
          </Col>
          <Col flex="auto" style={{ minWidth: 240 }}>
            <ol style={{ paddingLeft: 18 }}>
              <li>Open Google Authenticator or Microsoft Authenticator on your phone and add an account.</li>
              <li>Scan this QR code. If you can't scan it, type this key: <Typography.Text code copyable>{setup.secret}</Typography.Text></li>
              <li>Enter the 6-digit code the app shows.</li>
            </ol>
            <Form layout="inline" onFinish={({ code }) => enable.mutate(code)}>
              <Form.Item name="code" rules={[{ required: true, pattern: /^\s*\d{3}\s?\d{3}\s*$/, message: '6 digits' }]}>
                <Input placeholder="123456" inputMode="numeric" maxLength={7} style={{ width: 140 }} autoComplete="one-time-code" />
              </Form.Item>
              <Button type="primary" htmlType="submit" loading={enable.isPending}>Turn on</Button>
              <Button type="link" onClick={() => setSetup(null)}>Cancel</Button>
            </Form>
          </Col>
        </Row>
      ) : (
        <Space direction="vertical">
          <Alert type="warning" showIcon message="Two-step verification is off" description="Anyone who learns your password can sign in as super admin. Turn it on: it takes a minute with an authenticator app." />
          <Button type="primary" onClick={() => start.mutate()} loading={start.isPending}>Set up two-step verification</Button>
        </Space>
      )}
      <Modal title="Turn off two-step verification" open={disableOpen} onCancel={() => setDisableOpen(false)} footer={null} destroyOnClose>
        <Form layout="vertical" onFinish={(v) => disable.mutate(v)}>
          <Form.Item name="password" label="Your password" rules={[{ required: true }]}>
            <Input.Password autoComplete="current-password" />
          </Form.Item>
          <Form.Item name="code" label="Current code from the app" rules={[{ required: true }]}>
            <Input inputMode="numeric" maxLength={7} />
          </Form.Item>
          <Button danger type="primary" htmlType="submit" block loading={disable.isPending}>Turn off</Button>
        </Form>
      </Modal>
    </Card>
  );
}

/** Two-step verification, who has it, and failed sign-in attempts. */
export default function Security() {
  const users = useQuery({ queryKey: ['users'], queryFn: async () => (await api.get('/users')).data as any[] });
  const sec = useQuery({ queryKey: ['/admin/users-security'], queryFn: async () => (await api.get('/admin/users-security')).data as Record<number, { twoFactor: boolean }> });
  const failed = useQuery({ queryKey: ['/admin/failed-logins'], queryFn: async () => (await api.get('/admin/failed-logins', { params: { days: 30 } })).data as any[] });

  return (
    <>
      <PageHeader title="Security" />
      <MyTwoStep />
      <Row gutter={16} style={{ marginTop: 16 }}>
        <Col xs={24} lg={10}>
          <Card size="small" title="Two-step verification by user">
            <Table
              size="small"
              rowKey="id"
              pagination={false}
              loading={users.isLoading}
              dataSource={(users.data ?? []).filter((u) => u.active)}
              columns={[
                { title: 'User', render: (_, u) => u.name },
                { title: 'Role', render: (_, u) => u.role?.name },
                { title: 'Two-step', render: (_, u) => (sec.data?.[u.id]?.twoFactor ? <Tag color="green">On</Tag> : <Tag>Off</Tag>) },
              ]}
            />
            <Typography.Paragraph type="secondary" style={{ marginTop: 8, marginBottom: 0, fontSize: 12 }}>
              Each person turns it on from their own account. A lost phone can be reset from Users.
            </Typography.Paragraph>
          </Card>
        </Col>
        <Col xs={24} lg={14}>
          <Card size="small" title="Failed sign-ins, last 30 days">
            {failed.data && failed.data.length === 0 ? (
              <Result status="success" title="No failed sign-ins" style={{ padding: 16 }} />
            ) : (
              <Table
                size="small"
                rowKey="id"
                loading={failed.isLoading}
                dataSource={failed.data}
                pagination={{ pageSize: 10, showSizeChanger: false }}
                columns={[
                  { title: 'When', dataIndex: 'createdAt', render: dateTime },
                  { title: 'Email tried', render: (_, r) => r.data?.email },
                  { title: 'Reason', render: (_, r) => r.data?.reason },
                  { title: 'From', render: (_, r) => <Typography.Text type="secondary">{r.data?.ip}</Typography.Text> },
                ]}
              />
            )}
          </Card>
        </Col>
      </Row>
    </>
  );
}
