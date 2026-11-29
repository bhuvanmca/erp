import { prisma } from './prisma';

/** Best-effort audit trail; never blocks or fails the request. */
export function audit(userId: number | undefined, action: string, entity: string, entityId?: string | number, data?: unknown) {
  prisma.auditLog
    .create({
      data: {
        userId,
        action,
        entity,
        entityId: entityId == null ? null : String(entityId),
        data: data == null ? undefined : JSON.parse(JSON.stringify(data)),
      },
    })
    .catch((e) => console.error('audit log failed', e));
}
