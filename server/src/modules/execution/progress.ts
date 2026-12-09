/**
 * Where an order is in its execution: how many of the active stages are done, the first stage
 * not yet done (the current one), and how long since anything moved. Pure, for unit tests.
 */

export interface StageRef {
  id: number;
}

export interface StepRef {
  stageId: number;
  doneAt: Date | null;
}

export interface Progress {
  done: number;
  total: number;
  /** First active stage, in order, that is not done; null when all are done. */
  currentStageId: number | null;
  /** Latest stage completion, or the order date when nothing is done yet. */
  lastActivityAt: Date;
  /** Whole days since lastActivityAt. */
  idleDays: number;
  /** An open order that has not moved for `stuckAfterDays` or more. */
  stuck: boolean;
}

const OPEN = ['CONFIRMED', 'IN_PROGRESS'];
const DAY = 86_400_000;

export function orderProgress(
  order: { status: string; orderDate: Date },
  stages: StageRef[],
  steps: StepRef[],
  opts: { now?: Date; stuckAfterDays?: number } = {},
): Progress {
  const now = opts.now ?? new Date();
  const stuckAfter = opts.stuckAfterDays ?? 7;
  const doneAt = new Map(steps.filter((s) => s.doneAt).map((s) => [s.stageId, s.doneAt as Date]));
  const done = stages.filter((s) => doneAt.has(s.id)).length;
  const current = stages.find((s) => !doneAt.has(s.id))?.id ?? null;
  const times = stages.flatMap((s) => (doneAt.has(s.id) ? [doneAt.get(s.id)!.getTime()] : []));
  const lastActivityAt = new Date(Math.max(order.orderDate.getTime(), ...times));
  const idleDays = Math.max(0, Math.floor((now.getTime() - lastActivityAt.getTime()) / DAY));
  return {
    done,
    total: stages.length,
    currentStageId: current,
    lastActivityAt,
    idleDays,
    stuck: OPEN.includes(order.status) && current !== null && idleDays >= stuckAfter,
  };
}
