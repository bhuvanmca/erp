import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { badRequest, paging, parseId, str } from '../../lib/http';
import { docWhere, viewFilter } from '../../lib/viewFilter';
import { phoneSearchDigits } from '../../lib/phone';
import { nextNumber } from '../../lib/numbering';
import { audit } from '../../lib/audit';
import { r3 } from '../../lib/money';
import { mergedInclude } from '../../lib/extensions';
import { requirePermission } from '../../middleware/auth';
import { itemSchema, priceDocument } from '../quotations/service';
import { orderPdf, pdfFileName } from '../quotations/pdf';
import { checkSerials, moveStock, takeSerials } from '../inventory/service';

const router = Router();
const read = requirePermission('orders:read', 'orders:write');
const write = requirePermission('orders:write');

const detailInclude = () =>
  ({
    items: { orderBy: { sortOrder: 'asc' }, include: { product: { select: { id: true, sku: true, name: true, type: true, isSerialized: true } } } },
    customer: true,
    quotation: { select: { id: true, number: true } },
    serials: { include: { product: { select: { name: true } } } },
    ...mergedInclude('orderInclude'),
  }) as Prisma.SalesOrderInclude;

const getDetail = (id: number) => prisma.salesOrder.findUniqueOrThrow({ where: { id }, include: detailInclude() });

router.get('/', read, async (req, res) => {
  const { page, pageSize, skip, take } = paging(req.query);
  const q = str(req.query.q);
  const where: Prisma.SalesOrderWhereInput = docWhere(viewFilter(req.query), 'orderDate');
  if (q) {
    where.OR = [
      { number: { contains: q, mode: 'insensitive' } },
      { subject: { contains: q, mode: 'insensitive' } },
      { customer: { name: { contains: q, mode: 'insensitive' } } },
      { customer: { phone: { contains: phoneSearchDigits(q) ?? q } } },
    ];
  }
  const status = str(req.query.status);
  if (status) where.status = { in: status.split(',') as Prisma.EnumOrderStatusFilter['in'] };
  const [data, total] = await Promise.all([
    prisma.salesOrder.findMany({
      where,
      skip,
      take,
      orderBy: { id: 'desc' },
      include: { customer: { select: { id: true, name: true, phone: true } }, ...mergedInclude('orderInclude') },
    }),
    prisma.salesOrder.count({ where }),
  ]);
  res.json({ data, total, page, pageSize });
});

router.get('/:id', read, async (req, res) => {
  res.json(await getDetail(parseId(req.params.id)));
});

router.get('/:id/pdf', read, async (req, res) => {
  const order = await getDetail(parseId(req.params.id));
  const pdf = await orderPdf(order);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${pdfFileName(order.number)}"`);
  res.send(pdf);
});

/** Direct order without a quotation (e.g. counter sale). */
router.post('/', write, async (req, res) => {
  const body = z
    .object({
      customerId: z.number().int(),
      subject: z.string().trim().optional().nullable(),
      orderDate: z.coerce.date().optional(),
      placeOfSupply: z.string().regex(/^\d{2}$/).optional().nullable(),
      notes: z.string().optional().nullable(),
      items: z.array(itemSchema).min(1, 'Add at least one item'),
    })
    .parse(req.body);
  const priced = await priceDocument(body.customerId, body.items, body.placeOfSupply);
  const order = await prisma.$transaction(async (tx) =>
    tx.salesOrder.create({
      data: {
        number: await nextNumber(tx, 'SO', body.orderDate),
        customerId: body.customerId,
        subject: body.subject,
        orderDate: body.orderDate,
        notes: body.notes,
        createdById: req.user!.id,
        ...priced.header,
        items: { create: priced.items },
      },
    }),
  );
  audit(req.user!.id, 'CREATE', 'SalesOrder', order.id, { number: order.number });
  res.status(201).json(await getDetail(order.id));
});

/**
 * Replaces the items of an open order and reprices it. A line sent with its `id` is updated in
 * place, keeping what has been issued against it; lines left out are removed. A line with stock
 * already issued must stay, keep its product, and keep at least the issued quantity.
 */
