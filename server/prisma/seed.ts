/**
 * Seeds the database. Safe to run more than once (everything is upserted).
 *   Always: built-in roles, the admin user, company settings, a main warehouse, base categories.
 *   SEED_DEMO=true: a sample solar catalogue with auto-BOM rules, opening stock, a supplier and one user per role.
 */
import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, type SolarComponent } from '@prisma/client';
import { DEFAULT_ROLES, SUPER_ADMIN_ROLE } from '../src/lib/permissions';

const prisma = new PrismaClient();
const demo = (process.env.SEED_DEMO ?? 'true') === 'true';

async function seedRoles() {
  for (const r of DEFAULT_ROLES) {
    const role = await prisma.role.upsert({
      where: { name: r.name },
      create: { name: r.name, description: r.description, isSystem: true },
      update: { isSystem: true },
    });
    // Only fill permissions for a role that has none, so admin edits survive a re-seed.
    if ((await prisma.rolePermission.count({ where: { roleId: role.id } })) === 0) {
      await prisma.rolePermission.createMany({ data: r.permissions.map((permission) => ({ roleId: role.id, permission })) });
    }
  }
}

async function seedUser(email: string, name: string, roleName: string, password: string) {
  const role = await prisma.role.findUniqueOrThrow({ where: { name: roleName } });
  await prisma.user.upsert({
    where: { email },
    create: { email, name, roleId: role.id, passwordHash: await bcrypt.hash(password, 10) },
    update: {},
  });
}

interface DemoProduct {
  sku: string;
  name: string;
  category: string;
  type?: 'GOODS' | 'SERVICE';
  brand?: string;
  unit?: string;
  hsn: string;
  gstRate: number;
  purchasePrice: number;
  salePrice: number;
  warrantyMonths?: number;
  isSerialized?: boolean;
  reorderLevel?: number;
  openingStock?: number;
  spec: { component: SolarComponent; wattage?: number; capacityKw?: number; bomPerKw?: number; bomPerSystem?: number };
}

// GST rates are typical defaults only — confirm current rates with your accountant before invoicing.
const DEMO_PRODUCTS: DemoProduct[] = [
  { sku: 'PNL-540-MONO', name: 'Mono PERC Solar Module 540 Wp (DCR)', category: 'Solar Panels', brand: 'SunVolt', hsn: '8541', gstRate: 5, purchasePrice: 13200, salePrice: 15500, warrantyMonths: 300, isSerialized: true, reorderLevel: 20, openingStock: 60, spec: { component: 'PANEL', wattage: 540 } },
  { sku: 'PNL-580-TOPCON', name: 'TOPCon Bifacial Solar Module 580 Wp', category: 'Solar Panels', brand: 'SunVolt', hsn: '8541', gstRate: 5, purchasePrice: 14800, salePrice: 17200, warrantyMonths: 360, isSerialized: true, reorderLevel: 10, openingStock: 24, spec: { component: 'PANEL', wattage: 580 } },
  { sku: 'INV-3K-OG', name: 'On-grid String Inverter 3 kW', category: 'Inverters', brand: 'GridMax', hsn: '8504', gstRate: 5, purchasePrice: 24000, salePrice: 29500, warrantyMonths: 84, isSerialized: true, reorderLevel: 3, openingStock: 6, spec: { component: 'INVERTER', capacityKw: 3 } },
  { sku: 'INV-5K-OG', name: 'On-grid String Inverter 5 kW', category: 'Inverters', brand: 'GridMax', hsn: '8504', gstRate: 5, purchasePrice: 34000, salePrice: 41000, warrantyMonths: 84, isSerialized: true, reorderLevel: 2, openingStock: 4, spec: { component: 'INVERTER', capacityKw: 5 } },
  { sku: 'INV-10K-OG', name: 'On-grid Three-phase Inverter 10 kW', category: 'Inverters', brand: 'GridMax', hsn: '8504', gstRate: 5, purchasePrice: 58000, salePrice: 69000, warrantyMonths: 84, isSerialized: true, reorderLevel: 1, openingStock: 2, spec: { component: 'INVERTER', capacityKw: 10 } },
  { sku: 'BAT-LFP-5K', name: 'Lithium (LFP) Battery 5 kWh', category: 'Batteries', brand: 'VoltStore', hsn: '8507', gstRate: 18, purchasePrice: 82000, salePrice: 98000, warrantyMonths: 72, isSerialized: true, reorderLevel: 1, openingStock: 2, spec: { component: 'BATTERY', capacityKw: 5 } },
  { sku: 'STR-GI-KW', name: 'Hot-dip GI Mounting Structure', category: 'Mounting Structures', unit: 'kW', hsn: '7308', gstRate: 18, purchasePrice: 4200, salePrice: 5500, reorderLevel: 10, openingStock: 40, spec: { component: 'STRUCTURE', bomPerKw: 1 } },
  { sku: 'CBL-DC-4', name: 'DC Solar Cable 4 sq.mm (red/black)', category: 'Cables', unit: 'Mtr', hsn: '8544', gstRate: 18, purchasePrice: 48, salePrice: 65, reorderLevel: 200, openingStock: 1000, spec: { component: 'CABLE', bomPerKw: 8, bomPerSystem: 20 } },
  { sku: 'CBL-AC-4C', name: 'AC Armoured Cable 4 core 4 sq.mm', category: 'Cables', unit: 'Mtr', hsn: '8544', gstRate: 18, purchasePrice: 120, salePrice: 160, reorderLevel: 100, openingStock: 400, spec: { component: 'CABLE', bomPerSystem: 15 } },
  { sku: 'BOS-ACDB', name: 'ACDB with MCB & SPD', category: 'Balance of System', hsn: '8537', gstRate: 18, purchasePrice: 2200, salePrice: 3000, reorderLevel: 5, openingStock: 15, spec: { component: 'BOS', bomPerSystem: 1 } },
  { sku: 'BOS-DCDB', name: 'DCDB with fuse & SPD', category: 'Balance of System', hsn: '8537', gstRate: 18, purchasePrice: 2400, salePrice: 3200, reorderLevel: 5, openingStock: 15, spec: { component: 'BOS', bomPerSystem: 1 } },
  { sku: 'BOS-EARTH', name: 'Chemical Earthing Kit', category: 'Balance of System', hsn: '8536', gstRate: 18, purchasePrice: 1600, salePrice: 2200, reorderLevel: 9, openingStock: 30, spec: { component: 'BOS', bomPerSystem: 3 } },
  { sku: 'BOS-LA', name: 'Lightning Arrester (ESE)', category: 'Balance of System', hsn: '8535', gstRate: 18, purchasePrice: 2800, salePrice: 3800, reorderLevel: 3, openingStock: 10, spec: { component: 'BOS', bomPerSystem: 1 } },
  { sku: 'SVC-INSTALL', name: 'Installation, Testing & Commissioning', category: 'Services', type: 'SERVICE', unit: 'kW', hsn: '995461', gstRate: 18, purchasePrice: 0, salePrice: 3000, spec: { component: 'SERVICE', bomPerKw: 1 } },
  { sku: 'SVC-NETMETER', name: 'Net-metering Application & Liaison', category: 'Services', type: 'SERVICE', unit: 'Set', hsn: '998399', gstRate: 18, purchasePrice: 0, salePrice: 5000, spec: { component: 'SERVICE', bomPerSystem: 1 } },
];

