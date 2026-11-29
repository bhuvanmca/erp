import type { NextFunction, Request, Response } from 'express';
import { prisma } from './prisma';
import { HttpError } from './http';

/** Add-on modules that can be switched on in Company settings. */
export const AVAILABLE_FEATURES = [
  { key: 'solar', label: 'Solar', description: 'System sizing, auto bill-of-materials, site surveys, PM Surya Ghar subsidy' },
] as const;

export type FeatureKey = (typeof AVAILABLE_FEATURES)[number]['key'];

let cache: { at: number; features: string[] } | null = null;

export async function getFeatures(): Promise<string[]> {
  if (cache && Date.now() - cache.at < 30_000) return cache.features;
  const s = await prisma.companySetting.findUnique({ where: { id: 1 }, select: { features: true } });
  cache = { at: Date.now(), features: s?.features ?? [] };
  return cache.features;
}

export const invalidateFeatures = () => {
  cache = null;
};

export const isFeatureEnabled = async (key: FeatureKey) => (await getFeatures()).includes(key);

export const requireFeature = (key: FeatureKey) => async (_req: Request, _res: Response, next: NextFunction) => {
  if (await isFeatureEnabled(key)) return next();
  next(new HttpError(404, `The ${key} module is not enabled`));
};
