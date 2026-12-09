import { useMemo, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Alert, App, Avatar, Button, Drawer, Dropdown, Form, Grid, Input, Layout, Menu, Modal, Typography, type MenuProps } from 'antd';
import {
  AppstoreOutlined, DashboardOutlined, DatabaseOutlined, FileTextOutlined, KeyOutlined, LogoutOutlined, MenuOutlined,
  SettingOutlined, ShoppingCartOutlined, ShoppingOutlined, TeamOutlined, ToolOutlined, UserOutlined,
} from '@ant-design/icons';
import { api, errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { ViewFilterBar } from '../lib/viewFilter';

type Item = { key: string; label: string; perms?: string[]; feature?: string; children?: Item[]; icon?: React.ReactNode };

const NAV: Item[] = [
  { key: '/', label: 'Dashboard', icon: <DashboardOutlined /> },
  {
    key: 'sales', label: 'Sales', icon: <FileTextOutlined />,
    children: [
      { key: '/leads', label: 'Leads', perms: ['leads:read', 'leads:write'] },
      { key: '/quotations', label: 'Quotations', perms: ['quotations:read', 'quotations:write'] },
      { key: '/orders', label: 'Sales orders', perms: ['orders:read', 'orders:write'] },
      { key: '/archive', label: 'Archive', perms: ['leads:read', 'leads:write'] },
    ],
  },
  { key: '/execution', label: 'Execution', icon: <ToolOutlined />, perms: ['execution:read', 'execution:write'] },
  {
    key: 'inventory', label: 'Inventory', icon: <DatabaseOutlined />,
    children: [
      { key: '/inventory/stock', label: 'Stock', perms: ['inventory:read', 'inventory:write'] },
      { key: '/inventory/movements', label: 'Stock ledger', perms: ['inventory:read', 'inventory:write'] },
      { key: '/inventory/serials', label: 'Serial numbers', perms: ['inventory:read', 'inventory:write'] },
    ],
  },
  {
    key: 'purchase', label: 'Purchase', icon: <ShoppingCartOutlined />,
    children: [
      { key: '/purchase-orders', label: 'Purchase orders', perms: ['purchase:read', 'purchase:write', 'purchase:receive'] },
      { key: '/suppliers', label: 'Suppliers', perms: ['suppliers:read', 'suppliers:write'] },
    ],
  },
  {
    key: 'masters', label: 'Catalogue', icon: <AppstoreOutlined />,
    children: [
      { key: '/products', label: 'Products', perms: ['products:read', 'products:write'] },
      { key: '/categories', label: 'Categories', perms: ['products:read', 'products:write'] },
      { key: '/warehouses', label: 'Warehouses', perms: ['warehouses:read', 'warehouses:write'] },
    ],
  },
  {
    key: 'admin', label: 'Administration', icon: <SettingOutlined />,
    children: [
      { key: '/admin/users', label: 'Users', perms: ['users:read', 'users:write'] },
      { key: '/superadmin', label: 'Super admin portal', perms: ['system:admin'] },
    ],
  },
];

function ChangePasswordModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [form] = Form.useForm();
  const { message } = App.useApp();
  const { setSession } = useAuth();
  const [saving, setSaving] = useState(false);
  return (
    <Modal title="Change password" open={open} onCancel={onClose} onOk={() => form.submit()} confirmLoading={saving} destroyOnClose>
      <Form
        form={form}
        layout="vertical"
        onFinish={async (v) => {
          setSaving(true);
          try {
            const r = await api.post('/auth/change-password', v);
            setSession(r.data.accessToken, r.data.user);
            message.success('Password changed. Other devices have been signed out.');
            onClose();
          } catch (e) {
            message.error(errorMessage(e));
          } finally {
            setSaving(false);
          }
        }}
      >
        <Form.Item name="currentPassword" label="Current password" rules={[{ required: true }]}>
          <Input.Password autoComplete="current-password" />
        </Form.Item>
        <Form.Item name="newPassword" label="New password" rules={[{ required: true, min: 8, message: 'At least 8 characters' }]}>
          <Input.Password autoComplete="new-password" />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export default function AppLayout() {
  const { user, settings, can, hasFeature, logout, endViewAs } = useAuth();
  const announcement = settings?.announcement?.trim();
  const [dismissed, setDismissed] = useState(() => localStorage.getItem('erp.announcementDismissed'));
  const navigate = useNavigate();
  const location = useLocation();
  const screens = Grid.useBreakpoint();
  const mobile = !screens.lg;
  const [drawer, setDrawer] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);

  const items = useMemo<MenuProps['items']>(() => {
    const visible = (i: Item) => (!i.perms || can(...i.perms)) && (!i.feature || hasFeature(i.feature));
    return NAV.flatMap((i) => {
      if (!i.children) return visible(i) ? [{ key: i.key, icon: i.icon, label: i.label }] : [];
      const kids = i.children.filter(visible).map((c) => ({ key: c.key, label: c.label }));
      return kids.length ? [{ key: i.key, icon: i.icon, label: i.label, children: kids }] : [];
    });
  }, [can, hasFeature]);

  const selected = '/' + location.pathname.split('/').filter(Boolean).slice(0, ['/inventory', '/admin'].some((p) => location.pathname.startsWith(p)) ? 2 : 1).join('/');
  const openGroup = NAV.find((n) => n.children?.some((c) => c.key === selected))?.key;

  const menu = (
    <Menu
      theme="dark"
      mode="inline"
      selectedKeys={[selected]}
      defaultOpenKeys={openGroup ? [openGroup] : []}
      items={items}
      onClick={({ key }) => {
        navigate(key);
        setDrawer(false);
      }}
    />
  );
  const logo = (
    <div className="app-logo">
      <ShoppingOutlined style={{ fontSize: 20, color: '#f5a623' }} />
      <span>{settings?.name ?? 'ERP'}</span>
    </div>
  );

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {!mobile && (
        <Layout.Sider width={230} style={{ position: 'sticky', top: 0, height: '100vh', overflow: 'auto' }}>
          {logo}
          {menu}
        </Layout.Sider>
      )}
      <Drawer open={mobile && drawer} onClose={() => setDrawer(false)} placement="left" width={250} styles={{ body: { padding: 0, background: '#001529' } }} closable={false}>
        {logo}
        {menu}
      </Drawer>
      <Layout>
        <Layout.Header style={{ background: '#fff', padding: '0 16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 56, borderBottom: '1px solid #eee' }}>
          <div>{mobile && <Button type="text" icon={<MenuOutlined />} onClick={() => setDrawer(true)} aria-label="Open menu" />}</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
            {!mobile && <ViewFilterBar />}
            <Dropdown
              menu={{
                items: [
                  { key: 'pw', icon: <KeyOutlined />, label: 'Change password', onClick: () => setPwOpen(true) },
                  { type: 'divider' },
                  { key: 'out', icon: <LogoutOutlined />, label: 'Sign out', onClick: () => logout() },
                ],
              }}
            >
              <Button type="text" style={{ height: 44 }}>
                <Avatar size="small" icon={<UserOutlined />} style={{ background: '#1f6feb' }} />
                <span style={{ marginLeft: 8, lineHeight: 1.2, textAlign: 'left', display: 'inline-block' }}>
                  <Typography.Text strong>{user?.name}</Typography.Text>
                  <br />
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    <TeamOutlined /> {user?.roleName}
                  </Typography.Text>
                </span>
              </Button>
            </Dropdown>
          </div>
        </Layout.Header>
        {mobile && (
          <div style={{ background: '#fff', padding: '8px 16px', borderBottom: '1px solid #eee' }}>
            <ViewFilterBar />
          </div>
        )}
        {user?.impersonatorId && (
          <Alert
            type="error"
            banner
            showIcon
            message={`Viewing as ${user.name} (${user.roleName}), read-only. Nothing can be saved in this tab.`}
            action={
              <Button size="small" danger onClick={endViewAs}>
                End
              </Button>
            }
          />
        )}
        {announcement && dismissed !== announcement && (
          <Alert
            type={settings?.announcementLevel === 'warning' ? 'warning' : 'info'}
            banner
            showIcon
            closable
            message={announcement}
            onClose={() => {
              localStorage.setItem('erp.announcementDismissed', announcement);
              setDismissed(announcement);
            }}
          />
        )}
        <Layout.Content className="app-content">
          <Outlet />
        </Layout.Content>
      </Layout>
      <ChangePasswordModal open={pwOpen} onClose={() => setPwOpen(false)} />
    </Layout>
  );
}