async function seedDemo(warehouseId: number) {
  const demoPassword = 'Demo@12345';
  const people: [string, string, string][] = [
    ['sales@example.com', 'Priya (Sales)', 'Sales'],
    ['store@example.com', 'Ravi (Store)', 'Store Keeper'],
    ['pm@example.com', 'Karthik (Projects)', 'Project Manager'],
    ['tech@example.com', 'Arun (Technician)', 'Technician'],
    ['accounts@example.com', 'Meena (Accounts)', 'Accounts'],
    ['service@example.com', 'Suresh (Service)', 'Service'],
  ];
  for (const [email, name, role] of people) await seedUser(email, name, role, demoPassword);

  await prisma.supplier.upsert({
    where: { id: 1 },
    create: { name: 'Bright Solar Distributors', contactPerson: 'Mr. Vijay', phone: '9876543210', stateCode: '33', stateName: 'Tamil Nadu' },
    update: {},
  });

  for (const p of DEMO_PRODUCTS) {
    const category = await prisma.category.upsert({ where: { name: p.category }, create: { name: p.category }, update: {} });
    const { spec, openingStock, category: _c, ...fields } = p;
    const product = await prisma.product.upsert({
      where: { sku: p.sku },
      create: { ...fields, categoryId: category.id },
      update: {},
    });
    await prisma.solarProductSpec.upsert({ where: { productId: product.id }, create: { productId: product.id, ...spec }, update: {} });

    const hasStock = await prisma.stockMovement.count({ where: { productId: product.id } });
    if (openingStock && !hasStock && p.type !== 'SERVICE') {
      await prisma.$transaction(async (tx) => {
        await tx.stockItem.create({ data: { productId: product.id, warehouseId, qty: openingStock } });
        await tx.stockMovement.create({
          data: { productId: product.id, warehouseId, type: 'ADJUSTMENT', qty: openingStock, balanceAfter: openingStock, refType: 'OPENING', note: 'Opening stock (demo)' },
        });
        if (p.isSerialized) {
          await tx.serialNumber.createMany({
            data: Array.from({ length: openingStock }, (_, i) => ({ productId: product.id, warehouseId, serial: `${p.sku}-${String(i + 1).padStart(5, '0')}` })),
          });
        }
      });
    }
  }
  console.log(`Demo data loaded. Demo users (${people.map((p) => p[0]).join(', ')}) use password ${demoPassword}`);
}

async function main() {
  await seedRoles();

  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? 'admin@example.com').toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'Admin@12345';
  await seedUser(adminEmail, 'Administrator', SUPER_ADMIN_ROLE, adminPassword);

  await prisma.companySetting.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      name: 'My Company',
      stateCode: '33',
      stateName: 'Tamil Nadu',
      features: ['solar'],
      quoteTerms: [
        '1. Prices are valid until the date shown above.',
        '2. Payment: 50% advance with order, 40% on material delivery, 10% after commissioning.',
        '3. Delivery and installation within 15 working days of advance.',
        '4. Warranty as per manufacturer terms.',
      ].join('\n'),
    },
    update: {},
  });
  await prisma.solarSetting.upsert({ where: { id: 1 }, create: { id: 1 }, update: {} });

  const warehouse = await prisma.warehouse.upsert({ where: { code: 'MAIN' }, create: { code: 'MAIN', name: 'Main Warehouse' }, update: {} });
  for (const name of ['Solar Panels', 'Inverters', 'Batteries', 'Mounting Structures', 'Cables', 'Balance of System', 'Services']) {
    await prisma.category.upsert({ where: { name }, create: { name }, update: {} });
  }

  if (demo) await seedDemo(warehouse.id);
  console.log(`Seed complete. Admin login: ${adminEmail}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
