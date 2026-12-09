/** Permission catalogue. Keys are "<module>:<action>"; "*" grants everything. */
export const PERMISSIONS: { module: string; label: string; actions: { key: string; label: string }[] }[] = [
  { module: 'dashboard', label: 'Dashboard', actions: [{ key: 'dashboard:read', label: 'View' }] },
  { module: 'users', label: 'Users', actions: [{ key: 'users:read', label: 'View' }, { key: 'users:write', label: 'Manage' }] },
  { module: 'roles', label: 'Roles & permissions', actions: [{ key: 'roles:write', label: 'Manage' }] },
  { module: 'settings', label: 'Company settings', actions: [{ key: 'settings:write', label: 'Edit' }] },
  { module: 'products', label: 'Products', actions: [{ key: 'products:read', label: 'View' }, { key: 'products:write', label: 'Manage' }] },
  { module: 'customers', label: 'Customers', actions: [{ key: 'customers:read', label: 'View' }, { key: 'customers:write', label: 'Manage' }] },
  { module: 'suppliers', label: 'Suppliers', actions: [{ key: 'suppliers:read', label: 'View' }, { key: 'suppliers:write', label: 'Manage' }] },
  { module: 'warehouses', label: 'Warehouses', actions: [{ key: 'warehouses:read', label: 'View' }, { key: 'warehouses:write', label: 'Manage' }] },
  {
    module: 'leads',
    label: 'Leads & surveys',
    actions: [{ key: 'leads:read', label: 'View' }, { key: 'leads:write', label: 'Manage' }, { key: 'leads:all', label: "See every user's leads" }],
  },
  {
    module: 'quotations',
    label: 'Quotations',
    actions: [{ key: 'quotations:read', label: 'View' }, { key: 'quotations:write', label: 'Create / edit' }, { key: 'quotations:approve', label: 'Approve' }],
  },
  { module: 'orders', label: 'Sales orders', actions: [{ key: 'orders:read', label: 'View' }, { key: 'orders:write', label: 'Manage' }] },
  {
    module: 'execution',
    label: 'Execution (site visit to warranty)',
    actions: [{ key: 'execution:read', label: 'View' }, { key: 'execution:write', label: 'Manage' }],
  },
  { module: 'inventory', label: 'Inventory', actions: [{ key: 'inventory:read', label: 'View' }, { key: 'inventory:write', label: 'Adjust / transfer' }] },
  {
    module: 'purchase',
    label: 'Purchase',
    actions: [{ key: 'purchase:read', label: 'View' }, { key: 'purchase:write', label: 'Create / edit POs' }, { key: 'purchase:receive', label: 'Receive goods' }],
  },
  {
    module: 'system',
    label: 'System',
    actions: [{ key: 'system:admin', label: 'Super admin tools (control centre, activity log, fix records)' }],
  },
];

export const ALL_PERMISSION_KEYS = PERMISSIONS.flatMap((m) => m.actions.map((a) => a.key));

/** Held only by super admins: everything else an Admin can do. */
export const SUPER_ONLY = ['roles:write', 'settings:write', 'system:admin'];

/** The Admin role: every permission except the super admin ones. Mirrored in migration 0005_super_admin. */
export const ADMIN_PERMISSIONS = ALL_PERMISSION_KEYS.filter((k) => !SUPER_ONLY.includes(k));

export const SUPER_ADMIN_ROLE = 'Super admin';

export const DEFAULT_ROLES: { name: string; description: string; permissions: string[] }[] = [
  { name: SUPER_ADMIN_ROLE, description: 'Everything, including roles, company settings and system tools', permissions: ['*'] },
  { name: 'Admin', description: 'Everything except roles, company settings and system tools', permissions: ADMIN_PERMISSIONS },
  {
    name: 'Sales',
    description: 'Leads, surveys, quotations and orders',
    permissions: ['dashboard:read', 'products:read', 'customers:read', 'customers:write', 'leads:read', 'leads:write',
      'quotations:read', 'quotations:write', 'orders:read', 'orders:write', 'execution:read', 'inventory:read', 'warehouses:read'],
  },
  {
    name: 'Store Keeper',
    description: 'Stock, goods receipt and transfers',
    permissions: ['dashboard:read', 'products:read', 'products:write', 'warehouses:read', 'warehouses:write', 'suppliers:read',
      'inventory:read', 'inventory:write', 'purchase:read', 'purchase:receive', 'orders:read'],
  },
  {
    name: 'Project Manager',
    description: 'Installation projects and teams',
    permissions: ['dashboard:read', 'products:read', 'customers:read', 'leads:read', 'leads:all', 'quotations:read', 'orders:read',
      'orders:write', 'execution:read', 'execution:write', 'suppliers:read', 'inventory:read', 'warehouses:read'],
  },
  {
    name: 'Technician',
    description: 'Assigned installation and service jobs',
    permissions: ['dashboard:read', 'orders:read', 'execution:read', 'execution:write'],
  },
  {
    name: 'Accounts',
    description: 'Billing, payments and purchase',
    permissions: ['dashboard:read', 'products:read', 'customers:read', 'suppliers:read', 'suppliers:write', 'quotations:read',
      'quotations:approve', 'orders:read', 'purchase:read', 'purchase:write', 'inventory:read', 'warehouses:read'],
  },
  { name: 'Service', description: 'After-sales service and AMC', permissions: ['dashboard:read', 'customers:read', 'products:read', 'orders:read', 'execution:read', 'execution:write'] },
];

export function hasPermission(granted: string[], needed: string): boolean {
  return granted.includes('*') || granted.includes(needed);
}

/** A role's permissions make its users super admins. */
export const isSuperPermissionSet = (granted: string[]) => hasPermission(granted, 'system:admin');
