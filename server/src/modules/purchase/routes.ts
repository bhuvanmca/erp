import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { badRequest, paging, parseId, str } from '../../lib/http';
import { nextNumber } from '../../lib/numbering';
import { audit } from '../../lib/audit';
import { computeDocument, isInterState } from '../../lib/gst';
import { r2, r3 } from '../../lib/money';
import { requirePermission } from '../../middleware/auth';
import { getSettings } from '../settings/routes';
import { addSerials, checkSerials, moveStock } from '../inventory/service';

const router = Router();
const read = requirePermission('purchase:read', 'purchase:write', 'purchase:receive');
const write = requirePermission('purchase:write');

const poSchema = z.object({
  supplierId: z.number().int(),
  warehouseId: z.number().int(),
  orderDate: z.coerce.date().optional(),
  expectedDate: z.coerce.date().optional().nullable(),
  notes: z.string().optional().nullable(),
  items: z
    .array(z.object({ productId: z.number().int(), qty: z.number().positive(), rate: z.number().nonnegative(), gstRate: z.number().min(0).max(40) }))
    .min(1, 'Add at least one item'),
});

async function pricePo(body: z.infer<typeof poSchema>) {
  const [settings, supplier] = await Promise.all([getSettings(), prisma.supplier.findUniqueOrThrow({ where: { id: body.supplierId } })]);
  const inter = isInterState(settings.stateCode, supplier.stateCode);
  const { lines, totals } = computeDocument(
    body.items.map((i) => ({ ...i, description: String(i.productId) })),
    inter,
  );
  return {
    header: {
      isInterState: inter,
      taxableTotal: totals.taxableTotal,
      taxTotal: r2(totals.cgstTotal + totals.sgstTotal + totals.igstTotal),
      grandTotal: totals.grandTotal,
    },
    items: lines.map((l) => ({
      productId: l.productId!,
      qty: l.qty,
      rate: l.rate,
      gstRate: l.gstRate,
      taxable: l.taxable,
      tax: r2(l.cgst + l.sgst + l.igst),
      total: l.total,
    })),
  };
}

const detailInclude = {
  supplier: true,
  warehouse: { select: { id: true, name: true } },
  items: { orderBy: { id: 'asc' }, include: { product: { select: { id: true, sku: true, name: true, unit: true, isSerialized: true } } } },
  receipts: {
    orderBy: { id: 'desc' },
    include: { warehouse: { select: { name: true } }, items: { include: { product: { select: { name: true } }, serials: { select: { serial: true } } } } },
  },
} satisfies Prisma.PurchaseOrderInclude;

const getDetail = (id: number) => prisma.purchaseOrder.findUniqueOrThrow({ where: { id }, include: detailInclude });

router.get('/', read, async (req, res) => {
  const { page, pageSize, skip, take } = paging(req.query);
  const q = str(req.query.q);
  const where: Prisma.PurchaseOrderWhereInput = {};
  if (q) where.OR = [{ number: { contains: q, mode: 'insensitive' } }, { supplier: { name: { contains: q, mode: 'insensitive' } } }];
  const status = str(req.query.status);
  if (status) where.status = { in: status.split(',') as Prisma.EnumPOStatusFilter['in'] };
  const [data, total] = await Promise.all([
    prisma.purchaseOrder.findMany({
      where,
      skip,
      take,
      orderBy: { id: 'desc' },
      include: { supplier: { select: { id: true, name: true } }, warehouse: { select: { name: true } } },
    }),
    prisma.purchaseOrder.count({ where }),
  ]);
  res.json({ data, total, page, pageSize });
});

router.get('/:id', read, async (req, res) => {
  res.json(await getDetail(parseId(req.params.id)));
});

router.post('/', write, async (req, res) => {
  const body = poSchema.parse(req.body);
  const priced = await pricePo(body);
  const po = await prisma.$transaction(async (tx) =>
    tx.purchaseOrder.create({
      data: {
        number: await nextNumber(tx, 'PO', body.orderDate),
        supplierId: body.supplierId,
        warehouseId: body.warehouseId,
        orderDate: body.orderDate,
        expectedDate: body.expectedDate,
        notes: body.notes,
        createdById: req.user!.id,
        ...priced.header,
        items: { create: priced.items },
      },
    }),
  );
  audit(req.user!.id, 'CREATE', 'PurchaseOrder', po.id, { number: po.number, grandTotal: po.grandTotal });
  res.status(201).json(await getDetail(po.id));
});

