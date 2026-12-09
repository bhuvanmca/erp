import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { jsonMeta } from '../../lib/zod';
import { crudRouter } from './crud';
import { phoneSchema } from '../../lib/phone';
import { badRequest } from '../../lib/http';
import { audit } from '../../lib/audit';
import { requirePermission } from '../../middleware/auth';
import { SheetError } from '../leads/import';
import { parseProductSheet, skuFromName, type ImportedProduct } from './productImport';

const opt = z.string().trim().optional().nullable();
const optNum = z.number().nonnegative().optional().nullable();
const stateCode = z.string().regex(/^\d{2}$/, 'Select a state');
const gstin = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'GSTIN format looks wrong')
  .optional()
  .nullable()
  .or(z.literal('').transform(() => null));
const phone = phoneSchema;

export const categorySchema = z.object({
  name: z.string().trim().min(2),
  active: z.boolean().default(true),
});

export const productSchema = z.object({
  sku: z.string().trim().toUpperCase().min(1),
  name: z.string().trim().min(2),
  type: z.enum(['GOODS', 'SERVICE']).default('GOODS'),
  categoryId: z.number().int().optional().nullable(),
  brand: opt,
  model: opt,
  unit: z.string().trim().min(1).default('Nos'),
  hsn: opt,
  gstRate: z.number().min(0).max(40),
  purchasePrice: z.number().nonnegative().default(0),
  salePrice: z.number().nonnegative().default(0),
  warrantyMonths: z.number().int().nonnegative().optional().nullable(),
  isSerialized: z.boolean().default(false),
  reorderLevel: optNum.transform((v) => v ?? 0),
  active: z.boolean().default(true),
});

export const customerSchema = z.object({
  name: z.string().trim().min(2),
  phone,
  email: z.string().trim().email().optional().nullable().or(z.literal('').transform(() => null)),
  address: opt,
  city: opt,
  district: opt,
  stateCode,
  stateName: z.string().min(2),
  pincode: z.string().trim().regex(/^\d{6}$/, 'PIN code must be 6 digits').optional().nullable().or(z.literal('').transform(() => null)),
  gstin,
  customerType: z.enum(['RESIDENTIAL', 'COMMERCIAL', 'INDUSTRIAL', 'AGRICULTURAL', 'INSTITUTIONAL', 'GOVERNMENT']).default('RESIDENTIAL'),
  notes: opt,
  meta: jsonMeta,
});

export const supplierSchema = z.object({
  name: z.string().trim().min(2),
  contactPerson: opt,
  phone: opt,
  email: z.string().trim().email().optional().nullable().or(z.literal('').transform(() => null)),
  address: opt,
  stateCode,
  stateName: z.string().min(2),
  gstin,
  active: z.boolean().default(true),
});

export const warehouseSchema = z.object({
  code: z.string().trim().toUpperCase().min(1),
  name: z.string().trim().min(2),
  address: opt,
  active: z.boolean().default(true),
});

export const categoryRoutes = crudRouter({
  entity: 'Category',
  perm: 'products',
  delegate: prisma.category,
  schema: categorySchema,
  searchFields: ['name'],
  orderBy: { name: 'asc' },
  softDelete: true,
});

export const productRoutes = crudRouter({
  entity: 'Product',
  perm: 'products',
  delegate: prisma.product,
  schema: productSchema,
  searchFields: ['name', 'sku', 'brand', 'model'],
  orderBy: { name: 'asc' },
  softDelete: true,
  filterFields: ['type', 'categoryId:int'],
  include: { category: { select: { id: true, name: true } }, solarSpec: true },
});

export const customerRoutes = crudRouter({
  entity: 'Customer',
  perm: 'customers',
  delegate: prisma.customer,
  schema: customerSchema,
  searchFields: ['name', 'phone', 'email', 'city'],
  filterFields: ['customerType'],
});

export const supplierRoutes = crudRouter({
  entity: 'Supplier',
  perm: 'suppliers',
  delegate: prisma.supplier,
  schema: supplierSchema,
  searchFields: ['name', 'contactPerson', 'phone', 'gstin'],
  orderBy: { name: 'asc' },
  softDelete: true,
});

export const warehouseRoutes = crudRouter({
  entity: 'Warehouse',
  perm: 'warehouses',
  delegate: prisma.warehouse,
  schema: warehouseSchema,
  searchFields: ['name', 'code'],
  orderBy: { name: 'asc' },
  softDelete: true,
});

