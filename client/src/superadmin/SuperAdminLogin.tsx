import { Card, ConfigProvider, Typography } from 'antd';
import { SafetyCertificateOutlined } from '@ant-design/icons';
import LoginForm from '../components/LoginForm';
import { PORTAL_THEME } from './theme';

/** The super admin portal's own sign-in page. Only super admins get through. */
export default function SuperAdminLogin() {
  return (
    <ConfigProvider theme={PORTAL_THEME}>
      <div className="sa-login-page">
        <Card style={{ width: 400, maxWidth: '100%' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <SafetyCertificateOutlined style={{ fontSize: 26, color: '#6d4aff' }} />
            <Typography.Title level={3} style={{ margin: 0 }}>
              Super admin
            </Typography.Title>
          </div>
          <Typography.Paragraph type="secondary">Sign in to manage users, security, backups and the system.</Typography.Paragraph>
          <LoginForm portal="superadmin" />
          <Typography.Paragraph type="secondary" style={{ marginTop: 16, marginBottom: 0, fontSize: 12 }}>
            Staff sign in at the <a href="/login">main sign-in page</a>.
          </Typography.Paragraph>
        </Card>
      </div>
    </ConfigProvider>
  );
}
