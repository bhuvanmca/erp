import type { Prisma } from '@prisma/client';
import { z } from 'zod';

/**
 * Add-on data stored in a `meta` Json column. Prisma rejects a plain null for Json columns,
 * so null/undefined both mean "leave unchanged".
 */
export const jsonMeta = z
  .record(z.unknown())
  .optional()
  .nullable()
  .transform((v) => (v ?? undefined) as Prisma.InputJsonObject | undefined);
