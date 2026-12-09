import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import express, { Router } from 'express';
import { z } from 'zod';
import type { OrderStatus } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import { badRequest, notFound, parseId, str } from '../../lib/http';
import { phoneSearchDigits } from '../../lib/phone';
import { audit } from '../../lib/audit';
import { docWhere, viewFilter } from '../../lib/viewFilter';
import { config } from '../../config';
import { requirePermission } from '../../middleware/auth';
import { orderProgress } from './progress';

/*
 * Execution: the work done for a sales order after the sale, as a checklist of stages that super
 * admins manage (ExecutionStage). Each order has at most one ExecutionStep per stage, holding when
 * it was done, by whom, a note and photos from site.
 */

const read = requirePermission('execution:read', 'execution:write');
const write = requirePermission('execution:write');
export const PHOTO_DIR = path.resolve(config.uploadDir, 'execution');
const MAX_PHOTOS = 20;
const PHOTO_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };

const activeStages = () =>
  prisma.executionStage.findMany({ where: { active: true }, orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }], select: { id: true, name: true } });

const router = Router();

router.get('/stages', read, async (_req, res) => {
  res.json(await activeStages());
});

const stepSelect = {
  stageId: true,
  doneAt: true,
  note: true,
  doneBy: { select: { id: true, name: true } },
  _count: { select: { photos: true } },
} as const;

/**
 * Sales orders with each stage's state and the order's progress. Filters: q, status (default: all
 * but cancelled), the header's year/type, `stuck` (only open orders idle 7+ days), `stageId`
 * (orders whose current stage is this one). Progress is worked out here, so paging is too.
 */
router.get('/orders', read, async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 20));
  const where: Record<string, unknown> = docWhere(viewFilter(req.query), 'orderDate');
  const status = str(req.query.status)?.split(',') as OrderStatus[] | undefined;
  where.status = status ? { in: status } : { not: 'CANCELLED' };
  const q = str(req.query.q);
  if (q) {
    const digits = phoneSearchDigits(q);
    where.OR = [
      { number: { contains: q, mode: 'insensitive' } },
      { subject: { contains: q, mode: 'insensitive' } },
      { customer: { name: { contains: q, mode: 'insensitive' } } },
      ...(digits ? [{ customer: { phone: { contains: digits } } }] : []),
    ];
  }
  const [stages, orders] = await Promise.all([
    activeStages(),
    prisma.salesOrder.findMany({
      where,
      orderBy: { id: 'desc' },
      select: {
        id: true,
        number: true,
        orderDate: true,
        status: true,
        subject: true,
        customer: { select: { id: true, name: true, phone: true, city: true } },
        executionSteps: { select: stepSelect },
      },
    }),
  ]);
  const now = new Date();
  let rows = orders.map(({ executionSteps, ...o }) => ({
    ...o,
    steps: Object.fromEntries(executionSteps.map((s) => [s.stageId, { doneAt: s.doneAt, note: s.note, doneBy: s.doneBy, photos: s._count.photos }])),
    progress: orderProgress(o, stages, executionSteps, { now }),
  }));
  const counts = { stuck: rows.filter((r) => r.progress.stuck).length, complete: rows.filter((r) => r.progress.currentStageId === null).length };
  if (req.query.stuck === 'true') rows = rows.filter((r) => r.progress.stuck);
  const stageId = str(req.query.stageId);
  if (stageId) rows = rows.filter((r) => r.progress.currentStageId === Number(stageId));
  res.json({ stages, data: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize, counts });
});

/** One order's stages with full details and photo ids, for the order page and the stage panel. */
router.get('/orders/:orderId', read, async (req, res) => {
  const orderId = parseId(req.params.orderId);
  const [stages, order, steps] = await Promise.all([
    activeStages(),
    prisma.salesOrder.findUniqueOrThrow({ where: { id: orderId }, select: { id: true, number: true, status: true, orderDate: true } }),
    prisma.executionStep.findMany({
      where: { salesOrderId: orderId },
      select: {
        id: true,
        stageId: true,
        doneAt: true,
        note: true,
        updatedAt: true,
        doneBy: { select: { id: true, name: true } },
        photos: { select: { id: true, createdAt: true, bytes: true }, orderBy: { id: 'asc' } },
      },
    }),
  ]);
  res.json({ order, stages, steps, progress: orderProgress(order, stages, steps) });
});

const stepBody = z.object({
  done: z.boolean().optional(),
  doneAt: z.coerce.date().optional().nullable(),
  doneById: z.number().int().optional().nullable(),
  note: z.string().trim().max(2000).optional().nullable(),
});

