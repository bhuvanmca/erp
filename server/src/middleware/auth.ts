import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { config } from '../config';
import { HttpError } from '../lib/http';
import { hasPermission } from '../lib/permissions';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  roleId: number;
  roleName: string;
  permissions: string[];
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signAccessToken(user: AuthUser): string {
  return jwt.sign(user, config.jwtAccessSecret, { expiresIn: config.accessTokenTtl as jwt.SignOptions['expiresIn'] });
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(new HttpError(401, 'Not signed in'));
  try {
    const payload = jwt.verify(header.slice(7), config.jwtAccessSecret) as AuthUser & jwt.JwtPayload;
    req.user = {
      id: payload.id,
      name: payload.name,
      email: payload.email,
      roleId: payload.roleId,
      roleName: payload.roleName,
      permissions: payload.permissions,
    };
    next();
  } catch {
    next(new HttpError(401, 'Session expired'));
  }
}

/** Passes when the user holds at least one of the listed permissions. */
export const requirePermission =
  (...perms: string[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new HttpError(401, 'Not signed in'));
    if (perms.some((p) => hasPermission(req.user!.permissions, p))) return next();
    next(new HttpError(403, 'You do not have permission to do this'));
  };

export const can = (req: Request, perm: string) => !!req.user && hasPermission(req.user.permissions, perm);
