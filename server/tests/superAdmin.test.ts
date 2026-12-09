import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ADMIN_PERMISSIONS, ALL_PERMISSION_KEYS, DEFAULT_ROLES, SUPER_ONLY, isSuperPermissionSet } from '../src/lib/permissions';

describe('super admin role', () => {
  it('gives Admin everything except the super admin permissions', () => {
    expect(ADMIN_PERMISSIONS).toEqual(ALL_PERMISSION_KEYS.filter((k) => !SUPER_ONLY.includes(k)));
    for (const k of SUPER_ONLY) expect(ADMIN_PERMISSIONS).not.toContain(k);
    expect(DEFAULT_ROLES.find((r) => r.name === 'Admin')!.permissions).toEqual(ADMIN_PERMISSIONS);
    expect(DEFAULT_ROLES.find((r) => r.name === 'Super admin')!.permissions).toEqual(['*']);
  });

  it('keeps migration 0005 in step with ADMIN_PERMISSIONS', () => {
    const sql = readFileSync(path.join(__dirname, '../prisma/migrations/0005_super_admin/migration.sql'), 'utf8');
    const block = sql.split('-- ADMIN_PERMISSIONS:start')[1].split('-- ADMIN_PERMISSIONS:end')[0];
    const listed = [...block.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    expect(listed).toEqual(ADMIN_PERMISSIONS);
  });

  it('recognises super admin permission sets', () => {
    expect(isSuperPermissionSet(['*'])).toBe(true);
    expect(isSuperPermissionSet(['system:admin'])).toBe(true);
    expect(isSuperPermissionSet(ADMIN_PERMISSIONS)).toBe(false);
  });
});