async function findOrCreateStep(salesOrderId: number, stageId: number, userId: number) {
  await prisma.salesOrder.findUniqueOrThrow({ where: { id: salesOrderId }, select: { id: true } });
  if (!(await prisma.executionStage.findUnique({ where: { id: stageId }, select: { id: true } }))) throw notFound('Stage');
  return prisma.executionStep.upsert({
    where: { salesOrderId_stageId: { salesOrderId, stageId } },
    create: { salesOrderId, stageId, updatedById: userId },
    update: {},
    include: { _count: { select: { photos: true } } },
  });
}

/** Marks a stage done or not, and/or sets its date, who did it and the note. */
router.put('/orders/:orderId/stages/:stageId', write, async (req, res) => {
  const salesOrderId = parseId(req.params.orderId);
  const stageId = parseId(req.params.stageId);
  const body = stepBody.parse(req.body);
  const step = await findOrCreateStep(salesOrderId, stageId, req.user!.id);
  const data: Record<string, unknown> = { updatedById: req.user!.id };
  if (body.done === true) {
    data.doneAt = body.doneAt ?? step.doneAt ?? new Date();
    data.doneById = body.doneById !== undefined ? body.doneById : (step.doneById ?? req.user!.id);
  } else if (body.done === false) {
    data.doneAt = null;
    data.doneById = null;
  } else {
    if (body.doneAt !== undefined) data.doneAt = body.doneAt;
    if (body.doneById !== undefined) data.doneById = body.doneById;
  }
  if (body.note !== undefined) data.note = body.note || null;
  const saved = await prisma.executionStep.update({ where: { id: step.id }, data });
  // A step with nothing left on it (not done, no note, no photos) is removed.
  if (!saved.doneAt && !saved.note && step._count.photos === 0) await prisma.executionStep.delete({ where: { id: step.id } });
  audit(req.user!.id, body.done === false ? 'UNDONE' : 'UPDATE', 'ExecutionStep', step.id, { salesOrderId, stageId, ...body });
  res.json({ ok: true });
});

/** Adds a photo (the raw image as the request body, already shrunk by the browser). */
router.post('/orders/:orderId/stages/:stageId/photos', write, express.raw({ type: Object.keys(PHOTO_TYPES), limit: '8mb' }), async (req, res) => {
  const salesOrderId = parseId(req.params.orderId);
  const stageId = parseId(req.params.stageId);
  const mime = String(req.headers['content-type'] ?? '').split(';')[0].trim();
  const ext = PHOTO_TYPES[mime];
  if (!ext || !Buffer.isBuffer(req.body) || !req.body.length) throw badRequest('Send a JPEG, PNG or WebP image');
  const step = await findOrCreateStep(salesOrderId, stageId, req.user!.id);
  if (step._count.photos >= MAX_PHOTOS) throw badRequest(`A stage can have at most ${MAX_PHOTOS} photos`);
  await mkdir(PHOTO_DIR, { recursive: true });
  const fileName = `${randomUUID()}.${ext}`;
  await writeFile(path.join(PHOTO_DIR, fileName), req.body);
  const photo = await prisma.executionPhoto.create({
    data: { stepId: step.id, fileName, mime, bytes: req.body.length, uploadedById: req.user!.id },
    select: { id: true, createdAt: true, bytes: true },
  });
  audit(req.user!.id, 'CREATE', 'ExecutionPhoto', photo.id, { salesOrderId, stageId, bytes: photo.bytes });
  res.status(201).json(photo);
});

router.get('/photos/:id', read, async (req, res) => {
  const photo = await prisma.executionPhoto.findUnique({ where: { id: parseId(req.params.id) } });
  if (!photo) throw notFound('Photo');
  res.setHeader('Content-Type', photo.mime);
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.sendFile(path.join(PHOTO_DIR, path.basename(photo.fileName)));
});

router.delete('/photos/:id', write, async (req, res) => {
  const id = parseId(req.params.id);
  const photo = await prisma.executionPhoto.findUnique({ where: { id }, include: { step: true } });
  if (!photo) throw notFound('Photo');
  await prisma.executionPhoto.delete({ where: { id } });
  await unlink(path.join(PHOTO_DIR, path.basename(photo.fileName))).catch(() => undefined);
  const step = photo.step;
  const left = await prisma.executionPhoto.count({ where: { stepId: step.id } });
  if (!step.doneAt && !step.note && left === 0) await prisma.executionStep.delete({ where: { id: step.id } });
  audit(req.user!.id, 'DELETE', 'ExecutionPhoto', id, { salesOrderId: step.salesOrderId, stageId: step.stageId });
  res.json({ ok: true });
});

export default router;
