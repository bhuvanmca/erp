import { useSearchParams } from 'react-router-dom';
import { Tabs } from 'antd';
import { PageHeader } from '../../components/common';
import AdminOverview from './AdminOverview';
import Users from './Users';
import Roles from './Roles';
import Settings from './Settings';
import ActivityLog from './ActivityLog';
import FixRecords from './FixRecords';

const TABS = [
  { key: 'overview', label: 'Overview', children: <AdminOverview /> },
  { key: 'users', label: 'Users', children: <Users embedded /> },
  { key: 'roles', label: 'Roles & permissions', children: <Roles embedded /> },
  { key: 'settings', label: 'Company settings', children: <Settings embedded /> },
  { key: 'activity', label: 'Activity log', children: <ActivityLog /> },
  { key: 'records', label: 'Fix records', children: <FixRecords /> },
];

/** Super admin control centre: everything to run the system, one tab each. */
export default function SuperAdmin() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab')! : 'overview';
  return (
    <>
      <PageHeader title="Super admin" />
      <Tabs activeKey={tab} onChange={(key) => setParams({ tab: key }, { replace: true })} items={TABS} destroyInactiveTabPane />
    </>
  );
}
