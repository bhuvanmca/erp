import type { MovementType, SerialStatus } from '@prisma/client';
import type { Tx } from '../../lib/prisma';
import { badRequest } from '../../lib/http';

interface Move {
  productId: number;
  warehouseId: number;
  qty: number; // signed: + into the warehouse, − out of it
  type: MovementType;
  refType?: string;
  refId?: number;
  note?: string | null;
  userId?: number;
}

/**
 * The only way stock changes. Updates the on-hand balance atomically, refuses to go negative and
 * writes a ledger row with the resulting balance. Must run inside a transaction.
 */
export async function moveStock(tx: Tx, m: Move) {
  if (!m.qty) return;
  const key = { productId_warehouseId: { productId: m.productId, warehouseId: m.warehouseId } };
  await tx.stockItem.upsert({ where: key, create: { productId: m.productId, warehouseId: m.warehouseId, qty: 0 }, update: {} });
  const item = await tx.stockItem.update({ where: key, data: { qty: { increment: m.qty } } });
  if (Number(item.qty) < 0) {
    const [p, w] = await Promise.all([
      tx.product.findUnique({ where: { id: m.productId }, select: { name: true, unit: true } }),
      tx.warehouse.findUnique({ where: { id: m.warehouseId }, select: { name: true } }),
    ]);
    const available = Number(item.qty) - m.qty;
    throw badRequest(`Not enough stock of ${p?.name} in ${w?.name}: available ${available} ${p?.unit}, needed ${-m.qty}`);
  }
  await tx.stockMovement.create({
    data: {
      productId: m.productId,
      warehouseId: m.warehouseId,
      type: m.type,
      qty: m.qty,
      balanceAfter: item.qty,
      refType: m.refType,
      refId: m.refId,
      note: m.note,
      createdById: m.userId,
    },
  });
}

/** Normalises a serial list and checks it matches the quantity for serialised products. */
export async function checkSerials(tx: Tx, productId: number, qty: number, serials: string[] | undefined) {
  const product = await tx.product.findUniqueOrThrow({ where: { id: productId } });
  if (product.type === 'SERVICE') throw badRequest(`${product.name} is a service and is not stocked`);
  if (!product.isSerialized) return { product, serials: [] as string[] };
  const list = [...new Set((serials ?? []).map((s) => s.trim()).filter(Boolean))];
  if (!Number.isInteger(qty)) throw badRequest(`${product.name} is serialised, so the quantity must be a whole number`);
  if (list.length !== Math.abs(qty)) {
    throw badRequest(`${product.name} is serialised: enter ${Math.abs(qty)} unique serial number(s), got ${list.length}`);
  }
  return { product, serials: list };
}

/** Registers new serials as in stock (goods receipt / positive adjustment). */
export async function addSerials(tx: Tx, productId: number, warehouseId: number, serials: string[], grnItemId?: number) {
  if (!serials.length) return;
  const clash = await tx.serialNumber.findMany({ where: { productId, serial: { in: serials } }, select: { serial: true } });
  if (clash.length) throw badRequest(`Serial number(s) already exist: ${clash.map((c) => c.serial).join(', ')}`);
  await tx.serialNumber.createMany({ data: serials.map((serial) => ({ serial, productId, warehouseId, grnItemId })) });
}

/** Moves in-stock serials out of a warehouse (issue, write-off) or to another warehouse (transfer). */
export async function takeSerials(
  tx: Tx,
  productId: number,
  warehouseId: number,
  serials: string[],
  update: { status: SerialStatus; warehouseId: number | null; salesOrderId?: number },
) {
  if (!serials.length) return;
  const found = await tx.serialNumber.findMany({
    where: { productId, warehouseId, status: 'IN_STOCK', serial: { in: serials } },
    select: { serial: true },
  });
  if (found.length !== serials.length) {
    const ok = new Set(found.map((f) => f.serial));
    throw badRequest(`Not in stock at this warehouse: ${serials.filter((s) => !ok.has(s)).join(', ')}`);
  }
  await tx.serialNumber.updateMany({ where: { productId, serial: { in: serials } }, data: update });
}
