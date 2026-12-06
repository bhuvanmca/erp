import { describe, expect, it } from 'vitest';
import { orderProgress, pipeline, stageState, type Stage, type StageState } from '../src/modules/execution/progress';

const none: Record<Stage, StageState> = {
  'site-visits': 'NONE',
  'data-collections': 'NONE',
  'material-orders': 'NONE',
  installations: 'NONE',
  'post-installations': 'NONE',
  warranties: 'NONE',
};

describe('stageState', () => {
  it('is NONE with no records or only cancelled ones', () => {
    expect(stageState('site-visits', [])).toBe('NONE');
    expect(stageState('site-visits', ['CANCELLED', 'CANCELLED'])).toBe('NONE');
  });

  it('is DONE once any live record is finished', () => {
    expect(stageState('installations', ['PLANNED', 'DONE'])).toBe('DONE');
    expect(stageState('material-orders', ['ORDERED', 'DELIVERED'])).toBe('DONE');
  });

  it('is ACTIVE while records are planned or under way', () => {
    expect(stageState('site-visits', ['PLANNED', 'CANCELLED'])).toBe('ACTIVE');
    expect(stageState('material-orders', ['DONE'])).toBe('ACTIVE'); // DONE is not a material-order status
    expect(stageState('material-orders', ['REQUESTED'])).toBe('ACTIVE');
  });

  it('counts any warranty record as done', () => {
    expect(stageState('warranties', [null])).toBe('DONE');
  });
});

describe('orderProgress', () => {
  it('has no current stage before anything starts', () => {
    expect(orderProgress(none)).toEqual({ current: null, done: 0 });
  });

  it('takes the furthest stage with a live record, even when earlier stages were skipped', () => {
    expect(orderProgress({ ...none, 'site-visits': 'DONE', installations: 'ACTIVE' })).toEqual({ current: 'installations', done: 1 });
  });

  it('counts finished stages', () => {
    const all = Object.fromEntries(Object.keys(none).map((k) => [k, 'DONE'])) as Record<Stage, StageState>;
    expect(orderProgress(all)).toEqual({ current: 'warranties', done: 6 });
  });
});

describe('pipeline', () => {
  it('counts orders per current stage in stage order, not started first', () => {
    const p = pipeline([null, 'installations', null, 'site-visits', 'installations']);
    expect(p.map((x) => x.stage)).toEqual([
      'not-started', 'site-visits', 'data-collections', 'material-orders', 'installations', 'post-installations', 'warranties',
    ]);
    expect(p.map((x) => x.count)).toEqual([2, 1, 0, 0, 2, 0, 0]);
  });
});