/**
 * Bulk import from a spreadsheet the browser has read (rows of cells). A row is matched to an
 * existing product by SKU, or by name when it has no SKU; a match is updated with the row's
 * non-blank values (or skipped when updateExisting is off), anything else is created. Unknown
 * categories are created. dryRun reports what would happen without saving.
 */
productRoutes.post('/import', requirePermission('products:write'), async (req, res) => {
  const body = z
    .object({
      rows: z.array(z.array(z.union([z.string().max(5000), z.number(), z.boolean(), z.null()])).max(100)),
      updateExisting: z.boolean().default(true),
      dryRun: z.boolean().default(true),
    })
    .parse(req.body);

  let parsed;
  try {
    parsed = parseProductSheet(body.rows);
  } catch (e) {
    if (e instanceof SheetError) throw badRequest(e.message);
    throw e;
  }

  const existing = await prisma.product.findMany({ select: { id: true, sku: true, name: true } });
  const bySku = new Map(existing.map((p) => [p.sku.toUpperCase(), p]));
  const byName = new Map(existing.map((p) => [p.name.toLowerCase(), p]));
  const usedSkus = new Set(bySku.keys());
  const seen = new Map<string, number>(); // sku or name → first row, to catch repeats within the sheet
  const skipped: { row: number; reason: string }[] = [];
  const plan: { p: ImportedProduct; id?: number; sku: string }[] = [];

  for (const p of parsed.products) {
    const key = p.sku ? `sku:${p.sku}` : `name:${p.name.toLowerCase()}`;
    if (seen.has(key)) {
      skipped.push({ row: p.row, reason: `Same ${p.sku ? 'SKU' : 'name'} as row ${seen.get(key)}` });
      continue;
    }
    seen.set(key, p.row);
    const match = p.sku ? bySku.get(p.sku) : byName.get(p.name.toLowerCase());
    if (match) {
      if (!body.updateExisting) skipped.push({ row: p.row, reason: `Already in the catalogue as ${match.sku}` });
      else plan.push({ p, id: match.id, sku: match.sku });
      continue;
    }
    if (p.sku && usedSkus.has(p.sku)) {
      skipped.push({ row: p.row, reason: `SKU ${p.sku} was already given to an earlier row without a SKU` });
      continue;
    }
    // A new product without a SKU gets one made from its name, kept unique.
    let sku = p.sku ?? skuFromName(p.name);
    if (!p.sku) for (let n = 2; usedSkus.has(sku); n++) sku = `${skuFromName(p.name).slice(0, 26)}-${n}`;
    usedSkus.add(sku);
    plan.push({ p, sku });
  }

  const categories = await prisma.category.findMany({ select: { id: true, name: true } });
  const catByName = new Map(categories.map((c) => [c.name.toLowerCase(), c.id]));
  const newCategories = [...new Set(plan.map(({ p }) => p.category).filter((c): c is string => !!c && !catByName.has(c.toLowerCase())))];
  const created = plan.filter((x) => !x.id).length;

  const summary = {
    columns: parsed.columns,
    created,
    updated: plan.length - created,
    skipped,
    errors: parsed.errors,
    newCategories,
    preview: plan.map(({ p, id, sku }) => ({
      row: p.row, action: id ? 'update' : 'new', sku, name: p.name, category: p.category ?? null, type: p.type ?? null,
      unit: p.unit ?? null, hsn: p.hsn ?? null, gstRate: p.gstRate ?? null, purchasePrice: p.purchasePrice ?? null, salePrice: p.salePrice ?? null,
    })),
  };
  if (body.dryRun) return res.json(summary);
  if (!plan.length) throw badRequest('Nothing to import: every row was skipped or had a problem');

  await prisma.$transaction(
    async (tx) => {
      for (const name of newCategories) {
        const c = await tx.category.upsert({ where: { name }, create: { name }, update: {} });
        catByName.set(name.toLowerCase(), c.id);
      }
      for (const { p, id, sku } of plan) {
        const { row: _row, sku: _sku, category, ...fields } = p;
        const data = { ...fields, ...(category ? { categoryId: catByName.get(category.toLowerCase()) } : {}) };
        if (id) await tx.product.update({ where: { id }, data });
        else await tx.product.create({ data: { ...data, sku, type: data.type ?? 'GOODS', unit: data.unit ?? 'Nos', gstRate: data.gstRate ?? 18 } });
      }
    },
    { timeout: 120_000, maxWait: 10_000 },
  );
  audit(req.user!.id, 'IMPORT', 'Product', undefined, { created, updated: plan.length - created, newCategories });
  res.json({ ...summary, imported: plan.length });
});
