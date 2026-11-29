/** Round to 2 decimals (paise), avoiding binary float artefacts like 1.005 → 1.00. */
export const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
export const r3 = (n: number) => Math.round((n + Number.EPSILON) * 1000) / 1000;
/** Prisma Decimal / string / null → number. */
export const num = (v: unknown) => (v == null ? 0 : Number(v));
