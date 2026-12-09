-- Adds a Super admin role above Admin (data only, no schema change).
--   * "Super admin" gets "*" (everything).
--   * Every user who was an Admin becomes a Super admin, so nobody loses access.
--   * Admin's "*" is replaced by every permission except roles:write, settings:write and
--     system:admin. This list mirrors ADMIN_PERMISSIONS in src/lib/permissions.ts (a test checks it).
-- On a fresh database these statements find no Admin role and do nothing; the seed creates both roles.

INSERT INTO "Role" ("name", "description", "isSystem")
VALUES ('Super admin', 'Everything, including roles, company settings and system tools', true)
ON CONFLICT ("name") DO NOTHING;

INSERT INTO "RolePermission" ("roleId", "permission")
SELECT "id", '*' FROM "Role" WHERE "name" = 'Super admin'
ON CONFLICT DO NOTHING;

UPDATE "User"
SET "roleId" = (SELECT "id" FROM "Role" WHERE "name" = 'Super admin')
WHERE "roleId" = (SELECT "id" FROM "Role" WHERE "name" = 'Admin');

WITH admin AS (
  SELECT "id" FROM "Role" WHERE "name" = 'Admin'
), removed AS (
  DELETE FROM "RolePermission" rp USING admin
  WHERE rp."roleId" = admin."id" AND rp."permission" = '*'
  RETURNING rp."roleId"
)
INSERT INTO "RolePermission" ("roleId", "permission")
SELECT removed."roleId", p
FROM removed
CROSS JOIN unnest(ARRAY[
  -- ADMIN_PERMISSIONS:start
  'dashboard:read', 'users:read', 'users:write', 'products:read', 'products:write', 'customers:read', 'customers:write', 'suppliers:read', 'suppliers:write', 'warehouses:read', 'warehouses:write', 'leads:read', 'leads:write', 'leads:all', 'quotations:read', 'quotations:write', 'quotations:approve', 'orders:read', 'orders:write', 'execution:read', 'execution:write', 'inventory:read', 'inventory:write', 'purchase:read', 'purchase:write', 'purchase:receive'
  -- ADMIN_PERMISSIONS:end
]) AS p;

UPDATE "Role"
SET "description" = 'Everything except roles, company settings and system tools'
WHERE "name" = 'Admin';
