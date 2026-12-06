/** Pure helpers for working out how far a sales order has got through the Execution stages. */

export const STAGES = ['site-visits', 'data-collections', 'material-orders', 'installations', 'post-installations', 'warranties'] as const;
export type Stage = (typeof STAGES)[number];

/** NONE: no record yet (or only cancelled ones). ACTIVE: work recorded but not finished. DONE: finished. */
export type StageState = 'NONE' | 'ACTIVE' | 'DONE';

/** The status that means a stage's record is finished. Warranties have no status: any record counts as done. */
export const DONE_STATUS: Record<Stage, string | null> = {
  'site-visits': 'DONE',
  'data-collections': 'DONE',
  'material-orders': 'DELIVERED',
  installations: 'DONE',
  'post-installations': 'DONE',
  warranties: null,
};

/** Statuses of records still open: planned or under way, not finished and not cancelled. */
export const OPEN_STATUSES: Record<Exclude<Stage, 'warranties'>, string[]> = {
  'site-visits': ['PLANNED', 'IN_PROGRESS'],
  'data-collections': ['PLANNED', 'IN_PROGRESS'],
  'material-orders': ['REQUESTED', 'ORDERED'],
  installations: ['PLANNED', 'IN_PROGRESS'],
  'post-installations': ['PLANNED', 'IN_PROGRESS'],
};

/** State of one stage of one order, from the statuses of that stage's records. */
export function stageState(stage: Stage, statuses: (string | null)[]): StageState {
  const live = statuses.filter((s) => s !== 'CANCELLED');
  if (!live.length) return 'NONE';
  const done = DONE_STATUS[stage];
  if (done === null || live.includes(done)) return 'DONE';
  return 'ACTIVE';
}

/**
 * Summary of an order's progress. `current` is the furthest stage with any live record
 * (null when nothing has started); stages can be skipped, so earlier ones may still be NONE.
 */
export function orderProgress(states: Record<Stage, StageState>): { current: Stage | null; done: number } {
  let current: Stage | null = null;
  let done = 0;
  for (const s of STAGES) {
    if (states[s] !== 'NONE') current = s;
    if (states[s] === 'DONE') done++;
  }
  return { current, done };
}

/** Counts orders by their current stage, in stage order, with "not started" first. */
export function pipeline(currents: (Stage | null)[]): { stage: Stage | 'not-started'; count: number }[] {
  const keys: (Stage | 'not-started')[] = ['not-started', ...STAGES];
  return keys.map((stage) => ({ stage, count: currents.filter((c) => (c ?? 'not-started') === stage).length }));
}