router.put('/:id/items', write, async (req, res) => {
  const id = parseId(req.params.id);
  const { items } = z
    .object({ items: z.array(itemSchema.extend({ id: z.number().int().optional().nullable() })).min(1, 'Add at least one item') })
    .parse(req.body);

  const order = await prisma.$transaction(async (tx) => {
    const order = await tx.salesOrder.findUniqueOrThrow({ where: { id }, include: { items: true } });
    if (!['CONFIRMED', 'IN_PROGRESS'].includes(order.status)) throw badRequest(`A ${order.status.toLowerCase()} order cannot be edited`);

    const existing = new Map(order.items.map((i) => [i.id, i]));
    const kept = new Set<number>();
    for (const line of items) {
      if (line.id == null) continue;
      const old = existing.get(line.id);
      if (!old || kept.has(line.id)) throw badRequest('An item does not belong to this order');
      kept.add(line.id);
      const issued = Number(old.issuedQty);
      if (issued > 0 && (line.productId ?? null) !== old.productId) throw badRequest(`"${old.description}" has stock issued against it, so its product cannot be changed`);
      if (line.qty < issued) throw badRequest(`"${old.description}" has ${issued} ${old.unit} issued already; the quantity cannot be lower`);
    }
    for (const old of order.items) {
      if (!kept.has(old.id) && Number(old.issuedQty) > 0) throw badRequest(`"${old.description}" has stock issued against it and cannot be removed`);
    }

    const priced = await priceDocument(order.customerId, items, order.placeOfSupply);
    await tx.salesOrderItem.deleteMany({ where: { orderId: id, id: { notIn: [...kept] } } });
    for (const [i, line] of priced.items.entries()) {
      const itemId = items[i].id;
      if (itemId != null) await tx.salesOrderItem.update({ where: { id: itemId }, data: line });
      else await tx.salesOrderItem.create({ data: { ...line, orderId: id } });
    }
    return tx.salesOrder.update({ where: { id }, data: priced.header });
  });
  audit(req.user!.id, 'UPDATE', 'SalesOrder', id, { items: items.length, grandTotal: order.grandTotal });
  res.json(await getDetail(id));
});

const ORDER_TRANSITIONS: Record<string, string[]> = {
  CONFIRMED: ['IN_PROGRESS', 'COMPLETED', 'CANCELLED'],
  IN_PROGRESS: ['COMPLETED', 'CANCELLED'],
  COMPLETED: [],
  CANCELLED: [],
};

router.post('/:id/status', write, async (req, res) => {
  const id = parseId(req.params.id);
  const { status } = z.object({ status: z.enum(['IN_PROGRESS', 'COMPLETED', 'CANCELLED']) }).parse(req.body);
  const order = await prisma.salesOrder.findUniqueOrThrow({ where: { id }, include: { items: true } });
  if (!ORDER_TRANSITIONS[order.status].includes(status)) throw badRequest(`Cannot change a ${order.status} order to ${status}`);
  if (status === 'CANCELLED' && order.items.some((i) => Number(i.issuedQty) > 0)) {
    throw badRequest('Material has already been issued for this order; return it to stock before cancelling');
  }
  await prisma.salesOrder.update({ where: { id }, data: { status } });
  audit(req.user!.id, 'STATUS', 'SalesOrder', id, { from: order.status, to: status });
  res.json(await getDetail(id));
});

/** Issues (delivers) stocked items from a warehouse against the order. */
router.post('/:id/issue', requirePermission('inventory:write'), async (req, res) => {
  const id = parseId(req.params.id);
  const body = z
    .object({
      warehouseId: z.number().int(),
      note: z.string().trim().optional().nullable(),
      items: z.array(z.object({ orderItemId: z.number().int(), qty: z.number().positive(), serials: z.array(z.string()).optional() })).min(1),
    })
    .parse(req.body);
  const order = await prisma.salesOrder.findUniqueOrThrow({ where: { id }, include: { items: true } });
  if (['CANCELLED', 'COMPLETED'].includes(order.status)) throw badRequest(`This order is ${order.status.toLowerCase()}`);

  await prisma.$transaction(async (tx) => {
    for (const line of body.items) {
      const item = order.items.find((i) => i.id === line.orderItemId);
      if (!item?.productId) throw badRequest('Item is not part of this order or has no product');
      const pending = r3(Number(item.qty) - Number(item.issuedQty));
      if (line.qty > pending) throw badRequest(`Only ${pending} ${item.unit} of "${item.description}" is pending`);
      const { serials } = await checkSerials(tx, item.productId, line.qty, line.serials);
      await moveStock(tx, {
        productId: item.productId,
        warehouseId: body.warehouseId,
        qty: -line.qty,
        type: 'ISSUE',
        refType: 'ORDER',
        refId: order.id,
        note: body.note ?? order.number,
        userId: req.user!.id,
      });
      await takeSerials(tx, item.productId, body.warehouseId, serials, { status: 'ISSUED', warehouseId: null, salesOrderId: order.id });
      await tx.salesOrderItem.update({ where: { id: item.id }, data: { issuedQty: { increment: line.qty } } });
    }
    if (order.status === 'CONFIRMED') await tx.salesOrder.update({ where: { id }, data: { status: 'IN_PROGRESS' } });
  });
  audit(req.user!.id, 'ISSUE', 'SalesOrder', id, body);
  res.json(await getDetail(id));
});

export default router;
