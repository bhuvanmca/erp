import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { badRequest, paging, parseId, str } from '../../lib/http';
import { audit } from '../../lib/audit';
import { r2 } from '../../lib/money';
import { requirePermission } from '../../middleware/auth';
import { addSerials, checkSerials, moveStock, takeSerials } from './service';

const router = Router();
const read = requirePermission('inventory:read', 'inventory:write');
const write = requirePermission('inventory:write');

/** Product-wise stock across warehouses, with value at purchase price and low-stock flag. */
router.get('/stock', read, async (req, res) => {
  const { page, pageSize, skip, take } = paging(req.query);
  const q = str(req.query.q);
  const warehouseId = str(req.query.warehouseId) ? parseId(req.query.warehouseId) : undefined;
  const lowOnly = req.query.lowOnly === 'true';
  const where: Prisma.ProductWhereInput = { type: 'GOODS', active: true };
  if (q) {
    where.OR = [
      { name: { contains: q, mode: 'insensitive' } },
      { sku: { contains: q, mode: 'insensitive' } },
      { brand: { contains: q, mode: 'insensitive' } },
    ];
  }
  if (str(req.query.categoryId)) where.categoryId = parseId(req.query.categoryId);

  const products = await prisma.product.findMany({
    where,
    orderBy: { name: 'asc' },
    include: {
      category: { select: { name: true } },
      stock: { where: warehouseId ? { warehouseId } : {}, include: { warehouse: { select: { id: true, name: true } } } },
    },
  });
  let rows = products.map((p) => {
    const total = p.stock.reduce((a, s) => a + Number(s.qty), 0);
    return {
      productId: p.id,
      sku: p.sku,
      name: p.name,
      unit: p.unit,
      category: p.category?.name ?? null,
      isSerialized: p.isSerialized,
      reorderLevel: Number(p.reorderLevel),
      total,
      value: r2(total * Number(p.purchasePrice)),
      low: Number(p.reorderLevel) > 0 && total <= Number(p.reorderLevel),
      warehouses: p.stock.map((s) => ({ warehouseId: s.warehouseId, name: s.warehouse.name, qty: Number(s.qty) })),
    };
  });
  if (lowOnly) rows = rows.filter((r) => r.low);
  const totalValue = r2(rows.reduce((a, r) => a + r.value, 0));
  res.json({ data: rows.slice(skip, skip + take), total: rows.length, page, pageSize, totalValue });
});

router.get('/movements', read, async (req, res) => {
  const { page, pageSize, skip, take } = paging(req.query);
  const where: Prisma.StockMovementWhereInput = {};
  if (str(req.query.productId)) where.productId = parseId(req.query.productId);
  if (str(req.query.warehouseId)) where.warehouseId = parseId(req.query.warehouseId);
  const type = str(req.query.type);
  if (type) where.type = type as Prisma.EnumMovementTypeFilter['equals'];
  const from = str(req.query.from);
  const to = str(req.query.to);
  if (from || to) where.createdAt = { ...(from ? { gte: new Date(from) } : {}), ...(to ? { lte: new Date(`${to}T23:59:59`) } : {}) };
  const [data, total] = await Promise.all([
    prisma.stockMovement.findMany({
      where,
      skip,
      take,
      orderBy: { id: 'desc' },
      include: { product: { select: { sku: true, name: true, unit: true } }, warehouse: { select: { name: true } } },
    }),
    prisma.stockMovement.count({ where }),
  ]);
  res.json({ data, total, page, pageSize });
});

router.get('/serials', read, async (req, res) => {
  const { page, pageSize, skip, take } = paging(req.query);
  const where: Prisma.SerialNumberWhereInput = {};
  const q = str(req.query.q);
  if (q) where.serial = { contains: q, mode: 'insensitive' };
  const status = str(req.query.status);
  if (status) where.status = status as Prisma.EnumSerialStatusFilter['equals'];
  if (str(req.query.productId)) where.productId = parseId(req.query.productId);
  if (str(req.query.warehouseId)) where.warehouseId = parseId(req.query.warehouseId);
  const [data, total] = await Promise.all([
    prisma.serialNumber.findMany({
      where,
      skip,
      take,
      orderBy: { id: 'desc' },
      include: {
        product: { select: { sku: true, name: true, warrantyMonths: true } },
        warehouse: { select: { name: true } },
        salesOrder: { select: { id: true, number: true, customer: { select: { name: true } } } },
        grnItem: { select: { grn: { select: { number: true, receivedAt: true } } } },
      },
    }),
    prisma.serialNumber.count({ where }),
  ]);
  res.json({ data, total, page, pageSize });
});

router.post('/adjust', write, async (req, res) => {
  const body = z
    .object({
      productId: z.number().int(),
      warehouseId: z.number().int(),
      qty: z.number().refine((n) => n !== 0, 'Quantity cannot be zero'),
      note: z.string().trim().min(3, 'Give a reason for the adjustment'),
      serials: z.array(z.string()).optional(),
    })
    .parse(req.body);
  await prisma.$transaction(async (tx) => {
    const { serials } = await checkSerials(tx, body.productId, body.qty, body.serials);
    await moveStock(tx, { ...body, type: 'ADJUSTMENT', refType: 'ADJUSTMENT', userId: req.user!.id });
    if (body.qty > 0) await addSerials(tx, body.productId, body.warehouseId, serials);
    else await takeSerials(tx, body.productId, body.warehouseId, serials, { status: 'DEFECTIVE', warehouseId: null });
  });
  audit(req.user!.id, 'ADJUST', 'Stock', body.productId, body);
  res.json({ ok: true });
});

router.post('/transfer', write, async (req, res) => {
  const body = z
    .object({
      productId: z.number().int(),
      fromWarehouseId: z.number().int(),
      toWarehouseId: z.number().int(),
      qty: z.number().positive(),
      note: z.string().trim().optional().nullable(),
      serials: z.array(z.string()).optional(),
    })
    .parse(req.body);
  if (body.fromWarehouseId === body.toWarehouseId) throw badRequest('Choose two different warehouses');
  await prisma.$transaction(async (tx) => {
    const { serials } = await checkSerials(tx, body.productId, body.qty, body.serials);
    const common = { productId: body.productId, refType: 'TRANSFER', note: body.note, userId: req.user!.id };
    await moveStock(tx, { ...common, warehouseId: body.fromWarehouseId, qty: -body.qty, type: 'TRANSFER_OUT', refId: body.toWarehouseId });
    await moveStock(tx, { ...common, warehouseId: body.toWarehouseId, qty: body.qty, type: 'TRANSFER_IN', refId: body.fromWarehouseId });
    await takeSerials(tx, body.productId, body.fromWarehouseId, serials, { status: 'IN_STOCK', warehouseId: body.toWarehouseId });
  });
  audit(req.user!.id, 'TRANSFER', 'Stock', body.productId, body);
  res.json({ ok: true });
});

export default router;
