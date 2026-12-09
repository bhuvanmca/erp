import { useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Avatar, Button, ConfigProvider, Drawer, Dropdown, Grid, Layout, Menu, Tag, Typography } from 'antd';
import {
  AuditOutlined, CalendarOutlined, CloudServerOutlined, OrderedListOutlined, DashboardOutlined, DatabaseOutlined, ExportOutlined, LockOutlined, LogoutOutlined, MenuOutlined,
  SafetyCertificateOutlined, SettingOutlined, TeamOutlined, ToolOutlined, UserOutlined,
} from '@ant-design/icons';
import { useAuth } from '../auth/AuthContext';
import { PORTAL_THEME } from './theme';

const NAV = [
  { key: '/superadmin', label: 'Dashboard', icon: <DashboardOutlined /> },
  { key: '/superadmin/users', label: 'Users', icon: <TeamOutlined /> },
  { key: '/superadmin/roles', label: 'Roles & permissions', icon: <LockOutlined /> },
  { key: '/superadmin/settings', label: 'Company settings', icon: <SettingOutlined /> },
  { key: '/superadmin/activity', label: 'Activity log', icon: <AuditOutlined /> },
  { key: '/superadmin/records', label: 'Fix records', icon: <ToolOutlined /> },
  { key: '/superadmin/stages', label: 'Execution stages', icon: <OrderedListOutlined /> },
  { key: '/superadmin/years', label: 'Financial years', icon: <CalendarOutlined /> },
  { key: '/superadmin/security', label: 'Security', icon: <SafetyCertificateOutlined /> },
  { key: '/superadmin/backups', label: 'Backups & data', icon: <DatabaseOutlined /> },
  { key: '/superadmin/system', label: 'System', icon: <CloudServerOutlined /> },
];

/** The super admin portal's own frame: sidebar, header with "Open ERP", and the page. */
export default function SuperAdminLayout() {
  const { user, logout, settings } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const mobile = !Grid.useBreakpoint().md;
  const [drawer, setDrawer] = useState(false);
  const selected = NAV.find((n) => n.key !== '/superadmin' && location.pathname.startsWith(n.key))?.key ?? '/superadmin';

  const menu = (
    <Menu
      theme="dark"
      mode="inline"
      selectedKeys={[selected]}
      items={NAV}
      onClick={({ key }) => {
        navigate(key);
        setDrawer(false);
      }}
    />
  );
  const logo = (
    <div className="sa-logo">
      <SafetyCertificateOutlined style={{ fontSize: 22, color: '#b9a8f0' }} />
      <span>
        Super admin
        <small>{settings?.name ?? 'ERP'}</small>
      </span>
    </div>
  );

  return (
    <ConfigProvider theme={PORTAL_THEME}>
      <Layout style={{ minHeight: '100vh' }}>
        {!mobile && (
          <Layout.Sider width={230} style={{ position: 'sticky', top: 0, height: '100vh', overflow: 'auto' }}>
            {logo}
            {menu}
          </Layout.Sider>
        )}
        <Drawer open={mobile && drawer} onClose={() => setDrawer(false)} placement="left" width={250} styles={{ body: { padding: 0, background: '#120d24' } }} closable={false}>
          {logo}
          {menu}
        </Drawer>
        <Layout>
          <Layout.Header style={{ background: '#fff', padding: '0 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 56, borderBottom: '1px solid #eee' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {mobile && <Button type="text" icon={<MenuOutlined />} onClick={() => setDrawer(true)} aria-label="Open menu" />}
              {settings?.maintenanceMode && <Tag color="red">Maintenance mode is on</Tag>}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <Button icon={<ExportOutlined />} onClick={() => navigate('/')}>
                Open ERP
              </Button>
              <Dropdown menu={{ items: [{ key: 'out', icon: <LogoutOutlined />, label: 'Sign out', onClick: () => logout().then(() => navigate('/superadmin')) }] }}>
                <Button type="text" style={{ height: 44 }}>
                  <Avatar size="small" icon={<UserOutlined />} style={{ background: '#6d4aff' }} />
                  {!mobile && (
                    <Typography.Text strong style={{ marginLeft: 8 }}>
                      {user?.name}
                    </Typography.Text>
                  )}
                </Button>
              </Dropdown>
            </div>
          </Layout.Header>
          <Layout.Content className="app-content">
            <Outlet />
          </Layout.Content>
        </Layout>
      </Layout>
    </ConfigProvider>
  );
}
