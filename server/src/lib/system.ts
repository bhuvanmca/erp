import type { NextFunction, Request, Response } from 'express';
import { prisma } from './prisma';
import { HttpError } from './http';
import { hasPermission } from './permissions';

/*
 * Maintenance mode and the announcement banner, set from the Super admin portal. Read on every
 * request, so cached briefly like the feature list (lib/features.ts).
 */

interface SystemState {
  maintenanceMode: boolean;
  maintenanceMessage: string | null;
}

let cache: { at: number; state: SystemState } | null = null;

export async function getSystemState(): Promise<SystemState> {
  if (cache && Date.now() - cache.at < 10_000) return cache.state;
  const s = await prisma.companySetting.findUnique({ where: { id: 1 }, select: { maintenanceMode: true, maintenanceMessage: true } });
  cache = { at: Date.now(), state: { maintenanceMode: s?.maintenanceMode ?? false, maintenanceMessage: s?.maintenanceMessage ?? null } };
  return cache.state;
}

export const invalidateSystemState = () => {
  cache = null;
};

export const MAINTENANCE_DEFAULT = 'The ERP is down for maintenance. Please try again shortly.';

/** The error sent to everyone but super admins while maintenance mode is on. */
export const maintenanceError = (message: string | null) => new HttpError(503, message || MAINTENANCE_DEFAULT, { maintenance: true });

/** Blocks signed-in users who are not super admins while maintenance mode is on. */
export async function maintenanceGate(req: Request, _res: Response, next: NextFunction) {
  const s = await getSystemState();
  if (!s.maintenanceMode || (req.user && hasPermission(req.user.permissions, 'system:admin'))) return next();
  next(maintenanceError(s.maintenanceMessage));
}
