import { describe, expect, it } from 'vitest';
import { orderProgress } from '../src/modules/execution/progress';

const stages = [{ id: 1 }, { id: 2 }, { id: 3 }];
const now = new Date('2026-12-20T10:00:00Z');
const order = { status: 'IN_PROGRESS', orderDate: new Date('2026-12-01T10:00:00Z') };

describe('execution progress', () => {
  it('counts done stages and finds the first one not done', () => {
    const p = orderProgress(order, stages, [{ stageId: 1, doneAt: new Date('2026-12-05T10:00:00Z') }, { stageId: 3, doneAt: new Date('2026-12-18T10:00:00Z') }], { now });
    expect(p.done).toBe(2);
    expect(p.total).toBe(3);
    expect(p.currentStageId).toBe(2);
    expect(p.lastActivityAt.toISOString()).toBe('2026-12-18T10:00:00.000Z');
    expect(p.idleDays).toBe(2);
    expect(p.stuck).toBe(false);
  });

  it('flags an open order that has not moved for a week', () => {
    const p = orderProgress(order, stages, [{ stageId: 1, doneAt: new Date('2026-12-10T10:00:00Z') }], { now });
    expect(p.idleDays).toBe(10);
    expect(p.stuck).toBe(true);
  });

  it('ignores steps with no date, stages no longer active, and finished or completed orders', () => {
    expect(orderProgress(order, stages, [{ stageId: 1, doneAt: null }, { stageId: 9, doneAt: now }], { now }).done).toBe(0);
    const allDone = stages.map((s) => ({ stageId: s.id, doneAt: new Date('2026-12-02T00:00:00Z') }));
    const p = orderProgress(order, stages, allDone, { now });
    expect(p.currentStageId).toBeNull();
    expect(p.stuck).toBe(false);
    expect(orderProgress({ ...order, status: 'COMPLETED' }, stages, [], { now }).stuck).toBe(false);
  });
});
