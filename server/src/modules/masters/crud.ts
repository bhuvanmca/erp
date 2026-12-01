import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { paging, parseId, str } from '../../lib/http';
import { phoneSearchDigits } from '../../lib/phone';
import { audit } from '../../lib/audit';
import { requirePermission } from '../../middleware/auth';

interface CrudOptions {
  entity: string; // audit label
  perm: string; // permission prefix, e.g. "products"
  // Prisma delegates are not structurally compatible with each other, so this stays loosely typed.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  delegate: any;
  schema: z.AnyZodObject;
  searchFields: string[];
  orderBy?: Record<string, 'asc' | 'desc'>;
  /** Model has an `active` flag: records in use are deactivated instead of deleted. */
  softDelete?: boolean;
  /** Exact-match filters allowed from the query string, e.g. ["type", "categoryId:int"]. */
  filterFields?: string[];
  include?: Record<string, unknown>;
}

/** Standard list / get / create / update / delete router for a master table. */
export function crudRouter(o: CrudOptions) {
  const router = Router();
  const read = requirePermission(`${o.perm}:read`, `${o.perm}:write`);
  const write = requirePermission(`${o.perm}:write`);

  router.get('/', read, async (req, res) => {
    const { page, pageSize, skip, take } = paging(req.query);
    const q = str(req.query.q);
    const where: Record<string, unknown> = {};
    if (q) {
      // phones are stored as +91XXXXXXXXXX, so "94422 75499" is searched as its digits
      const digits = phoneSearchDigits(q);
      where.OR = o.searchFields.map((f) => ({ [f]: { contains: f === 'phone' && digits ? digits : q, mode: 'insensitive' } }));
    }
    if (o.softDelete && req.query.active !== undefined) where.active = req.query.active === 'true';
    for (const spec of o.filterFields ?? []) {
      const [f, kind] = spec.split(':');
      const v = str(req.query[f]);
      if (v) where[f] = kind === 'int' ? parseId(v) : v;
    }
    const [data, total] = await Promise.all([
      o.delegate.findMany({ where, skip, take, orderBy: o.orderBy ?? { id: 'desc' }, include: o.include }),
      o.delegate.count({ where }),
    ]);
    res.json({ data, total, page, pageSize });
  });

  router.get('/:id', read, async (req, res) => {
    res.json(await o.delegate.findUniqueOrThrow({ where: { id: parseId(req.params.id) }, include: o.include }));
  });

  router.post('/', write, async (req, res) => {
    const data = o.schema.parse(req.body);
    const row = await o.delegate.create({ data, include: o.include });
    audit(req.user!.id, 'CREATE', o.entity, row.id, data);
    res.status(201).json(row);
  });

  router.put('/:id', write, async (req, res) => {
    const id = parseId(req.params.id);
    const data = o.schema.partial().parse(req.body);
    const row = await o.delegate.update({ where: { id }, data, include: o.include });
    audit(req.user!.id, 'UPDATE', o.entity, id, data);
    res.json(row);
  });

  router.delete('/:id', write, async (req, res) => {
    const id = parseId(req.params.id);
    try {
      await o.delegate.delete({ where: { id } });
      audit(req.user!.id, 'DELETE', o.entity, id);
      res.json({ ok: true, deleted: true });
    } catch (e) {
      if (o.softDelete && e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') {
        await o.delegate.update({ where: { id }, data: { active: false } });
        audit(req.user!.id, 'DEACTIVATE', o.entity, id);
        return res.json({ ok: true, deleted: false, deactivated: true });
      }
      throw e;
    }
  });

  return router;
}
