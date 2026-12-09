import { useState } from 'react';
import { Alert, Button, Form, Input, Typography } from 'antd';
import { LockOutlined, MailOutlined, SafetyOutlined } from '@ant-design/icons';
import { errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';

/** Email and password, then the authenticator code when the account has two-step verification. */
export default function LoginForm({ portal = 'erp' }: { portal?: 'erp' | 'superadmin' }) {
  const { login, loginWithCode } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [ticket, setTicket] = useState<string | null>(null);

  const run = async (fn: () => Promise<void>) => {
    setLoading(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      {error && <Alert type="error" message={error} showIcon style={{ marginBottom: 16 }} />}
      {ticket ? (
        <Form layout="vertical" onFinish={({ code }) => run(() => loginWithCode(ticket, code))}>
          <Typography.Paragraph type="secondary">Enter the 6-digit code from your authenticator app.</Typography.Paragraph>
          <Form.Item name="code" label="Code" rules={[{ required: true, pattern: /^\s*\d{3}\s?\d{3}\s*$/, message: 'Enter the 6-digit code' }]}>
            <Input prefix={<SafetyOutlined />} inputMode="numeric" autoComplete="one-time-code" maxLength={7} autoFocus />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={loading}>
            Verify
          </Button>
          <Button type="link" block onClick={() => setTicket(null)} style={{ marginTop: 4 }}>
            Back
          </Button>
        </Form>
      ) : (
        <Form
          layout="vertical"
          onFinish={({ email, password }) =>
            run(async () => {
              const r = await login(email, password, portal);
              if (!r.done) setTicket(r.ticket);
            })
          }
        >
          <Form.Item name="email" label="Email" rules={[{ required: true, type: 'email' }]}>
            <Input prefix={<MailOutlined />} autoComplete="username" autoFocus />
          </Form.Item>
          <Form.Item name="password" label="Password" rules={[{ required: true }]}>
            <Input.Password prefix={<LockOutlined />} autoComplete="current-password" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block loading={loading}>
            Sign in
          </Button>
        </Form>
      )}
    </>
  );
}
