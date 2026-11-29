import type { Tx } from './prisma';

/** Indian financial year label, April–March: 2026-11-28 → "26-27". */
export function fyLabel(d = new Date()): string {
  const start = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  const yy = (n: number) => String(n % 100).padStart(2, '0');
  return `${yy(start)}-${yy(start + 1)}`;
}

/** Atomically allocates the next document number, e.g. QT/26-27/0007. Restarts every financial year. */
export async function nextNumber(tx: Tx, prefix: string, date = new Date()): Promise<string> {
  const key = `${prefix}/${fyLabel(date)}`;
  const seq = await tx.sequence.upsert({
    where: { key },
    create: { key, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `${key}/${String(seq.value).padStart(4, '0')}`;
}
