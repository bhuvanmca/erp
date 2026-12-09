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
  /** Set while a super admin is viewing the ERP as this user (read-only). */
  impersonatorId?: number;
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

/** A 30-minute, read-only token to view the ERP as `user`, on behalf of super admin `impersonatorId`. */
export function signImpersonationToken(user: AuthUser, impersonatorId: number): string {
  return jwt.sign({ ...user, imp: impersonatorId }, config.jwtAccessSecret, { expiresIn: '30m' });
}

const READ_METHODS = ['GET', 'HEAD', 'OPTIONS'];

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) return next(new HttpError(401, 'Not signed in'));
  try {
    const payload = jwt.verify(header.slice(7), config.jwtAccessSecret) as AuthUser & jwt.JwtPayload & { imp?: number };
    req.user = {
      id: payload.id,
      name: payload.name,
      email: payload.email,
      roleId: payload.roleId,
      roleName: payload.roleName,
      permissions: payload.permissions,
      ...(payload.imp ? { impersonatorId: payload.imp } : {}),
    };
  } catch {
    return next(new HttpError(401, 'Session expired'));
  }
  // Viewing as another user never changes anything under their name.
  if (req.user.impersonatorId && !READ_METHODS.includes(req.method)) {
    return next(new HttpError(403, 'View-as is read-only: nothing can be changed while viewing as another user'));
  }
  next();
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