router.put('/:id', write, async (req, res) => {
  const id = parseId(req.params.id);
  const existing = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id } });
  if (existing.status !== 'DRAFT') throw badRequest('Only draft purchase orders can be edited');
  const body = poSchema.parse(req.body);
  const priced = await pricePo(body);
  await prisma.$transaction([
    prisma.purchaseOrderItem.deleteMany({ where: { poId: id } }),
    prisma.purchaseOrder.update({
      where: { id },
      data: {
        supplierId: body.supplierId,
        warehouseId: body.warehouseId,
        orderDate: body.orderDate,
        expectedDate: body.expectedDate,
        notes: body.notes,
        ...priced.header,
        items: { create: priced.items },
      },
    }),
  ]);
  audit(req.user!.id, 'UPDATE', 'PurchaseOrder', id);
  res.json(await getDetail(id));
});

router.post('/:id/status', write, async (req, res) => {
  const id = parseId(req.params.id);
  const { status } = z.object({ status: z.enum(['ORDERED', 'CANCELLED']) }).parse(req.body);
  const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id }, include: { _count: { select: { receipts: true } } } });
  if (status === 'ORDERED' && po.status !== 'DRAFT') throw badRequest('Only a draft can be marked as ordered');
  if (status === 'CANCELLED' && (po._count.receipts || ['RECEIVED', 'CANCELLED'].includes(po.status))) {
    throw badRequest('Goods have been received against this order; it cannot be cancelled');
  }
  await prisma.purchaseOrder.update({ where: { id }, data: { status } });
  audit(req.user!.id, 'STATUS', 'PurchaseOrder', id, { from: po.status, to: status });
  res.json(await getDetail(id));
});

/** Goods receipt (GRN): adds stock and serials, updates received quantities and the PO status. */
router.post('/:id/receive', requirePermission('purchase:receive'), async (req, res) => {
  const id = parseId(req.params.id);
  const body = z
    .object({
      warehouseId: z.number().int().optional(),
      supplierBillNo: z.string().trim().optional().nullable(),
      receivedAt: z.coerce.date().optional(),
      notes: z.string().optional().nullable(),
      items: z.array(z.object({ poItemId: z.number().int(), qty: z.number().positive(), serials: z.array(z.string()).optional() })).min(1),
    })
    .parse(req.body);
  const po = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id }, include: { items: true } });
  if (!['ORDERED', 'PARTIAL'].includes(po.status)) throw badRequest('Mark the purchase order as ordered before receiving goods');
  const warehouseId = body.warehouseId ?? po.warehouseId;

  const grnId = await prisma.$transaction(async (tx) => {
    const grn = await tx.goodsReceipt.create({
      data: {
        number: await nextNumber(tx, 'GRN', body.receivedAt),
        poId: po.id,
        warehouseId,
        receivedAt: body.receivedAt,
        supplierBillNo: body.supplierBillNo,
        notes: body.notes,
        createdById: req.user!.id,
      },
    });
    for (const line of body.items) {
      const item = po.items.find((i) => i.id === line.poItemId);
      if (!item) throw badRequest('Item is not part of this purchase order');
      const pending = r3(Number(item.qty) - Number(item.receivedQty));
      if (line.qty > pending) throw badRequest(`Only ${pending} pending for this line`);
      const { serials } = await checkSerials(tx, item.productId, line.qty, line.serials);
      const grnItem = await tx.goodsReceiptItem.create({ data: { grnId: grn.id, poItemId: item.id, productId: item.productId, qty: line.qty } });
      await moveStock(tx, {
        productId: item.productId,
        warehouseId,
        qty: line.qty,
        type: 'RECEIPT',
        refType: 'GRN',
        refId: grn.id,
        note: `${grn.number} / ${po.number}`,
        userId: req.user!.id,
      });
      await addSerials(tx, item.productId, warehouseId, serials, grnItem.id);
      await tx.purchaseOrderItem.update({ where: { id: item.id }, data: { receivedQty: { increment: line.qty } } });
      // Keep the latest purchase price on the product for stock valuation.
      await tx.product.update({ where: { id: item.productId }, data: { purchasePrice: item.rate } });
    }
    const items = await tx.purchaseOrderItem.findMany({ where: { poId: po.id } });
    const done = items.every((i) => Number(i.receivedQty) >= Number(i.qty));
    await tx.purchaseOrder.update({ where: { id: po.id }, data: { status: done ? 'RECEIVED' : 'PARTIAL' } });
    return grn.id;
  });
  audit(req.user!.id, 'RECEIVE', 'PurchaseOrder', id, { grnId, items: body.items.length });
  res.status(201).json(await getDetail(id));
});

export default router;
