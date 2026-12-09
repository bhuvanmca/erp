import type { ReactNode } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Result, Spin } from 'antd';
import { useAuth } from './auth/AuthContext';
import AppLayout from './layouts/AppLayout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Users from './pages/admin/Users';
import Roles from './pages/admin/Roles';
import Settings from './pages/admin/Settings';
import ActivityLog from './pages/admin/ActivityLog';
import FixRecords from './pages/admin/FixRecords';
import SuperAdminLogin from './superadmin/SuperAdminLogin';
import SuperAdminLayout from './superadmin/SuperAdminLayout';
import SuperDashboard from './superadmin/Dashboard';
import PortalUsers from './superadmin/PortalUsers';
import Security from './superadmin/Security';
import Backups from './superadmin/Backups';
import SystemPage from './superadmin/System';
import ExecutionStages from './superadmin/ExecutionStages';
import FinancialYears from './superadmin/FinancialYears';
import Maintenance from './pages/Maintenance';
import { PageHeader } from './components/common';
import Products from './pages/masters/Products';
import { Categories, Suppliers, Warehouses } from './pages/masters/Masters';
import LeadList from './pages/leads/LeadList';
import LeadDetail from './pages/leads/LeadDetail';
import Archive from './pages/leads/Archive';
import QuotationList from './pages/quotations/QuotationList';
import QuotationEditor from './pages/quotations/QuotationEditor';
import QuotationView from './pages/quotations/QuotationView';
import OrderList from './pages/orders/OrderList';
import OrderEditor from './pages/orders/OrderEditor';
import OrderDetail from './pages/orders/OrderDetail';
import OrderItemsEditor from './pages/orders/OrderItemsEditor';
import Execution from './pages/execution/ExecutionPage';
import Stock from './pages/inventory/Stock';
import Movements from './pages/inventory/Movements';
import Serials from './pages/inventory/Serials';
import POList from './pages/purchase/POList';
import POEditor from './pages/purchase/POEditor';
import PODetail from './pages/purchase/PODetail';

/** Renders the page only for users holding one of the permissions. */
function Guard({ perms, children }: { perms: string[]; children: ReactNode }) {
  const { can } = useAuth();
  if (!can(...perms)) return <Result status="403" title="No access" subTitle="Ask an administrator for permission to open this page." />;
  return <>{children}</>;
}

const g = (perms: string[], el: ReactNode) => <Guard perms={perms}>{el}</Guard>;
const EXEC = ['execution:read', 'execution:write'];

/** A portal page made from an existing page that has no title of its own. */
const titled = (title: string, el: ReactNode) => (
  <>
    <PageHeader title={title} />
    {el}
  </>
);

export default function App() {
  const { user, ready, can, maintenance } = useAuth();
  const location = useLocation();

  if (!ready) {
    return (
      <div style={{ height: '100vh', display: 'grid', placeItems: 'center' }}>
        <Spin size="large" />
      </div>
    );
  }
  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/superadmin/*" element={<SuperAdminLogin />} />
        <Route path="*" element={<Navigate to="/login" replace state={{ from: location.pathname }} />} />
      </Routes>
    );
  }
  const isSuper = can('system:admin');
  if (maintenance && !isSuper) return <Maintenance message={maintenance} />;

  return (
    <Routes>
      <Route path="/login" element={<Navigate to={(location.state as { from?: string } | null)?.from ?? '/'} replace />} />
      {isSuper ? (
        <Route path="/superadmin" element={<SuperAdminLayout />}>
          <Route index element={<SuperDashboard />} />
          <Route path="login" element={<Navigate to="/superadmin" replace />} />
          <Route path="users" element={<PortalUsers />} />
          <Route path="roles" element={<Roles />} />
          <Route path="settings" element={<Settings />} />
          <Route path="activity" element={titled('Activity log', <ActivityLog />)} />
          <Route path="records" element={titled('Fix records', <FixRecords />)} />
          <Route path="stages" element={<ExecutionStages />} />
          <Route path="years" element={<FinancialYears />} />
          <Route path="security" element={<Security />} />
          <Route path="backups" element={<Backups />} />
          <Route path="system" element={<SystemPage />} />
          <Route path="*" element={<Result status="404" title="Page not found" />} />
        </Route>
      ) : (
        <Route path="/superadmin/*" element={<Result status="403" title="Super admins only" subTitle="This area is for super admins." extra={<a href="/">Back to the ERP</a>} />} />
      )}
      <Route element={<AppLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="leads" element={g(['leads:read', 'leads:write'], <LeadList />)} />
        <Route path="leads/:id" element={g(['leads:read', 'leads:write'], <LeadDetail />)} />
        <Route path="quotations" element={g(['quotations:read', 'quotations:write'], <QuotationList />)} />
        <Route path="quotations/new" element={g(['quotations:write'], <QuotationEditor />)} />
        <Route path="quotations/:id" element={g(['quotations:read', 'quotations:write'], <QuotationView />)} />
        <Route path="quotations/:id/edit" element={g(['quotations:write'], <QuotationEditor />)} />
        <Route path="orders" element={g(['orders:read', 'orders:write'], <OrderList />)} />
        <Route path="orders/new" element={g(['orders:write'], <OrderEditor />)} />
        <Route path="orders/:id" element={g(['orders:read', 'orders:write'], <OrderDetail />)} />
        <Route path="orders/:id/items" element={g(['orders:write'], <OrderItemsEditor />)} />
        <Route path="archive" element={g(['leads:read', 'leads:write'], <Archive />)} />
        <Route path="customers" element={<Navigate to="/archive" replace />} />
        <Route path="execution" element={g(EXEC, <Execution />)} />
        <Route path="inventory/stock" element={g(['inventory:read', 'inventory:write'], <Stock />)} />
        <Route path="inventory/movements" element={g(['inventory:read', 'inventory:write'], <Movements />)} />
        <Route path="inventory/serials" element={g(['inventory:read', 'inventory:write'], <Serials />)} />
        <Route path="purchase-orders" element={g(['purchase:read', 'purchase:write', 'purchase:receive'], <POList />)} />
        <Route path="purchase-orders/new" element={g(['purchase:write'], <POEditor />)} />
        <Route path="purchase-orders/:id" element={g(['purchase:read', 'purchase:write', 'purchase:receive'], <PODetail />)} />
        <Route path="purchase-orders/:id/edit" element={g(['purchase:write'], <POEditor />)} />
        <Route path="suppliers" element={g(['suppliers:read', 'suppliers:write'], <Suppliers />)} />
        <Route path="products" element={g(['products:read', 'products:write'], <Products />)} />
        <Route path="categories" element={g(['products:read', 'products:write'], <Categories />)} />
        <Route path="warehouses" element={g(['warehouses:read', 'warehouses:write'], <Warehouses />)} />
        <Route path="admin/users" element={g(['users:read', 'users:write'], <Users />)} />
        <Route path="admin" element={<Navigate to="/superadmin" replace />} />
        <Route path="admin/roles" element={<Navigate to="/superadmin/roles" replace />} />
        <Route path="admin/settings" element={<Navigate to="/superadmin/settings" replace />} />
        <Route path="*" element={<Result status="404" title="Page not found" />} />
      </Route>
    </Routes>
  );
}
