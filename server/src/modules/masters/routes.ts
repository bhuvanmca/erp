import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { jsonMeta } from '../../lib/zod';
import { crudRouter } from './crud';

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
const phone = z.string().trim().regex(/^(\+91[- ]?)?[0-9]{10}$/, 'Enter a 10-digit mobile number');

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
