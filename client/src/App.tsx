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
import ExecutionDashboard from './pages/execution/ExecutionDashboard';
import { DataCollections, Installations, MaterialOrders, PostInstallations, SiteVisits, Warranties } from './pages/execution/Stages';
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

export default function App() {
  const { user, ready } = useAuth();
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
        <Route path="*" element={<Navigate to="/login" replace state={{ from: location.pathname }} />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route path="/login" element={<Navigate to={(location.state as { from?: string } | null)?.from ?? '/'} replace />} />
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
        <Route path="archive" element={g(['leads:read', 'leads:write'], <Archive />)} />
        <Route path="customers" element={<Navigate to="/archive" replace />} />
        <Route path="execution" element={<Navigate to="/execution/dashboard" replace />} />
        <Route path="execution/dashboard" element={g(EXEC, <ExecutionDashboard />)} />
        <Route path="execution/site-visits" element={g(EXEC, <SiteVisits />)} />
        <Route path="execution/data-collections" element={g(EXEC, <DataCollections />)} />
        <Route path="execution/material-orders" element={g(EXEC, <MaterialOrders />)} />
        <Route path="execution/installations" element={g(EXEC, <Installations />)} />
        <Route path="execution/post-installations" element={g(EXEC, <PostInstallations />)} />
        <Route path="execution/warranties" element={g(EXEC, <Warranties />)} />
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
        <Route path="admin/roles" element={g(['roles:write'], <Roles />)} />
        <Route path="admin/settings" element={g(['settings:write'], <Settings />)} />
        <Route path="*" element={<Result status="404" title="Page not found" />} />
      </Route>
    </Routes>
  );
}
